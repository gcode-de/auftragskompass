"""Poll green branch-head builds and update the existing Podman test stack as one unit."""
import argparse
import datetime
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import urllib.parse
import urllib.request

REPO = 'gcode-de/auftragskompass'
DEFAULT_BRANCH = 'codex/local-runtime-ci'
# Hard publication allowlist; a configuration can only select one of these exact refs.
BRANCHES = frozenset({'main', 'codex/local-runtime-ci', 'codex/ux-event-simplification',
                      'codex/kompass-vereinfachen'})
CONFIG_KEYS = frozenset({'container', 'image', 'state_dir', 'branch'})
# The public gateway runs the runtime image too; it follows the core but may lag one manual rollout.
NAMES = ['api', 'worker', 'admin', 'gateway']
SHA = r'[a-f0-9]{40}'
# OPS-UPD-02: twice the runtime and admin images, so a pull can neither fill the
# container's quota nor leave the running applications without space.
MINIMUM_FREE_BYTES = 4 * 1024 * 1024 * 1024


def configured_branch(config):
    value = config.get('branch', DEFAULT_BRANCH)
    if (type(value) is not str
            or not (value == 'main' or re.fullmatch(r'codex/[a-z0-9][a-z0-9-]{0,40}', value))
            or value not in BRANCHES):
        raise ValueError('Unsupported update branch')
    return value


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, file, code, message, headers, url):
        return None


class GitHubResponseTooLarge(ValueError):
    pass


class InsufficientImageSpace(RuntimeError):
    pass


def github(path):
    request = urllib.request.Request('https://api.github.com/repos/' + REPO + '/' + path,
                                     headers={'Accept': 'application/vnd.github+json',
                                              'User-Agent': 'AuftragsKompass-updater'})
    with urllib.request.build_opener(NoRedirect()).open(request, timeout=20) as response:
        limit = (5 if path.startswith('compare/') else 1) * 1024 * 1024
        data = response.read(limit + 1)
        if len(data) > limit:
            raise GitHubResponseTooLarge('GitHub response too large')
        return json.loads(data)


def remote(config, args, *, input=None):
    return subprocess.run(['pct', 'exec', str(config['container']), '--', *args],
                          input=input, text=True, capture_output=True, check=True,
                          timeout=900).stdout.strip()


def private_directory(path):
    path = Path(path)
    if (not path.is_absolute() or path.is_symlink() or not path.is_dir()
            or path.stat().st_uid != os.getuid() or path.stat().st_mode & 0o777 != 0o700):
        raise ValueError('Private operator directory required')
    return path


def copy_backup(config, source, destination):
    size = int(remote(config, ['stat', '-c', '%s', source]))
    if size <= 0 or shutil.disk_usage(destination.parent).free < size + 64 * 1024 * 1024:
        raise RuntimeError('Insufficient backup space')
    expected = remote(config, ['sha256sum', source]).split()[0]
    if not re.fullmatch(r'[a-f0-9]{64}', expected):
        raise ValueError('Invalid backup checksum')
    with destination.open('xb') as output:
        os.fchmod(output.fileno(), 0o600)
        subprocess.run(['pct', 'exec', str(config['container']), '--', 'cat', source],
                       stdout=output, stderr=subprocess.PIPE, check=True, timeout=900)
        output.flush()
        os.fsync(output.fileno())
    actual = hashlib.sha256()
    with destination.open('rb') as stored:
        for chunk in iter(lambda: stored.read(1024 * 1024), b''):
            actual.update(chunk)
    if destination.stat().st_size != size or actual.hexdigest() != expected:
        raise RuntimeError('Backup copy not confirmed')


def write_private(path, value):
    with path.open('x') as output:
        os.chmod(path, 0o600)
        json.dump(value, output)
        output.flush()
        os.fsync(output.fileno())
    directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(directory)
    finally:
        os.close(directory)


def require_image_space(config):
    # df honours the container's own quota; the check only reads and runs before
    # anything is pulled, paused or marked.
    lines = remote(config, ['df', '--output=avail', '--block-size=1',
                            '/var/lib/containers']).split()
    if len(lines) != 2 or not re.fullmatch(r'[0-9]+', lines[1]):
        raise ValueError('Free space not readable')
    if int(lines[1]) < MINIMUM_FREE_BYTES:
        raise InsufficientImageSpace('Insufficient image space')


def states(config):
    result = remote(config, ['podman', 'inspect', *['ak-test-' + name for name in NAMES],
                            '--format', '{{index .Config.Labels "org.opencontainers.image.revision"}} {{.State.Health.Status}}'])
    values = result.splitlines()
    if (len(values) != len(NAMES) or len(set(values[:3])) != 1
            or not all(re.fullmatch(SHA + r' healthy', value) for value in values)):
        raise RuntimeError('Healthy consistent stack required')
    return values[0].split()[0], values[3].split()[0]


def update(config, *, check_only=False):
    branch = configured_branch(config)
    state_dir = private_directory(config['state_dir'])
    marker = state_dir / 'needs-attention'
    if marker.exists():
        raise RuntimeError('Previous update requires operator inspection')
    head = github('git/ref/heads/' + branch)['object']['sha']
    if not isinstance(head, str) or not re.fullmatch(SHA, head):
        raise ValueError('Invalid revision')
    runs = github('actions/workflows/quality.yml/runs?' + urllib.parse.urlencode(
        {'branch': branch, 'event': 'push', 'per_page': 1}))['workflow_runs']
    if not runs or any(runs[0].get(key) != value for key, value in {
        'head_sha': head, 'head_branch': branch, 'event': 'push',
        'status': 'completed', 'conclusion': 'success',
        'path': '.github/workflows/quality.yml',
    }.items()):
        return 'waiting-for-green-head'
    revisions = states(config)
    if revisions == (head, head):
        return 'current'
    for current in set(revisions) - {head}:
        if github('compare/' + current + '...' + head).get('status') != 'ahead':
            raise RuntimeError('Only forward updates allowed')
    if check_only:
        return 'update-available'
    require_image_space(config)
    images = {}
    for target in ['runtime', 'admin']:
        tag = config['image'] + ':' + target + '-' + head
        remote(config, ['podman', 'pull', '--quiet', tag])
        image = remote(config, ['podman', 'image', 'inspect', tag, '--format',
                                '{{.Digest}} {{index .Labels "org.opencontainers.image.revision"}}'])
        if not re.fullmatch(r'sha256:[a-f0-9]{64} ' + head, image):
            raise RuntimeError('Image revision not confirmed')
        images[target] = config['image'] + '@' + image.split()[0]
    unit_dir = '/etc/containers/systemd/'
    before = {name: remote(config, ['cat', unit_dir + 'ak-test-' + name + '.container']) + '\n'
              for name in NAMES}
    after = {}
    for name, contents in before.items():
        if 'AutoUpdate=' in contents or 'Secret=ak-test-bootstrap,' in contents:
            raise RuntimeError('Conflicting updater or bootstrap')
        contents, count = re.subn(r'^Image=.*$', lambda _: 'Image=' + images['admin' if name == 'admin' else 'runtime'], contents, flags=re.M)
        if count != 1:
            raise ValueError('Exactly one image required')
        if name != 'admin':
            contents, count = re.subn(r'^Environment=AK_BUILD_REVISION=.*$', lambda _: 'Environment=AK_BUILD_REVISION=' + head, contents, flags=re.M)
            if count != 1:
                raise ValueError('Exactly one build revision required')
        after[name] = contents
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    basename = 'preupdate-' + head[:12] + '-' + stamp
    backup = '/var/backups/auftragskompass-test/' + basename + '.dump'
    write_private(state_dir / (basename + '-quadlets.json'), before)
    # Persist before pausing: a crash or any uncertain migration requires human inspection.
    write_private(marker, {'revision': head, 'backup': backup})
    remote(config, ['python3', '/etc/auftragskompass-test/update_checkpoint.py',
                    '--project', 'ak-test', '--file', backup])
    copy_backup(config, backup, state_dir / (basename + '.dump'))
    writer = ('import os,sys,tempfile; from pathlib import Path; p=Path(sys.argv[1]); '
              'fd,t=tempfile.mkstemp(dir=p.parent,prefix=".ak-update-"); '
              'f=os.fdopen(fd,"w"); f.write(sys.stdin.read()); f.flush(); os.fsync(f.fileno()); '
              'f.close(); os.chmod(t,0o644); os.replace(t,p)')
    for name, contents in after.items():
        remote(config, ['python3', '-c', writer, unit_dir + 'ak-test-' + name + '.container'], input=contents)
    remote(config, ['systemctl', 'daemon-reload'])
    # The checkpoint leaves the gateway serving public forms. Restart it before
    # the core: a new worker may sync operations only the new gateway knows,
    # and the API and administration wait for a healthy worker.
    remote(config, ['systemctl', 'restart', 'ak-test-gateway.service'])
    remote(config, ['systemctl', 'start', 'ak-test-admin.service'])
    if states(config) != (head, head):
        raise RuntimeError('New stack not confirmed')
    record = state_dir / (basename + '-success.json')
    write_private(record, {'revision': head, 'images': images, 'backup': backup})
    os.replace(record, state_dir / 'last-success.json')
    marker.unlink()
    return 'updated'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--config', required=True)
    parser.add_argument('--check-only', action='store_true')
    args = parser.parse_args()
    try:
        config_path = Path(args.config)
        if (config_path.is_symlink() or config_path.stat().st_uid != os.getuid()
                or config_path.stat().st_mode & 0o777 != 0o600):
            raise ValueError('Private operator configuration required')
        config = json.loads(config_path.read_text())
        if (not {'container', 'image', 'state_dir'} <= set(config) or not set(config) <= CONFIG_KEYS
                or type(config['container']) is not int or config['container'] <= 0
                or not re.fullmatch(r'docker.io/[a-z0-9_-]+/auftragskompass', config['image'])):
            raise ValueError('Invalid operator configuration')
        configured_branch(config)
        os.umask(0o077)
        with open('/run/lock/auftragskompass-update.lock', 'a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            print(update(config, check_only=args.check_only))
    except GitHubResponseTooLarge:
        print('github_response_too_large', file=sys.stderr)
        raise SystemExit(1) from None
    except InsufficientImageSpace:
        print('insufficient_image_space', file=sys.stderr)
        raise SystemExit(1) from None
    except Exception:
        # Never print API bodies, command output, configuration or private paths.
        print('Update not confirmed; inspect operator state and service health', file=sys.stderr)
        raise SystemExit(1) from None


if __name__ == '__main__':
    main()
