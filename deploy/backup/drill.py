#!/usr/bin/env python3
"""Recovery host only. Download a trusted set and rehearse in a disposable container."""
import argparse
from datetime import datetime, timedelta
import json
import os
from pathlib import Path
import re
import subprocess
import tarfile
import tempfile
import time

from schedule import ID, UTC, check_parts, private, sha256, timestamp
from transfer import remote_command, validate_remote

# Same PostgreSQL 17 image used for isolated rollback testing in CI.
IMAGE = 'postgres:17-alpine@sha256:266d3c257594e195b309ae9d1805e54c788f1d7b375f56bf6c367aac6c917e7b'


def download(cfg, folder, key=None):
    for kind in ('dump', 'config', 'catalog'):
        validate_remote(cfg['rclone'], cfg[kind])
    if not key:
        listing = remote_command(cfg['rclone'], 120, 'lsf', '--files-only', '--max-depth', '1',
                                 cfg['catalog'], capture=True).decode().splitlines()
        key = max(name[:-5] for name in listing if name.endswith('.json') and ID.fullmatch(name[:-5]))
        if not timedelta() <= datetime.now(UTC) - timestamp(key) <= timedelta(hours=7):
            raise ValueError('no recent set')
    timestamp(key)
    receipt = folder / (key + '.json')
    remote_command(cfg['rclone'], 120, 'copyto', f"{cfg['catalog']}/{receipt.name}", str(receipt))
    parts = json.loads(receipt.read_text())
    check_parts(cfg, key, parts)
    for kind, part in parts.items():
        encrypted = folder / part['name']
        remote_command(cfg['rclone'], 900, 'copyto', part['remote'], str(encrypted))
        encrypted.chmod(0o600)
        if encrypted.stat().st_size != part['bytes'] or sha256(encrypted) != part['sha256']:
            raise ValueError('unexpected archive')
        # Never feed partially authenticated output to tar or PostgreSQL.
        with (folder / kind).open('xb') as clear:
            subprocess.run(['age', '-d', '-i', str(private(Path(cfg[kind + '_identity']))),
                            str(encrypted)], check=True, timeout=900, stdout=clear,
                           stdin=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        encrypted.unlink()
    with tarfile.open(folder / 'config', 'r:') as archive:
        if archive.getnames() != ['.env', 'release.env', 'compose.yaml']:
            raise ValueError('unexpected recovery package')
        for item in archive:
            if not item.isfile() or not 0 < item.size < 4 * 1024 * 1024:
                raise ValueError('invalid configuration member')
        env = archive.extractfile('.env').read()
        release = archive.extractfile('release.env').read()
        if not re.search(rb'^AI_ENCRYPTION_KEY=.+$', env, re.M) or not re.search(
                rb'^IMAGE_TAG=[a-f0-9]{40}$', release, re.M):
            raise ValueError('missing recovery material')
    return key


def isolated_restore(dump):
    script = Path(__file__).with_name('isolated.sh').read_text()
    subprocess.run(['docker', 'run', '--rm', '-i', '--network', 'none', '--read-only',
                    '--cap-drop=ALL', '--security-opt=no-new-privileges', '--user', 'postgres',
                    '--tmpfs', '/tmp:rw,noexec,nosuid,nodev,mode=1777,size=4g',
                    '--entrypoint', 'timeout', IMAGE, '3600', 'sh', '-ec', script],
                   stdin=dump, timeout=3660, stdout=subprocess.DEVNULL,
                   stderr=subprocess.DEVNULL, check=True)


def rehearse(cfg, key):
    started = time.monotonic()
    with tempfile.TemporaryDirectory(dir=private(Path(cfg['scratch']), True)) as temp:
        folder = Path(temp)
        key = download(cfg, folder, key)
        with (folder / 'dump').open('rb') as dump:
            isolated_restore(dump)
    return dict(status='restored', id=key, seconds=round(time.monotonic() - started, 2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--config', required=True, type=Path)
    parser.add_argument('--id')
    args = parser.parse_args()
    os.umask(0o077)
    try:
        print(json.dumps(rehearse(json.loads(private(args.config).read_text()), args.id)))
    except Exception:
        print('{"status":"drill_failed"}')
        raise SystemExit(1)
