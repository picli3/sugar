import json
import secrets
from pathlib import Path
import subprocess
import tarfile
import tempfile
import unittest
from datetime import datetime, timedelta
from unittest.mock import patch

from drill import download
from schedule import (DEFAULT_RETENTION, STAMP, UTC, check_drive, exclusive, expired, inventory,
                      publish, retention, run, snapshot, validate)


def key_at(when):
    return f'sugar-{when.strftime(STAMP)}-' + 'a' * 32


def write(path, content):
    path.write_text(content)
    path.chmod(0o600)


def fixture(root, app_key=None):
    deploy = root / 'deployment'
    deploy.mkdir(mode=0o700)
    state = root / 'state'
    state.mkdir(mode=0o700)
    write(deploy / '.env', 'AI_ENCRYPTION_KEY=' + (app_key or secrets.token_hex(32)) + '\n')
    write(deploy / 'release.env', 'IMAGE_TAG=' + 'a' * 40 + '\n')
    write(deploy / 'compose.yaml', 'services: {}\n')
    write(deploy / 'unrelated', 'excluded')
    config = root / 'rclone.conf'
    write(config, ''.join(f'[{k}]\ntype = alias\nremote = {root}/{k}\n' for k in ('dump', 'config', 'catalog')))
    cfg = dict(deployment=str(deploy), state=str(state), rclone=str(config),
               dump='dump:sets', config='config:sets', catalog='catalog:sets')
    for k in ('config', 'dump'):
        path = str(root / (k + '.key'))
        subprocess.run(['age-keygen', '-pq=false', '-o', path], check=True, capture_output=True)
        cfg[k + '_identity'] = path
        cfg[k + '_recipient'] = subprocess.check_output(['age-keygen', '-y', path], text=True).strip()
    return cfg


class ScheduleTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.cfg = fixture(self.root)
        self.state = Path(self.cfg['state'])

    def backup(self):
        return snapshot(self.cfg, ['printf', 'PGDMP-synthetic'])

    def test_disjoint_remotes_locks_and_private_inputs(self):
        validate(self.cfg)
        with self.assertRaises(ValueError):
            validate(dict(self.cfg, catalog='dump:elsewhere'))
        with self.assertRaises(ValueError):
            validate(dict(self.cfg, dump_recipient=self.cfg['config_recipient']))
        with exclusive(self.state / '.schedule.lock'), self.assertRaises(BlockingIOError):
            run(self.cfg, 'backup')
        with exclusive(self.root / 'deployment/.deploy.lock'), self.assertRaises(BlockingIOError):
            self.backup()
        (self.root / 'deployment/.env').chmod(0o644)
        with self.assertRaises(ValueError):
            self.backup()

    def test_failed_catalog_then_retry_and_recovery(self):
        key = self.backup()
        with patch('schedule.copy_verified', side_effect=OSError), self.assertRaises(OSError):
            publish(self.cfg, key)
        with self.assertRaises(FileNotFoundError):
            run(self.cfg, 'check')
        run(self.cfg, 'retry', key)
        run(self.cfg, 'check')
        self.assertEqual(run(self.cfg, 'plan'), {'expire_candidates': {'local': [], 'remote': []}})
        self.assertFalse((self.state / (key + '.pending.json')).exists())
        self.assertNotIn(b'AI_ENCRYPTION_KEY', (self.root / 'catalog/sets' / (key + '.json')).read_bytes())
        with tempfile.TemporaryDirectory() as work:
            folder = Path(work)
            self.assertEqual(download(self.cfg, folder), key)
            self.assertEqual((folder / 'dump').read_bytes(), b'PGDMP-synthetic')
            with tarfile.open(folder / 'config') as archive:
                self.assertEqual(archive.getnames(), ['.env', 'release.env', 'compose.yaml'])
                self.assertEqual(archive.extractfile('.env').read(), (self.root / 'deployment/.env').read_bytes())
        with self.assertRaises(ValueError):
            retention(self.cfg, True)
        with self.assertRaises(ValueError):
            inventory(self.cfg, datetime.now(UTC) - timedelta(days=1))
        with patch('schedule.datetime', wraps=datetime) as clock:
            clock.now.return_value = datetime.now(UTC) + timedelta(hours=8)
            with self.assertRaises(ValueError):
                run(self.cfg, 'check')
        target = self.root / 'dump/sets' / (key + '.dump.age')
        target.write_bytes(b'bad')
        with tempfile.TemporaryDirectory() as work, self.assertRaises(ValueError):
            download(self.cfg, Path(work), key)
        with self.assertRaises(ValueError):
            retention(dict(self.cfg, restored_set=key), True)

    def test_retention_never_removes_anchors_or_recent_representatives(self):
        now = datetime(2026, 12, 24, 18, tzinfo=UTC)
        keys = [key_at(now - timedelta(hours=6*i)) for i in range(4*400)]
        protected = keys[-1]
        removed = expired(keys, now, DEFAULT_RETENTION, protected)
        for index in (0, 1, 8, 12, 4*39, 4*115, -1):
            self.assertFalse(keys[index] in removed, keys[index])
        for index in (9, 13, 4*40, 4*114, -2):
            self.assertTrue(keys[index] in removed, keys[index])
        self.assertFalse(expired(keys[-2:], now, DEFAULT_RETENTION, None))

    def test_only_confirmed_expiry_removes_known_objects(self):
        now = datetime.now(UTC)
        sets = []
        for n in (410, 405, 400, 0):
            with patch('schedule.datetime', wraps=datetime) as clock:
                clock.now.return_value = now - timedelta(days=n)
                key = self.backup()
            publish(self.cfg, key)
            sets.append(key)
        cfg = dict(self.cfg, restored_set=sets[0])
        self.assertEqual(retention(cfg), {'remote': [sets[1]], 'local': sets[1:3]})
        target = self.root / 'dump/sets' / (sets[1] + '.dump.age')
        self.assertTrue((self.state / target.name).exists())
        retention(cfg, True)
        self.assertTrue(target.exists())
        self.assertFalse((self.state / target.name).exists())
        other = target.parent / 'unrelated.age'
        other.write_bytes(b'keep')
        retention(dict(cfg, expire_remote=True), True)
        self.assertFalse(target.exists())
        self.assertEqual(other.read_bytes(), b'keep')
        self.assertEqual(set(inventory(cfg, datetime.now(UTC))), set(sets) - {sets[1]})

    def test_failed_remote_deletion_quarantines_set_and_stops_expiry(self):
        now = datetime.now(UTC)
        ids = []
        for days in (410, 401, 400, 0):
            with patch('schedule.datetime', wraps=datetime) as clock:
                clock.now.return_value = now - timedelta(days=days)
                key = self.backup()
            publish(self.cfg, key)
            ids.append(key)
        cfg = dict(self.cfg, restored_set=ids[0], expire_remote=True)
        with patch('schedule.remote_command', side_effect=OSError), self.assertRaises(OSError):
            retention(cfg, True)
        self.assertTrue((self.state / (ids[1] + '.retiring')).exists())
        with self.assertRaisesRegex(ValueError, 'expiry needs review'):
            retention(cfg, True)
        self.assertIn(ids[0], inventory(cfg, datetime.now(UTC)))

    def test_drive_preflight_is_read_only_and_rejects_wrong_or_duplicate_folders(self):
        cfg = dict(self.cfg, dump='GDrive:Sugar-Backups/database', drive_folder_id='expected')
        folder = dict(Name='database', ID='expected', IsDir=True)
        with patch('schedule.remote_command', side_effect=[json.dumps([folder]), '{"free":5000}']) as cmd:
            self.assertEqual(run(cfg, 'check-drive'), {'free_bytes': 5000})
            self.assertEqual([call.args[2] for call in cmd.call_args_list], ['lsjson', 'about'])
        for listing in ([], [dict(folder, ID='other')], [folder, folder]):
            with patch('schedule.remote_command', return_value=json.dumps(listing)), patch('schedule.snapshot') as dump:
                with self.assertRaises(ValueError):
                    run(cfg, 'backup')
                dump.assert_not_called()
        for quota in ('{}', '{"free":100}', '{"free":-1}'):
            with patch('schedule.remote_command', side_effect=[json.dumps([folder]), quota]):
                with self.assertRaises(ValueError):
                    check_drive(cfg, 120)
