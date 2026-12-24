#!/usr/bin/env python3
"""Scheduled Sugar backups. Only the fixed producer runs against the live service."""
import argparse
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import tempfile
import uuid

from create import create
from transfer import copy_verified, remote_command, transfer, validate_remote, verify_remote

UTC = timezone.utc
STAMP = '%Y%m%dT%H%M%SZ'
ID = re.compile(r'sugar-(\d{8}T\d{6}Z)-[0-9a-f]{32}')
PARTS = ('dump', 'config')
DEFAULT_RETENTION = dict(hours=48, days=30, weeks=12, months=12)


def private(path, directory=False):
    info = path.lstat()
    valid = stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode)
    modes = (0o700,) if directory else (0o400, 0o600)
    if not valid or info.st_uid != os.geteuid() or stat.S_IMODE(info.st_mode) not in modes:
        raise ValueError('unsafe path')
    return path


def sha256(path):
    with private(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


@contextmanager
def exclusive(path):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    try:
        private(path)
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield
    finally:
        os.close(fd)


def atomic_json(path, data):
    with tempfile.NamedTemporaryFile(mode='w', dir=path.parent, delete=False) as stream:
        temp = Path(stream.name)
        try:
            json.dump(data, stream, sort_keys=True)
            stream.flush()
            os.fsync(stream.fileno())
            os.link(temp, path)
        finally:
            temp.unlink()


def validate(cfg):
    private(Path(cfg['state']), directory=True)
    for key in (*PARTS, 'catalog'):
        validate_remote(cfg['rclone'], cfg[key])
    if len({cfg[key].split(':')[0] for key in (*PARTS, 'catalog')}) != 3:
        raise ValueError('separate remotes required')
    if cfg['dump_recipient'] == cfg['config_recipient']:
        raise ValueError('independent recovery identities required')
    policy = cfg.get('retention', DEFAULT_RETENTION)
    if set(policy) != set(DEFAULT_RETENTION) or any(type(v) is not int or v < 1 for v in policy.values()):
        raise ValueError('invalid retention policy')


def snapshot(cfg, producer):
    root = Path(cfg['deployment'])
    state = Path(cfg['state'])
    with exclusive(root / '.deploy.lock'):
        release = private(root / 'release.env').read_text()
        if not re.search(r'^IMAGE_TAG=[0-9a-f]{40}$', release, re.M):
            raise ValueError('missing release')
        if not re.search(rb'^AI_ENCRYPTION_KEY=.+$', private(root / '.env').read_bytes(), re.M):
            raise ValueError('missing primary recovery key')
        if not stat.S_ISREG((root / 'compose.yaml').lstat().st_mode):
            raise ValueError('missing compose file')
        stamp = datetime.now(UTC).strftime(STAMP)
        key = f'sugar-{stamp}-{uuid.uuid4().hex}'
        commands = {'dump': producer,
                    'config': ['tar', '-C', str(root), '-cf', '-', '.env', 'release.env', 'compose.yaml']}
        parts = {}
        for kind, command in commands.items():
            name = f'{key}.{kind}.age'
            result = create(state, name, [cfg[kind + '_recipient']], command)
            parts[kind] = dict(name=name, sha256=result['sha256'], bytes=result['bytes'])
    # No deployment lock during network I/O. A pending set can be retried by exact id.
    pending = state / (key + '.pending.json')
    atomic_json(pending, parts)
    return key


def timestamp(key):
    match = ID.fullmatch(key)
    if not match:
        raise ValueError('invalid set id')
    return datetime.strptime(match[1], STAMP).replace(tzinfo=UTC)


def check_parts(cfg, key, parts, verified=True):
    timestamp(key)
    if set(parts) != set(PARTS):
        raise ValueError('incomplete set')
    for kind, part in parts.items():
        name = f'{key}.{kind}.age'
        if (part['name'] != name or not re.fullmatch('[0-9a-f]{64}', part['sha256'])
                or type(part['bytes']) is not int or part['bytes'] < 1
                or (verified and part['remote'] != f'{cfg[kind]}/{name}')):
            raise ValueError('invalid set')


def publish(cfg, key):
    timestamp(key)
    state = Path(cfg['state'])
    pending = state / (key + '.pending.json')
    parts = json.loads(private(pending).read_text())
    check_parts(cfg, key, parts, False)
    if 'drive_folder_id' in cfg:
        check_drive(cfg, parts['dump']['bytes'])
    receipts = {}
    for kind in PARTS:
        part = parts[kind]
        receipts[kind] = transfer(state, part['name'], part['sha256'], cfg['rclone'], cfg[kind])
    # A receipt is eligible for retention and freshness checks only after all three uploads.
    name = key + '.json'
    receipt = state / name
    if not receipt.exists():
        atomic_json(receipt, receipts)
    if json.loads(private(receipt).read_text()) != receipts:
        raise ValueError('catalog conflict')
    copy_verified(receipt, f"{cfg['catalog']}/{name}", sha256(receipt), cfg['rclone'], 900)
    completed = state / 'complete'
    completed.mkdir(mode=0o700, exist_ok=True)
    target = private(completed, True) / name
    if not target.exists():
        os.link(receipt, target)
    if not target.samefile(receipt):
        raise ValueError('local catalog conflict')
    pending.unlink()


def inventory(cfg, now):
    complete = private(Path(cfg['state']) / 'complete', True)
    records = {}
    for path in complete.glob('sugar-*.json'):
        if timestamp(path.stem) > now:
            raise ValueError('future backup')
        parts = json.loads(private(path).read_text())
        check_parts(cfg, path.stem, parts)
        records[path.stem] = parts
    if not records:
        raise ValueError('no complete backup')
    return records


def expired(keys, now, policy, protected):
    # Keep the newest sample per UTC day, ISO week and calendar month.
    ordered = sorted(keys, reverse=True)
    keep = set(ordered[:2]) | {protected}
    seen = set()
    for key in ordered:
        date = timestamp(key)
        age = now - date
        month = date.year * 12 + date.month
        if age <= timedelta(hours=policy['hours']):
            keep.add(key)
        for unit, bucket, eligible in [
            ('d', date.date(), age <= timedelta(days=policy['days'])),
            ('w', date.isocalendar()[:2], age <= timedelta(weeks=policy['weeks'])),
            ('m', month, now.year * 12 + now.month - month < policy['months']),
        ]:
            if eligible and (unit, bucket) not in seen:
                keep.add(key)
                seen.add((unit, bucket))
    return sorted(set(ordered) - keep)


def retention(cfg, apply=False):
    now = datetime.now(UTC)
    records = inventory(cfg, now)
    policy = cfg.get('retention', DEFAULT_RETENTION)
    protected = cfg.get('restored_set')
    candidates = expired(records, now, policy, protected)
    state = Path(cfg['state'])
    latest = max(records)
    local_candidates = sorted(key for key, parts in records.items()
                              if key not in (latest, protected)
                              and now - timestamp(key) > timedelta(hours=policy['hours'])
                              and any((state / part['name']).exists() for part in parts.values()))
    plan = {'local': local_candidates, 'remote': candidates}
    if not apply:
        return plan
    if any(state.glob('sugar-*.retiring')):
        raise ValueError('previous expiry needs review')
    if protected not in records or now - timestamp(latest) > timedelta(hours=7):
        raise ValueError('need a confirmed restore and recent backup')
    # Never expire anything on a failed integrity check of the recovery anchors.
    for key in {latest, protected}:
        for part in records[key].values():
            verify_remote(part['remote'], part['sha256'], cfg['rclone'], 900)
        verify_remote(f"{cfg['catalog']}/{key}.json", sha256(state / 'complete' / (key + '.json')),
                      cfg['rclone'], 900)
    for key in local_candidates:
        for part in records[key].values():
            local = state / part['name']
            if local.exists():
                if sha256(local) != part['sha256']:
                    raise ValueError('local mismatch')
                local.unlink()
    if cfg.get('expire_remote') is True:
        if 'drive_folder_id' in cfg:
            check_drive(cfg)
        for key in candidates:
            for part in records[key].values():
                verify_remote(part['remote'], part['sha256'], cfg['rclone'], 900)
            # Two object stores cannot commit a deletion atomically. Quarantine
            # the set first and block later pruning if either operation fails.
            retiring = state / (key + '.retiring')
            (state / 'complete' / (key + '.json')).rename(retiring)
            for part in records[key].values():
                remote_command(cfg['rclone'], 900, 'deletefile', part['remote'])
            retiring.rename(state / (key + '.expired'))
    return plan


def check_drive(cfg, required_bytes=0):
    # Drive permits duplicate names. Match exactly one folder and pin its ID.
    config, remote = cfg['rclone'], cfg['dump']
    validate_remote(config, remote)
    parent, name = remote.rsplit('/', 1)
    expected = cfg['drive_folder_id']
    if not isinstance(expected, str) or not expected:
        raise ValueError('missing folder ID')
    items = json.loads(remote_command(config, 90, 'lsjson', parent, '--dirs-only',
                                      '--max-depth', '1', capture=True))
    matches = [item.get('ID') for item in items if item['Name'] == name and item['IsDir']]
    if matches != [expected]:
        raise ValueError('unexpected Drive folder')
    quota = json.loads(remote_command(config, 90, 'about', remote.split(':')[0] + ':',
                                      '--json', capture=True))
    free = quota.get('free')
    if type(free) is not int or free <= required_bytes:
        raise ValueError('Drive quota unavailable or insufficient')
    return {'free_bytes': free}


def run(cfg, action, retry=None):
    if action == 'check-drive':
        return check_drive(cfg)
    validate(cfg)
    state = Path(cfg['state'])
    if action == 'check':
        now = datetime.now(UTC)
        if now - timestamp(max(inventory(cfg, now))) > timedelta(hours=7):
            raise ValueError('stale backup')
        return
    with exclusive(state / '.schedule.lock'):
        if action == 'plan':
            return {'expire_candidates': retention(cfg)}
        if action == 'retry':
            publish(cfg, retry)
            return
        if action != 'backup':
            raise ValueError('invalid action')
        if 'drive_folder_id' in cfg:
            check_drive(cfg)
        root = Path(cfg['deployment'])
        command = ['docker', 'compose', '--env-file', str(root / '.env'), '--env-file',
                   str(root / 'release.env'), '-f', str(root / 'compose.yaml'), 'exec', '-T',
                   'db', 'pg_dump', '--no-password', '-U', 'designer', '-d', 'hardware_designer',
                   '-Fc', '--no-owner', '--no-acl']
        key = snapshot(cfg, command)
        publish(cfg, key)
        if cfg.get('apply_retention') is True:
            retention(cfg, apply=True)
        return {'id': key}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['backup', 'check', 'plan', 'retry', 'check-drive'])
    parser.add_argument('--config', type=Path, required=True)
    parser.add_argument('--id')
    args = parser.parse_args()
    os.umask(0o077)
    try:
        result = run(json.loads(private(args.config).read_text()), args.action, args.id)
    except Exception:
        print(json.dumps({'status': 'failed', 'action': args.action}))
        raise SystemExit(1)
    print(json.dumps({'status': 'ok', **(result or {})}))
