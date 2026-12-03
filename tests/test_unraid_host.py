import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from homelab.integrations.unraid_host import UnraidHost


class UnraidHostTests(unittest.TestCase):
    def integration(self):
        return UnraidHost({'host': '10.0.0.2', 'user': 'root', 'identity_file': '/key', 'known_hosts_file': '/hosts', 'command': '/mnt/disk1/homedash/host/read-state.sh'})

    @patch('homelab.integrations.unraid_host.subprocess.run')
    def test_fixed_command_transport_and_validation(self, run):
        run.return_value = subprocess.CompletedProcess([], 0, json.dumps({'schema_version': 1, 'sampled_at': 1000, 'docker': {}, 'tailscale': {}}), '')
        result = self.integration().poll()
        self.assertEqual(result['unraid_host']['sampled_at'], 1000)
        args, kwargs = run.call_args
        self.assertIn('StrictHostKeyChecking=yes', args[0])
        self.assertEqual(kwargs['timeout'], 8)
        self.assertFalse(kwargs.get('shell', False))

    @patch('homelab.integrations.unraid_host.subprocess.run', side_effect=subprocess.TimeoutExpired('ssh', 8))
    def test_timeout_is_a_failed_source(self, run):
        with self.assertRaises(subprocess.TimeoutExpired): self.integration().poll()

    def test_exporter_handles_empty_docker_and_tailscale_failure(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for name, body in {'docker': '#!/bin/sh\ncase "$1" in ps) exit 0;; events) exit 0;; *) exit 2;; esac\n',
                               'tailscale': '#!/bin/sh\nexit 1\n'}.items():
                p = root/name; p.write_text(body); p.chmod(0o755)
            result = subprocess.run(['bash', 'deploy/unraid/host/read-state.sh'], env={**os.environ, 'PATH': str(root)+':'+os.environ['PATH']}, capture_output=True, text=True, check=True)
            doc = json.loads(result.stdout)
            self.assertEqual(doc['docker']['status'], 'ok')
            self.assertEqual(doc['docker']['containers'], [])
            self.assertEqual(doc['tailscale']['status'], 'error')
            self.assertTrue(doc['errors'])

    def test_inspect_template_produces_complete_json_records(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            docker = root/'docker'
            docker.write_text('''#!/usr/bin/env python3
import re,sys
if sys.argv[1]=='ps': print('runtime-id')
elif sys.argv[1]=='inspect':
    text=sys.argv[sys.argv.index('--format')+1]
    if '.State.Health' in text: raise SystemExit('Docker: map has no entry for key Health')
    text=re.sub(r'{{(?:if|with) .*?}}.*?{{end}}','null',text)
    text=re.sub(r'{{.*?}}','"value"',text)
    print(text)
'''); docker.chmod(0o755)
            tail = root/'tailscale'; tail.write_text('#!/bin/sh\necho \'{"Peer":{}}\'\n'); tail.chmod(0o755)
            result = subprocess.run(['bash', 'deploy/unraid/host/read-state.sh'], env={**os.environ, 'PATH': str(root)+':'+os.environ['PATH']}, capture_output=True, text=True, check=True)
            doc = json.loads(result.stdout)
            self.assertEqual(doc['docker']['status'], 'ok', result.stderr)
            self.assertEqual(len(doc['docker']['containers']), 1)

