# Server Town — design reconciliation

Status: general visual direction accepted on 2026-12-03. The mockup is a design
reference; production architecture and implementation planning remain to finish.
No production town application or deployment changes made.

The user confirmed this direction again and asked to proceed on 2026-12-03.
The next deliverable is the production implementation plan, beginning with the
real-data town foundation rather than more mockup work.

## Direct user decisions

- Keep the deployed homelab_live/HomeDash evaluation running.
- Build our own alternative UI within the fork.
- Host the normal UI and the alternative UI at separate endpoints.
- Retain the previously planned operational features and integrations.
- Place container buildings by broad functional category. Detailed named avenues
  and a complicated district taxonomy are unnecessary.
- Prioritise desktop design. Defer further mobile iteration until the desktop
  composition is settled (direct correction on 2026-12-03).
- The general KayKit island/town direction is accepted. No more mockup changes
  are requested at this point.
- Include the **Internet node** in the real town. Record it now; do not extend
  the mockup just to show it.
- Support changing the generation seed to explore different town layouts.
- Include the Tailscale tailnet as part of the topology: the Unraid connection,
  remote devices/peers and their network relationships.
- Seed preview/apply/restore behaviour described below is agreed.

The supplied `docs/design/references/server-town-design-plan.md` is exploratory
design material, not a set of independently authorised implementation steps.
Its suggested assets, metaphors and build order remain proposals to evaluate.

## Proposed endpoint and data architecture

- `/viz/`: existing normal network visualisation.
- `/town/`: new Server Town frontend.
- `/api/...`: shared collection, metrics, history, categories and operations.
- A link in each interface switches views. Each keeps its own camera/layout
  preferences and consumes the same underlying data.
- Preserve the currently deployed evaluation while the town is designed and
  developed locally. Do not replace the running source snapshot to show a mockup.
- One shared collector avoids polling every service twice when both UIs are open.

The Python/Three.js fork remains the foundation. Implementation choices proposed
for the first milestone: React/TypeScript with Vite for interface controls,
direct Three.js for the scene, and Python's SQLite support for layouts, settings
and new history. Preserve the existing Python HTTP server and integration loop;
no second backend is needed. The existing `/viz/` and its JSON history remain
compatible. The scene owns animation outside React's render cycle.

Keep data collection independent of browser visits. Existing integration polling
continues; collect host Docker/Tailscale metadata every 20 seconds, publish cached
town state, and sample town history every 20 seconds with 60-second min/max/mean
rollups retained for 24 hours. Missing samples stay missing. Initial town settings
may be saved, while host/container operations are deferred to a later milestone.

Implementation will first support source freshness, all-container inventory,
stable identities, truthful container lifecycle/intent states, Internet/LAN/tailnet
topology and saved seeded layouts. Rendering uses the chosen layout during replay.
Read-only host metadata will come through a fixed-command SSH collector;
the application will not need a Tailscale admin key for host-visible peers.
Runtime credentials are configured at deployment, not embedded in source.

Read-only feasibility check on 2026-12-03: existing SSH access works; Docker,
Tailscale, Bash and jq are available on Unraid; its Tailscale daemon reports
Running and exposes five peers, three online. This verifies a host-visible view,
not a guarantee of complete tailnet-wide administrative inventory.

## Existing requirements carried forward

- Personal admin use; no initial login/accounts/roles.
- Container updates banner with timestamps and explicit unknown/failed checks.
- Docker containers and Compose stacks, with advanced stack details.
- Individual container restart, stack restart and Compose Manager autostart.
- Logs through Dozzle, embedded if practical.
- Media, network, storage and host/container statistics and service integrations.
- Exact figures stay accessible even when town objects provide the overview.
- Website wallpaper/background capability remains in scope. Sky, scene backdrop
  and UI backdrop are candidate placements rather than a settled implementation.
- Respect existing hardware-probe prohibitions and Tdarr restart caveat.

## Town concepts from the reference — proposed

- A modern low-poly town with stable, seeded placement and four district types:
  Office, Industrial, Suburban and Rural.
- One container per building; disks as fields, RAM as parking, traffic as cars
  and disk I/O as trucks. Traffic scale and congestion must reflect available
  measurements; unknown link capacity must not imply congestion.
- Desktop and phone are first-class, with a fixed camera angle, pan/zoom and
  click/tap details. No essential hover-only interactions.
- Current state includes traces of the past 24 hours; replay has play, pause and
  scrub, and renders directly at a selected historical timestamp.
- Differentiate healthy-idle, intentionally stopped, unhealthy and unknown.
- Retain exact metrics, a visible legend and links to operational screens.
- Cache is visually distinct from application RAM; normal cache is not an alert.
- The Internet must remain a visible topology node connected to the island's
  network gateway. Its final appearance is open; it must not disappear when
  replacing the original network visualisation with the town. Proposed details:
  connectivity and upload/download figures where measured, with explicit unknown
  state when the necessary data is unavailable.

## Tailscale and remote topology

Treat the tailnet as a first-class network layer alongside Internet and LAN.
Represent remote devices, their connection to Unraid and advertised subnet/exit
routes where available. Show online/offline/unknown and last-seen information;
direct versus relayed connections and traffic figures are useful when exposed by
the chosen collector. Final visual treatment remains open; no further mockup
work is requested.

The existing Unraid infrastructure reference identifies the host Tailscale plugin
as the active VPN integration, separate from the Headscale-related containers
stopped earlier. Verify current runtime state and available read-only data during
the integration phase. This requirement does not request starting or changing
any VPN service or network configuration.

Tailnet devices require stable identities across seed changes and history replay.
Include them in the shared topology contract and retain them in every generated
layout. Missing telemetry is unknown, not proof that a peer or the tailnet is down.

## Category placement and Compose membership

The user selected category-based placement. Each container remains individually
visible and categorised; categories determine location, not Compose membership.
Use a small set of broad functional categories, with user-editable assignments
and a visible default for unassigned services. No detailed street naming is
required. Exact category names and their building styles remain open.

Proposed interaction: selecting a Compose stack highlights all its buildings
and opens stack controls, even when its members are in different areas.

## Seeded layouts

User requirement: allow changing the seed and seeing different generated layouts.
The seed must affect the island shape, terrain, road network, district placement
and building arrangement, rather than only decorative variation. Every generated
layout must retain all services, the Internet node and tailnet topology, respect category membership
and remain usable without overlapping buildings or disconnected roads.

Proposed controls: an editable seed, a Shuffle button to choose a new one, and a
preview before Apply. Persist the applied seed/layout and retain the previous
layout for Restore. Applying a layout changes presentation, not container state,
category assignments, Compose settings or collected history. This belongs in the
production design; no further mockup work is requested.

Reproducibility requires the seed, generator version and layout inputs. Save the
generated placements as well, so routine refreshes, metrics updates and container
restarts never reshuffle the town. New containers fill available/reserved lots
without moving existing buildings; recategorising a service moves that service.
An explicit seed change can regenerate the full composition. Replay uses stable
service identities on the chosen layout rather than regenerating the town at
each historical sample.

## Asset and historical-data work

The user selected **KayKit** after reviewing the interactive comparison on
2026-12-03. Use KayKit City Builder Bits as the town's base art direction.
The comparison uses its original glTF models, colours and shared texture atlas;
the original CC0 licence is included with the assets. Check compatible packs
and rural/crop coverage separately before choosing additional assets.

The existing history has aggregate series. Real town replay requires stable IDs
and time series for containers, volumes/disks, memory categories, incidents and
topology/category changes. Missing historical data should remain unknown.
Do not fabricate a full day of history after deployment.

Candidate history design: collect at 15–30 seconds, retain minute mean/min/max
or peak/event summaries so brief spikes survive replay. Sampling and retention
remain design decisions; the operational view may need fresher data than town.

## Next discussion

The user authorised a small comparison, now available in
`design/town-comparison/` (see its README for sources and instructions).
It uses eight real buildings from Kenney City Kit Commercial 2.1 and eight from
KayKit City Builder Bits 1.0, matching plots, shared scenery, cameras and lighting.
It includes mock service details, moving cars, pan/zoom and a mobile pack switch
with a details sheet. Desktop rendering and mobile selection were verified.

KayKit is the chosen art direction. Next, finish the town design and approve
the implementation plan. The study does not cover all district types, historical
replay or live service integrations. Production `/town/` work has not started;
the deployed `/viz/` remains running unchanged.

## Full town mockup — 2026-12-03

The user authorised the next visual spike: a full KayKit town with broad service
categories and visible activity/incident states. It lives in
`design/town-comparison/town/` and runs locally at
`http://localhost:4173/town/`. This is separate from the deployed app.

The proposed composition groups 33 sample services into Media, Workloads,
Data & network, and Tools, with storage yards and a memory parking area. These
groupings are proposals to react to, not additional user decisions.

The mockup includes calm/busy/incident scenarios, day/dusk/night, district focus,
building and storage selection, sample exact metrics and history, service search,
and a sample update banner. Desktop details use a side panel; phone details use
a bottom sheet. Normal work, intentional stop, health failure and unknown data
have distinct states. It is not connected to live services and cannot restart
anything. Restart, stack management, Compose Manager autostart, wallpaper,
real history/replay and service integrations remain requirements for the product.

Current asset limitations: building warmth instead of individual lit windows;
original KayKit crates as temporary disk allocation art instead of fields/crops.
Review the full composition before deciding on production implementation.

### Island revision

The user rejected the square street grid and uniform plots as dystopian, asking
for an island or similar landscape, curves, variation, a roundabout or a hill.
The next mockup replaces the slab/grid with an irregular island and sandy shore,
a coastal loop and winding lanes, a garden roundabout, a wooded hill with a
water-tower lookout, varied building sizes/spacing/orientation and storage on
small waterfront jetties. Buildings and props retain the chosen KayKit art.
All service states, exact sample figures and existing interactions are retained.
Review and verification for this revision focus on desktop only.

### Congestion and incident visibility revision

The user requested near-deadlocked traffic at 95% load, then clarified the
incident scenario, and suggested a building fire for a down container.
The mockup now uses Calm 5%, Busy 72%, and Incidents 95%. Roads carry a much
larger instanced KayKit fleet with dense queues, brake lights and intermittent
movement; at 95% the movement window is about 7% of the cycle. This is a server
work/load metaphor. Numeric network bandwidth remains separately available;
production mapping must preserve this distinction rather than implying measured
link congestion from a CPU reading.

A confirmed unexpected container exit is shown as a burning building with flames,
smoke, glow and a prominent clickable DOWN marker. The sample incident is now a
Radarr exit rather than a failing health check in a running container. Unknown
telemetry, intentionally stopped containers and high CPU usage do not burn.
The exact detail panel identifies the simulated failure and retains sample data.
Capacity and unknown-data badges have stronger contrast and larger text.

## Next phase after visual agreement

Stop expanding the mockup and settle the production boundaries: retain the shared
Python collector/API, decide the frontend application boundary and history store,
and define the real data contract for containers, categories, topology (including
Internet, LAN and Tailscale), host metrics, incidents and persisted seeded layouts.
Then write the staged implementation
plan. The first implementation milestone should be a read-only `/town/` using
real container identities/states and metrics while `/viz/` continues to work.
History collection should begin early so later replay uses actual stored data.
Operations, Compose Manager controls and the remaining integrations follow the
initial real-data slice; they remain in scope.
