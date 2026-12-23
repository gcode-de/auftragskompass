"""Automatic updates use fictional hosts/images and never touch real Podman."""
import importlib.util
import hashlib
import contextlib
import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[2] / 'scripts/auto_update.py'


class AutoUpdateTests(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location('auto_update', SCRIPT)
        self.module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.module)
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.root.chmod(0o700)
        self.config = {'container': 999, 'image': 'docker.io/fictional/auftragskompass',
                       'state_dir': str(self.root)}
        self.old = 'a' * 40
        self.new = 'b' * 40
        self.events = []
        self.paths = []
        self.run_branch = 'codex/local-runtime-ci'
        self.gateway = None
        self.free = str(self.module.MINIMUM_FREE_BYTES)

    def api(self, path):
        self.paths.append(path)
        if 'git/ref/' in path:
            return {'object': {'sha': self.new}}
        if 'compare/' in path:
            return {'status': 'ahead'}
        return {'workflow_runs': [{'head_sha': self.new, 'head_branch': self.run_branch,
                'event': 'push', 'status': 'completed', 'conclusion': 'success',
                'path': '.github/workflows/quality.yml', 'id': 1}]}

    def test_public_github_uses_no_credentials_and_rejects_redirects_or_oversized_responses(self):
        with patch.object(self.module.urllib.request, 'build_opener') as build:
            build.return_value.open.return_value = contextlib.nullcontext(io.BytesIO(b'{"fictional":true}'))
            self.assertEqual(self.module.github('fictional'), {'fictional': True})
            request = build.return_value.open.call_args.args[0]
            self.assertIsNone(request.get_header('Authorization'))
            self.assertIsNone(build.call_args.args[0].redirect_request(None, None, 302, '', {}, 'https://evil.example.invalid'))
            build.return_value.open.return_value = contextlib.nullcontext(io.BytesIO(b' ' * (1024 * 1024 + 1)))
            with self.assertRaises(ValueError):
                self.module.github('fictional')

    def test_compare_response_limit_and_safe_failure(self):
        def response(size):
            return contextlib.nullcontext(io.BytesIO(b'{}' + b' ' * (size - 2)))
        with patch.object(self.module.urllib.request, 'build_opener') as build:
            build.return_value.open.return_value = response(1221323)
            self.assertEqual(self.module.github('compare/fictional'), {})
            build.return_value.open.return_value = response(5 * 1024 * 1024)
            self.assertEqual(self.module.github('compare/fictional'), {})
            for path, size in [('compare/fictional', 5 * 1024 * 1024 + 1),
                               ('git/ref/heads/main', 1024 * 1024 + 1)]:
                build.return_value.open.return_value = response(size)
                with self.subTest(path=path), self.assertRaises(self.module.GitHubResponseTooLarge):
                    self.module.github(path)
        config_file = self.root / 'operator.json'
        config_file.write_text(json.dumps(self.config))
        config_file.chmod(0o600)
        output = io.StringIO()
        with patch.object(self.module.sys, 'argv', ['auto_update.py', '--config', str(config_file)]), \
                patch('builtins.open', return_value=contextlib.nullcontext(io.StringIO())), \
                patch.object(self.module.os, 'umask'), \
                patch.object(self.module.fcntl, 'flock'), \
                patch.object(self.module, 'update', side_effect=self.module.GitHubResponseTooLarge('private detail')), \
                contextlib.redirect_stderr(output):
            with self.assertRaises(SystemExit):
                self.module.main()
        self.assertIn('github_response_too_large', output.getvalue())
        self.assertNotIn('private detail', output.getvalue())

    def remote(self, config, args, **kwargs):
        self.events.append(args)
        if args[:2] == ['podman', 'inspect']:
            started = ['systemctl', 'restart', 'ak-test-gateway.service'] in self.events
            core = self.new if started else self.old
            gateway = self.new if started else (self.gateway or core)
            return '\n'.join([core + ' healthy'] * 3 + [gateway + ' healthy'])
        if args[:3] == ['podman', 'image', 'inspect']:
            return 'sha256:' + 'c' * 64 + ' ' + self.new
        if args[0] == 'df':
            return 'Avail\n' + self.free
        if args[0] == 'cat':
            return 'Image=docker.io/fictional/old\nEnvironment=AK_BUILD_REVISION=' + self.old + '\n'
        return ''

    def execute(self, **kwargs):
        with patch.object(self.module, 'github', side_effect=self.api), \
                patch.object(self.module, 'remote', side_effect=self.remote), \
                patch.object(self.module, 'copy_backup', side_effect=lambda *args: self.events.append(['verified-copy'])):
            return self.module.update(self.config, **kwargs)

    def test_update_backs_up_before_replacing_four_pinned_images(self):
        self.assertEqual(self.execute(), 'updated')
        copy = self.events.index(['verified-copy'])
        writes = [i for i, args in enumerate(self.events) if args[:2] == ['python3', '-c']]
        self.assertEqual(len(writes), 4)
        self.assertEqual([args[-1] for args in self.events if args[:2] == ['python3', '-c']],
                         ['/etc/containers/systemd/ak-test-' + name + '.container'
                          for name in ['api', 'worker', 'admin', 'gateway']])
        # The gateway goes first: a new worker's sync needs the new gateway.
        self.assertLess(self.events.index(['systemctl', 'restart', 'ak-test-gateway.service']),
                        self.events.index(['systemctl', 'start', 'ak-test-admin.service']))
        self.assertTrue(all(i > copy for i in writes))
        self.assertTrue(any('update_checkpoint.py' in ' '.join(args) for args in self.events[:copy]))
        self.assertFalse((self.root / 'needs-attention').exists())
        self.assertEqual(json.loads((self.root / 'last-success.json').read_text())['revision'], self.new)

    def test_low_or_unreadable_space_stops_before_the_first_pull(self):
        for free, error in [(str(self.module.MINIMUM_FREE_BYTES - 1), self.module.InsufficientImageSpace),
                            ('-', ValueError)]:
            self.free = free
            self.events.clear()
            with self.subTest(free=free), self.assertRaises(error):
                self.execute()
            self.assertEqual([args[:2] for args in self.events],
                             [['podman', 'inspect'], ['df', '--output=avail']])
            self.assertFalse((self.root / 'needs-attention').exists())

    def test_low_space_reports_its_own_safe_code(self):
        config_file = self.root / 'operator.json'
        config_file.write_text(json.dumps(self.config))
        config_file.chmod(0o600)
        output = io.StringIO()
        with patch.object(self.module.sys, 'argv', ['auto_update.py', '--config', str(config_file)]), \
                patch('builtins.open', return_value=contextlib.nullcontext(io.StringIO())), \
                patch.object(self.module.os, 'umask'), \
                patch.object(self.module.fcntl, 'flock'), \
                patch.object(self.module, 'update', side_effect=self.module.InsufficientImageSpace('private detail')), \
                contextlib.redirect_stderr(output):
            with self.assertRaises(SystemExit):
                self.module.main()
        self.assertEqual(output.getvalue(), 'insufficient_image_space\n')

    def test_current_pending_failed_foreign_or_incomplete_run_never_pulls(self):
        for changes in [{'status': 'in_progress'}, {'conclusion': 'failure'},
                        {'head_sha': self.old}, {'event': 'pull_request'},
                        {'head_branch': 'main'}, {'path': '.github/workflows/other.yml'}]:
            original = self.api
            def api(path):
                result = original(path)
                if 'workflow_runs' in result:
                    result['workflow_runs'][0].update(changes)
                return result
            with self.subTest(changes=changes), patch.object(self.module, 'github', side_effect=api), \
                    patch.object(self.module, 'remote', side_effect=self.remote):
                self.events.clear()
                self.assertEqual(self.module.update(self.config), 'waiting-for-green-head')
                self.assertFalse(self.events)

    def test_same_revision_is_noop_and_non_forward_revision_is_rejected(self):
        self.new = self.old
        self.assertEqual(self.execute(), 'current')
        self.assertFalse((self.root / 'needs-attention').exists())
        self.new = 'b' * 40
        original = self.api
        with patch.object(self.module, 'github', side_effect=lambda path: {'status': 'diverged'} if 'compare/' in path else original(path)), \
                patch.object(self.module, 'remote', side_effect=self.remote):
            with self.assertRaises(RuntimeError):
                self.module.update(self.config)

    def test_image_revision_mismatch_cannot_stop_services(self):
        original = self.remote
        def remote(config, args, **kwargs):
            return 'sha256:' + 'c' * 64 + ' ' + self.old if args[:3] == ['podman', 'image', 'inspect'] else original(config, args, **kwargs)
        with patch.object(self.module, 'github', side_effect=self.api), patch.object(self.module, 'remote', side_effect=remote):
            with self.assertRaises(RuntimeError):
                self.module.update(self.config)
        self.assertFalse((self.root / 'needs-attention').exists())

    def test_checkpoint_copy_write_and_start_failures_block_future_updates_without_rollback(self):
        for phase in ['checkpoint', 'copy', 'write', 'start']:
            original = self.remote
            def remote(config, args, **kwargs):
                if ((phase == 'checkpoint' and 'update_checkpoint.py' in ' '.join(args))
                    or (phase == 'write' and args[:2] == ['python3', '-c'])
                    or (phase == 'start' and args[:2] == ['systemctl', 'start'])):
                    raise subprocess.CalledProcessError(1, args)
                return original(config, args, **kwargs)
            marker = self.root / 'needs-attention'
            marker.unlink(missing_ok=True)
            self.events.clear()
            with self.subTest(phase=phase), patch.object(self.module, 'github', side_effect=self.api), \
                    patch.object(self.module, 'remote', side_effect=remote), \
                    patch.object(self.module, 'copy_backup', side_effect=OSError('private detail') if phase == 'copy' else None):
                with self.assertRaises((OSError, subprocess.CalledProcessError)):
                    self.module.update(self.config)
                self.assertTrue(marker.exists())
                self.events.clear()
                with self.assertRaises(RuntimeError):
                    self.module.update(self.config)
                self.assertEqual(self.events, [])

    def test_backup_copy_requires_matching_size_and_hash_and_private_output(self):
        payload = b'fictional backup contents'
        for corrupt in [False, True]:
            destination = self.root / ('copy-' + str(corrupt))
            def remote(config, args, **kwargs):
                return str(len(payload)) if args[0] == 'stat' else hashlib.sha256(payload).hexdigest() + ' fictional.dump'
            def copy(*args, **kwargs):
                kwargs['stdout'].write(b'fictional damaged contents' if corrupt else payload)
            with self.subTest(corrupt=corrupt), patch.object(self.module, 'remote', side_effect=remote), \
                    patch.object(self.module.subprocess, 'run', side_effect=copy):
                if corrupt:
                    with self.assertRaises(RuntimeError):
                        self.module.copy_backup(self.config, '/fictional.dump', destination)
                else:
                    self.module.copy_backup(self.config, '/fictional.dump', destination)
                    self.assertEqual(destination.read_bytes(), payload)
                    self.assertEqual(destination.stat().st_mode & 0o777, 0o600)

    def test_check_only_has_no_update_side_effect_and_unhealthy_start_is_blocked(self):
        self.assertEqual(self.execute(check_only=True), 'update-available')
        self.assertFalse((self.root / 'needs-attention').exists())
        original = self.remote
        def remote(config, args, **kwargs):
            if args[:2] == ['podman', 'inspect'] and ['systemctl', 'start', 'ak-test-admin.service'] in self.events:
                return '\n'.join([self.new + ' healthy'] * 3 + [self.new + ' unhealthy'])
            return original(config, args, **kwargs)
        with patch.object(self.module, 'github', side_effect=self.api), \
                patch.object(self.module, 'remote', side_effect=remote), patch.object(self.module, 'copy_backup'):
            with self.assertRaises(RuntimeError):
                self.module.update(self.config)
            self.assertTrue((self.root / 'needs-attention').exists())

    def configured(self, branch):
        return {**self.config, 'branch': branch}

    def test_absent_branch_configuration_keeps_the_existing_runtime_branch(self):
        self.assertEqual(self.execute(), 'updated')
        self.assertEqual(self.paths[0], 'git/ref/heads/codex/local-runtime-ci')
        self.assertTrue(all('git/ref/heads/' in path or 'compare/' in path
                            or 'branch=codex%2Flocal-runtime-ci' in path for path in self.paths))

    def test_ux_branch_configuration_drives_ref_selection_run_filter_and_head_assertion(self):
        self.run_branch = 'codex/ux-event-simplification'
        with patch.object(self.module, 'github', side_effect=self.api), \
                patch.object(self.module, 'remote', side_effect=self.remote), \
                patch.object(self.module, 'copy_backup', side_effect=lambda *args: self.events.append(['verified-copy'])):
            self.assertEqual(self.module.update(self.configured('codex/ux-event-simplification')), 'updated')
        self.assertEqual(self.paths[0], 'git/ref/heads/codex/ux-event-simplification')
        self.assertTrue(any('branch=codex%2Fux-event-simplification' in path for path in self.paths))
        self.assertFalse(any('local-runtime-ci' in path for path in self.paths))
        self.assertEqual(json.loads((self.root / 'last-success.json').read_text())['revision'], self.new)
        unit_writes = [args for args in self.events if args[:2] == ['python3', '-c']]
        self.assertEqual(len(unit_writes), 4)

    def test_run_of_another_allowed_branch_or_revision_never_pulls(self):
        self.run_branch = 'codex/ux-event-simplification'
        with patch.object(self.module, 'github', side_effect=self.api), \
                patch.object(self.module, 'remote', side_effect=self.remote):
            self.assertEqual(self.module.update(self.config), 'waiting-for-green-head')
            self.assertFalse(self.events)
        self.run_branch = 'codex/local-runtime-ci'
        original = self.api
        def api(path):
            result = original(path)
            if 'workflow_runs' in result:
                result['workflow_runs'][0]['head_sha'] = self.old
            return result
        self.events.clear()
        with patch.object(self.module, 'github', side_effect=api), \
                patch.object(self.module, 'remote', side_effect=self.remote):
            self.assertEqual(self.module.update(self.configured('codex/ux-event-simplification')),
                             'waiting-for-green-head')
            self.assertFalse(self.events)

    def test_unknown_malformed_or_foreign_branch_configuration_is_rejected_before_github(self):
        rejected = ['Main', 'main ', 'mainline', 'codex/unknown-feature', 'codex/', 'codex/-leading-dash',
                    'codex/ux-event-simplification/../main', 'refs/heads/codex/ux-event-simplification',
                    'codex/UX-event-simplification', ' codex/ux-event-simplification',
                    'codex/ux-event-simplification\n', 'https://evil.invalid/codex/ux-event-simplification',
                    'codex/local-runtime-ci?x=1', '../codex/ux-event-simplification',
                    '', None, True, 123, ['codex/ux-event-simplification']]
        for branch in rejected:
            with self.subTest(branch=branch), \
                    patch.object(self.module, 'github', side_effect=AssertionError('must not contact GitHub')), \
                    patch.object(self.module, 'remote', side_effect=self.remote):
                with self.assertRaises(ValueError):
                    self.module.update(self.configured(branch))
                self.assertEqual(self.events, [])

    def test_main_branch_configuration_is_allowed(self):
        self.run_branch = 'main'
        with patch.object(self.module, 'github', side_effect=self.api), \
                patch.object(self.module, 'remote', side_effect=self.remote), \
                patch.object(self.module, 'copy_backup'):
            self.assertEqual(self.module.update(self.configured('main')), 'updated')
        self.assertEqual(self.paths[0], 'git/ref/heads/main')
        self.assertTrue(any('branch=main' in path for path in self.paths))

    def test_delivery_branch_configuration_is_allowed(self):
        # The availability milestone delivers through codex/kompass-vereinfachen;
        # the host updater may select exactly this branch (image allowlist).
        self.run_branch = 'codex/kompass-vereinfachen'
        with patch.object(self.module, 'github', side_effect=self.api), \
                patch.object(self.module, 'remote', side_effect=self.remote), \
                patch.object(self.module, 'copy_backup'):
            self.assertEqual(
                self.module.update(self.configured('codex/kompass-vereinfachen')),
                'updated')
        self.assertEqual(self.paths[0], 'git/ref/heads/codex/kompass-vereinfachen')
        self.assertTrue(any('branch=codex%2Fkompass-vereinfachen' in path
                            for path in self.paths))

    def test_lagging_gateway_is_brought_forward_with_a_current_core(self):
        self.gateway = 'd' * 40
        self.old = self.new
        self.assertEqual(self.execute(), 'updated')
        self.assertIn('compare/' + 'd' * 40 + '...' + self.new, self.paths)
        self.assertNotIn('compare/' + self.new + '...' + self.new, self.paths)
        self.assertIn(['systemctl', 'restart', 'ak-test-gateway.service'], self.events)

    def test_gateway_must_be_healthy_and_not_ahead_before_anything_changes(self):
        original = self.remote
        def unhealthy(config, args, **kwargs):
            if args[:2] == ['podman', 'inspect']:
                return '\n'.join([self.old + ' healthy'] * 3 + [self.old + ' starting'])
            return original(config, args, **kwargs)
        with patch.object(self.module, 'github', side_effect=self.api), \
                patch.object(self.module, 'remote', side_effect=unhealthy):
            with self.assertRaises(RuntimeError):
                self.module.update(self.config)
        self.gateway = 'e' * 40
        self.events.clear()
        with patch.object(self.module, 'github', side_effect=lambda path: {'status': 'behind'}
                          if path.startswith('compare/' + 'e' * 40) else self.api(path)), \
                patch.object(self.module, 'remote', side_effect=self.remote):
            with self.assertRaises(RuntimeError):
                self.module.update(self.config)
        self.assertFalse(any(args[:2] == ['podman', 'pull'] for args in self.events))
        self.assertFalse((self.root / 'needs-attention').exists())

    def test_operator_configuration_rejects_extra_keys_before_locking(self):
        config_file = self.root / 'operator.json'
        config_file.write_text(json.dumps({**self.config, 'branch': 'codex/local-runtime-ci',
                                           'url': 'https://evil.invalid/'}))
        config_file.chmod(0o600)
        with patch.object(self.module.sys, 'argv',
                          ['auto_update.py', '--config', str(config_file)]), \
                patch.object(self.module, 'github', side_effect=AssertionError('must not contact GitHub')):
            with self.assertRaises(SystemExit) as raised:
                self.module.main()
        self.assertEqual(raised.exception.code, 1)


if __name__ == '__main__':
    unittest.main()
