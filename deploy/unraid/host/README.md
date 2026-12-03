# Read-only metadata bridge

Install `read-state.sh` at `/mnt/disk1/homedash/host/read-state.sh`, owned by root,
mode 0755. It calls existing Docker/Tailscale CLIs and exports only allowlisted
metadata. It does not probe hardware, read container environments or operate
containers. Bash, jq, timeout, Docker and Tailscale are required on the host.

Create a dedicated SSH identity under `/mnt/user/appdata/homedash/ssh/` and mount
that directory read-only at `/run/homedash-ssh`. Private key mode must be 0600.
Pin the host key in `known_hosts` using an already trusted host connection.

The matching authorised public key must have these options:

```
restrict,command="/mnt/disk1/homedash/host/read-state.sh"
```

Configure the collector outside Git in the existing config.toml:

```toml
[[integration]]
type = "unraid_host"
id = "unraid-metadata"
host = "10.0.0.2"
user = "root"
identity_file = "/run/homedash-ssh/id_ed25519"
known_hosts_file = "/run/homedash-ssh/known_hosts"
```

Persist the restricted public-key entry with the host's existing Unraid SSH key
configuration. Do not replace other entries or modify the SSH daemon settings.
The host-visible tailnet inventory does not require a Tailscale admin token.

GHCR builds are triggered by project pushes or manual workflow dispatch. Deploy
an immutable commit tag or digest, retain the previous image and back up state
before switching. Both `/viz/` and `/town/` are served on port 9877.
