"""Fixed-command read-only Unraid Docker/Tailscale metadata collector."""
import json
import subprocess
from ..core import Integration


class UnraidHost(Integration):
    kind = 'unraid_host'
    title = 'Unraid metadata'
    roles = ('unraid_host',)
    env = {'host': 'UNRAID_HOST', 'user': ('UNRAID_USER', 'root'), 'identity_file': 'UNRAID_IDENTITY_FILE',
           'known_hosts_file': 'UNRAID_KNOWN_HOSTS_FILE', 'command': ('UNRAID_COMMAND', '/mnt/disk1/homedash/host/read-state.sh')}
    required = ('host', 'identity_file', 'known_hosts_file')
    every = 20
    keep_stale = True

    def poll(self):
        command = self.cfg['command']
        if command != '/mnt/disk1/homedash/host/read-state.sh': raise ValueError('unsupported host metadata command')
        args = ['ssh', '-T', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=5',
                '-o', 'IdentitiesOnly=yes', '-o', 'UserKnownHostsFile='+self.cfg['known_hosts_file'],
                '-i', self.cfg['identity_file'], self.cfg['user']+'@'+self.cfg['host'], command]
        result = subprocess.run(args, capture_output=True, text=True, timeout=8, check=True)
        if len(result.stdout) > 8*1024*1024: raise ValueError('host export too large')
        doc = json.loads(result.stdout)
        if doc.get('schema_version') != 1 or not isinstance(doc.get('sampled_at'), (int, float)):
            raise ValueError('invalid host export')
        return {'unraid_host': doc}
