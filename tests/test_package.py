"""Offline launcher checks. Set SKILLRELAY_V10_ZIP to test the 1.0.0 migration too."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import hashlib
import json
import os
import shutil
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]
RELAY = ['relay/' + file for file in (
    'sync.cjs', 'portable.cjs', 'proposals.cjs', 'cloud.cjs', 'setup.ps1', 'run.ps1', 'STARTUP.md'
)]


class PackageTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory(prefix='SkillRelay 测试 ')
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name).resolve()
        self.env = dict(os.environ, USERPROFILE=str(self.home), HOME=str(self.home), NODE_OPTIONS='', NODE_PATH='')
        resolved = subprocess.check_output(
            ['node', '-p', "require('os').homedir()"], env=self.env, encoding='utf8').strip()
        self.assertEqual(Path(resolved).resolve(), self.home)
        self.app = self.home / 'app'
        self.vault = self.home / '.skillrelay'
        self.vault.mkdir()
        self.version = self.vault / 'skillrelay.version'
        self.version.write_text('1.1.0')
        (self.vault / 'recovery.key').write_bytes(b'fixture')
        self.data = {}
        for name in RELAY:
            self.payload(name, b'fixture')
        # Always substitute the setup program. No credentials, task registration or network.
        self.payload('relay/setup.ps1', b'param([string]$Repository)\nWrite-Output "fixture=$Repository"\n')
        shutil.copyfile(ROOT / 'launcher.cjs', self.app / 'launcher.cjs')

    def payload(self, name, data):
        path = self.app / 'runtime' / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        self.data[name] = hashlib.sha256(data).hexdigest()
        (self.app / 'files.json').write_text(json.dumps(self.data))

    def invoke(self, *args, success=True):
        result = subprocess.run(['node', self.app / 'launcher.cjs', *args], cwd=self.app, env=self.env,
                                capture_output=True, encoding='utf8', timeout=20)
        self.assertEqual(result.returncode == 0, success, result.stderr)
        self.assertEqual((self.vault / 'recovery.key').read_bytes(), b'fixture')
        return result

    def test_upgrade_keeps_local_files_and_does_not_run_setup(self):
        user_file = self.vault / 'memory.cjs'
        user_file.write_bytes(b'local changes')
        for _ in range(2):
            self.assertNotIn('fixture=', self.invoke('install').stdout)
            self.assertEqual(self.version.read_text(), '1.2.0')
            self.assertEqual(user_file.read_bytes(), b'local changes')
            for name in RELAY:
                self.assertEqual(hashlib.sha256((self.vault / name).read_bytes()).hexdigest(), self.data[name])

    def test_refuses_collision_before_applying_any_files(self):
        (self.vault / 'relay').mkdir()
        conflict = self.vault / RELAY[-1]
        conflict.write_bytes(b'my file')
        self.assertIn('Local changes retained', self.invoke('install', success=False).stderr)
        self.assertEqual(conflict.read_bytes(), b'my file')
        self.assertFalse((self.vault / RELAY[0]).exists())
        self.assertEqual(self.version.read_text(), '1.1.0')

    def test_refuses_tampered_package(self):
        (self.app / 'runtime' / RELAY[-1]).write_bytes(b'changed')
        self.assertIn('Invalid upgrade payload', self.invoke('install', success=False).stderr)
        self.assertEqual(self.version.read_text(), '1.1.0')
        self.assertFalse((self.vault / 'relay').exists())

    def test_checks_cloud_inputs_and_installed_files(self):
        for args in [('bad',), ('owner/..',), ('a/b.',), ('a/b', '-Other'), ('https://localhost',)]:
            self.assertIn('Expected a GitHub', self.invoke('cloud', *args, success=False).stderr)
        self.assertEqual(self.version.read_text(), '1.1.0')
        self.invoke('install')
        (self.vault / 'relay/setup.ps1').write_bytes(b'changed')
        self.assertIn('Missing or modified', self.invoke('cloud', success=False).stderr)

    @unittest.skipUnless(os.name == 'nt' and shutil.which('pwsh.exe'), 'PowerShell 7 on Windows')
    def test_cloud_passes_only_explicit_repository(self):
        self.assertIn('fixture=\n', self.invoke('cloud').stdout)
        self.assertIn('fixture=user/sample-repo', self.invoke('cloud', 'user/sample-repo').stdout)

    @unittest.skipUnless(os.getenv('SKILLRELAY_V10_ZIP'), 'Optional 1.0.0 release fixture')
    def test_upgrade_from_v10(self):
        self.version.write_text('1.0.0')
        (self.vault / 'learning').mkdir()
        (self.vault / 'care').mkdir()
        with ZipFile(os.environ['SKILLRELAY_V10_ZIP']) as old:
            for name in ('care/semantics.py', 'care/care.py', 'memory.cjs'):
                (self.vault / name).write_bytes(old.read('runtime/' + name))
                self.payload(name, (ROOT / 'runtime' / name).read_bytes())
        for name in ('care/dashboard.py', 'care/sources.py', 'care/demo.py', 'learning/SKILL.md', 'auto.ps1'):
            self.payload(name, (ROOT / 'runtime' / name).read_bytes())
        self.payload('learning/learning.md', (ROOT / 'docs/learning.md').read_bytes())
        self.invoke('install')
        self.assertEqual(self.version.read_text(), '1.2.0')
        for name, digest in self.data.items():
            self.assertEqual(hashlib.sha256((self.vault / name).read_bytes()).hexdigest(), digest)


if __name__ == '__main__':
    unittest.main()
