#!/usr/bin/env python3
"""One-time adoption of the existing 0.1.2 container; run on ks-aw-01 as root.

Usage: python3 adopt-012.py /path/to/reviewed/docker-compose.yml
The new code is deployed AFTER adoption through sg-deploy.sh aw-image-probe.
Secrets stay on this host. The old container, image, source and inbox survive.
"""
import datetime
import json
import os
import pathlib
import shutil
import subprocess
import sys


def run(*args, capture=False, **kwargs):
    return subprocess.run(args, check=True, text=True, capture_output=capture, **kwargs)


def main():
    assert os.geteuid() == 0, 'run on host as root'
    root = pathlib.Path('/root/aw-image-probe')
    compose = pathlib.Path(sys.argv[1]).read_text()
    old = json.loads(run('docker', 'inspect', 'aw-image-probe', capture=True).stdout)[0]
    if old['Config'].get('Labels', {}).get('com.docker.compose.project') == 'aw-image-probe':
        print('Already adopted; use sg-deploy.sh aw-image-probe.'); return
    assert old['Config']['Image'] == 'aw-image-probe:0.1.2', 'unexpected baseline image'
    assert not (root / 'docker-compose.yml').exists(), 'compose already exists'
    env = dict(v.split('=', 1) for v in old['Config']['Env'])
    admin = json.loads(run('docker', 'inspect', 'lobster-next-admin', capture=True).stdout)[0]
    live = dict(v.split('=', 1) for v in admin['Config']['Env'])
    assert live['WPBRIDGE_SITE_1_BASE_URL'].rstrip('/') == 'https://aware-wave.com', 'refusing another site'
    sites = {'aware-wave': {'base_url': live['WPBRIDGE_SITE_1_BASE_URL'], 'key_id': live['WPBRIDGE_SITE_1_KEY_ID'], 'private_key': live['WPBRIDGE_SITE_1_PRIVATE_KEY']}}
    values = {k: live[k] for k in ['R2_API_TOKEN', 'R2_ACCOUNT_ID']}
    values.update(PROBE_SECRET=env['PROBE_SECRET'], PROBE_SITES_JSON=json.dumps(sites, separators=(',', ':')),
                  R2_DESIGNS_BUCKET=live.get('R2_DESIGNS_BUCKET') or 'lobster-designs',
                  R2_DESIGNS_PUBLIC_BASE=live.get('R2_DESIGNS_PUBLIC_BASE') or 'https://pub-a88b06f569bd41a3b9e27e29644d520e.r2.dev')
    assert all(values.values()), 'required configuration missing'
    assert all("'" not in v and '\n' not in v and '\r' not in v for v in values.values()), 'unsafe dotenv value'
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%d-%H%M%S')
    backup = pathlib.Path('/root/lobster-phase1/backups') / ('aw-image-probe-adoption-' + stamp)
    backup.mkdir(mode=0o700, parents=True)
    for f in root.iterdir():
        if f.is_file() and f.name != 'cloudflared': shutil.copy2(f, backup / f.name)
    (backup / 'container-inspect.json').write_text(json.dumps(old))
    os.chmod(backup / 'container-inspect.json', 0o600)
    # Create with a restrictive mode BEFORE any credentials are written.
    with os.fdopen(os.open(root / '.env', os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w') as f:
        f.write(''.join(k + "='" + v + "'\n" for k, v in values.items()))
    baseline = 'aw-image-probe-012-backup-' + stamp
    run('docker', 'tag', old['Image'], 'aw-image-probe:local')
    run('docker', 'rename', 'aw-image-probe', baseline)
    try:
        run('docker', 'stop', baseline)
        run('/root/lobster-phase1/scripts/safe-infra-patch.sh', 'compose-new', str(root / 'docker-compose.yml'), 'aw-image-probe', input=compose)
    except BaseException:
        # safe-infra-patch removes the failed NEW compose project; preserve a failing cleanup for investigation.
        live_names = run('docker', 'ps', '-a', '--format', '{{.Names}}', capture=True).stdout.splitlines()
        if 'aw-image-probe' in live_names:
            print('Adoption failed and a new container remains. Inspect safe-patch log; backup=' + str(backup)); raise
        run('docker', 'rename', baseline, 'aw-image-probe'); run('docker', 'start', 'aw-image-probe')
        raise
    print('ADOPTED baseline=0.1.2 backup=' + str(backup) + ' old_container=' + baseline)


if __name__ == '__main__': main()
