# HomeDash on Unraid

HomeDash serves the original `/viz/` and the desktop Server Town at `/town/`
from one image: `ghcr.io/oliviergerdi/homedash`. CI tests Python and the locked
Node 24 frontend before publishing `latest` and immutable `sha-<full commit>`
tags. Deploy an immutable tag/digest; retain the previous image for rollback.

Server Town uses the existing Glances feed and a restricted read-only host
exporter for Docker metadata and host-visible Tailscale peers. See
[host setup](host/README.md) and [Compose example](docker-compose.town.example.yml).
No Docker socket, privileged mode, hardware devices or generic SSH command API
is exposed to the application. Runtime credentials remain outside Git.

The Compose Manager project is `homedash`; its project directory is
`/boot/config/plugins/compose.manager/projects/homedash`. App configuration and
keys live under `/mnt/user/appdata/homedash`; state is array-backed at
`/mnt/disk1/homedash/state`. The existing `docknet`, NPM route and LAN/admin VPN
access list remain in place. There are no published production host ports.
Compose Manager autostart remains enabled.

Before switching, back up Compose, configuration and state. Smoke test the
published image as `homedash-candidate` with a separate state directory and a
loopback-only port. Verify both UIs, assets, source freshness, saved layouts,
restart persistence and malformed static paths. Then replace only the HomeDash
image and recreate that service with `docker compose up -d --no-deps homedash`.
Restore the saved Compose/config and previous image to roll back. Do not run
`down` against unrelated projects.

This first milestone includes stable seeded islands, category assignment,
Preview/Apply/Restore, exact observed details, confirmed-outage fires, dense
load-driven traffic, Tailscale peers and newly recorded 24-hour history.
Unknown observations do not become confirmed outages. Container/stack restart,
Compose autostart editing, image-update checks, richer category pages, Dozzle,
replay and wallpaper selection remain subsequent milestones; the UI labels
unconfigured controls accordingly. Storage landscaping and RAM parking are
also future visual refinements. Glances reported cache can overlap used memory
(including shared memory); the UI shows it separately without adding it to used
RAM or claiming it is all reclaimable.

Assets are packaged locally; KayKit CC0 attribution is included. There is no
runtime CDN dependency for Server Town. The Three.js bundle currently produces
a size advisory during build; performance was checked on the desktop target.

## Verified deployment · 3 December 2026

The running Compose service is pinned to
`ghcr.io/oliviergerdi/homedash@sha256:16a4f3d0307853b4deb9bf5b899eaccf6a142b962eaefeafe17248f558a1e236`
from source commit `e9eb2705727a865f532f6c224390c5ef49ed538f`.
[Publish workflow](https://github.com/oliviergerdi/HomeDash/actions/runs/47114621734)
passed. Both HTTPS views, packaged assets, saved seeds, candidate restart
persistence and invalid-path rejection were verified. Final checks passed:
41 Python tests and 89 frontend tests; desktop browser console had no errors.
Live collection reported 59 containers and five host-visible Tailscale peers.
The temporary candidate was removed. Previous image, Compose, config and legacy
history remain under `/mnt/disk1/homedash/rollback-before-town` for rollback.

Known source limitation: intentional-stop inference uses the recent 180-second
Docker event window. Failed event collection or a longer collector outage can
make manual stops ambiguous. Durable action intent and complete event coverage
are follow-up work for the Docker control milestone. Host network bytes are
server-interface totals, not measured WAN throughput. Internet/router status
stays unknown until a source can actually measure it. Some projected labels can
overlap at whole-town zoom; the searchable Services list gives exact selection.
