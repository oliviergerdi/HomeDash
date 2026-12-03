# Server Town Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a desktop `/town/` showing real Unraid containers, Internet/LAN/Tailscale topology and metrics in a persistent, seed-generated KayKit island, while preserving `/viz/`.

**Architecture:** Extend the existing Python collector and HTTP server with a versioned town data model and SQLite persistence. React/TypeScript owns controls, selection and settings; a direct Three.js engine owns geometry and animation. Both interfaces consume one shared collection process; the first milestone can save presentation settings but cannot operate containers.

**Tech Stack:** Python 3.13+ standard library HTTP/SQLite/unittest; React, TypeScript, Vite, Three.js, Vitest; existing KayKit CC0 assets. Keep Three.js 0.160.1 for the initial extraction; resolve compatible frontend build dependencies from official documentation when scaffolding and commit the lockfile. Production is one multi-stage Docker image with a Python runtime, not a Node server.

**Spec:** `docs/superpowers/specs/2026-12-03-server-town-design.md`, including the earlier operational requirements carried forward there.

## Global Constraints

- Keep the deployed homelab_live/HomeDash evaluation running.
- Host the normal UI and the alternative UI at separate endpoints.
- Prioritise desktop design. Defer further mobile iteration until the desktop composition is settled.
- Personal admin use; no initial login/accounts/roles.
- Include Internet, LAN and Tailscale; retain stable node identities across seed changes.
- Missing telemetry is unknown. Intentional stop, unexpected exit, health failure and high CPU are separate conditions.
- A building fire represents a confirmed unexpected down container; high load alone never causes fire.
- Traffic is a server load/work metaphor; bandwidth remains a separately measured figure.
- Seed changes support Preview, Apply and Restore; routine metric updates never reshuffle buildings.
- Never run `fwupdmgr`, `ddcutil`, active DDC/I2C or firmware discovery, GPU/monitor-bus probes, VM force-stop/start, or PCI reset/rebind operations.
- Preserve existing stopped services, host Tailscale settings, DNS and proxy access rules.
- Source credentials stay outside Git. Config belongs in appdata; persistent database/state belongs on the array.
- No further mockup expansion. The spike remains a visual reference with explicitly simulated data.

## Review Focus

1. Collector timeout or partial data must not turn missing containers/peers into fires or zero-valued measurements: Tasks 1, 3 and 6.
2. Container recreation and unordered source results must retain identity, category and building placement: Tasks 1 and 5.
3. Two open dashboards applying different seeds must receive a conflict instead of silently overwriting layouts: Tasks 2 and 4.
4. A poll gap or database restart must preserve history gaps and spike min/max without fabricating a full day: Tasks 2 and 3.
5. Invalid layouts, unsafe static paths and asset failures must produce bounded errors and keep existing `/viz/` available: Tasks 4, 5 and 7.

## Milestone boundary and later plans

This plan ships a real-data foundation. Subsequent plans implement Docker/Compose operations and update detection; media/service integrations and Dozzle; full history replay, storage/rural art and wallpaper integration; then responsive refinement. These are retained requirements, not removals from scope. Start recording real history in this milestone so later replay has actual samples.

## Repository findings

- `homelab/server.py`: shared collector loop, cached role data, existing `/api/state`, `/api/topology`, `/api/alerts`, `/api/history`, static `/viz/`, JSON history and topology revisions.
- `homelab/integrations/glances.py`: useful host/container/storage metrics, but some missing values become zero and all non-ZFS volumes are named System disk.
- `Dockerfile`: Python runtime only; no current frontend build step or runtime host access.
- `deploy/unraid/docker-compose.yml`: existing evaluation config and image; no Docker socket or host SSH key mounted.
- `design/town-comparison/town/`: accepted island, activity and incident reference. Do not ship its scenario fixtures as live data.
- Read-only host check: Docker, Tailscale, Bash and jq available; Python is not on the host PATH. Use Bash/jq for the host export. Five host-visible Tailscale peers, three online, were observed on 2026-12-03.

## Contract and file responsibilities

Create `homelab/town/` with focused `model.py`, `store.py`, `runtime.py`, `http.py`; new host integration `homelab/integrations/unraid_host.py`; exporter `deploy/unraid/host/read-state.sh`.

Create `web/town/` for the production frontend: `src/api.ts`, `src/types.ts`, `src/App.tsx`, `src/components/`, `src/scene/{engine,layout,terrain,traffic,incidents}.ts`, and licensed assets under `public/assets/kaykit/`. Build into `web/town/dist`; never into the existing `viz` directory.

**TownState v1** has `schema_version:1`, `collected_at` (UTC Unix seconds), `sources`, `host`, `containers`, `volumes`, `nodes`, `links`, `incidents`. Each source has `id`, `status` (`ok|stale|unknown`), `last_success_at`, `error`. Numeric metrics are numbers or null, never numeric strings; rates are bytes/second and sizes bytes. Host CPU is 0–100; per-container CPU semantics must be identified rather than silently clamped to host CPU units.

Containers have stable `id`, `runtime_id`, `name`, `image`, `category`, `compose_project`, `compose_service`, `state` (`running|starting|unhealthy|down|stopped|unknown`), `expected_state` (`running|stopped|unknown`), `sampled_at`, `cpu_percent`, `memory_bytes`, `rx_bytes_per_second`, `tx_bytes_per_second`. Prefer host/project/service/replica identity from Compose labels; use host/name when those labels are absent. Runtime Docker IDs may change without changing logical IDs.

Topology nodes have `id`, `kind` (`internet|gateway|host|tailnet|peer`), `name`, `status`, `last_seen_at`, `addresses`, `routes`, `connection` (`direct|relay|unknown`). Distinguish observed traffic/path data from configured relationships. Internet connectivity/rates remain unknown when the actual source cannot measure them; host NIC totals are not automatically WAN totals. Tailscale source reports `visibility:"host-visible"`.

**Layout v1** has `schema_version:1`, `generator_version:"island-v1"`, `seed` (1–64 UTF-8 characters), `revision`, `terrain`, `roads`, `districts`, `lots`, `placements`. Placement keys are logical entity IDs. Saved lots allow additive allocation without regenerating existing buildings. Coordinates must be finite and within ±500 world units. Bound one document to 1 MiB, 1,000 entities/lots and 20,000 road points. API server validates connectivity, unique IDs and footprint separation as well as syntax.

## Task 1: Read-only host snapshot and truthful normalisation

**Files:** create `deploy/unraid/host/read-state.sh`, `homelab/integrations/unraid_host.py`, `homelab/town/{__init__,model}.py`, `tests/__init__.py`, `tests/test_town_model.py`, `tests/test_unraid_host.py`, `tests/fixtures/town/`; modify `homelab/core.py` and `homelab/integrations/glances.py`.

**Interfaces:** exporter emits `{schema_version:1, sampled_at, docker:{status,containers,events}, tailscale:{status,state}, errors}`. `UnraidHost.poll() -> dict` supplies role `unraid_host`. `normalise_state(roles:dict, settings:dict, now:float) -> dict` produces TownState v1. Integration settings: host, user, identity_file, known_hosts_file, command, interval=20. Runtime command is fixed `/mnt/disk1/homedash/host/read-state.sh`.

- [ ] Write fixtures/assertions for unordered Docker entries, recreation under the same Compose identity, running/unhealthy/exited states, explicitly expected stopped services, absent metrics, peer last-seen/relay fields, and failure in only one source.
- [ ] Run `python3 -m unittest tests.test_town_model tests.test_unraid_host -v`; confirm failures name missing modules/interfaces.
- [ ] Implement the host exporter using only Bash, jq and read-only Docker/Tailscale commands. Export an allowlist of metadata/state/Compose labels; never full inspect JSON, environment variables or authentication files. Capture bounded recent stop/die events; use command timeouts and report each subsection's failure independently. Tests inject fake CLI executables instead of calling real services.
- [ ] Implement the SSH integration with subprocess argument arrays, BatchMode, fixed command, known-host checking and an 8-second timeout. Configuration comes from TOML/environment paths; do not embed or generate runtime credentials in code. No generic command endpoint.
- [ ] Add a `town_metrics` Glances role using the already fetched raw values: retain nulls and actual filesystem names/mounts. Preserve existing role payloads and polling so `/viz/` remains compatible. Register the additional role in `homelab/core.py`.
- [ ] Implement normalisation. Only fresh, authoritative unexpected exit/dead state with expected-running intent becomes down. A health-check failure stays unhealthy. Missing inventory, daemon failure and uncertain intent stay unknown; all initially stopped services default to stopped intent. Explicit saved stopped intent takes priority. Preserve source timestamps and capabilities.
- [ ] Run both test modules and a shell fixture check covering jq/CLI errors and empty inventory; verify no source failure is interpreted as healthy zero or a mass outage. Commit the scoped task files.

## Task 2: SQLite settings, versioned layouts and real history

**Files:** create `homelab/town/store.py`, `tests/test_town_store.py`.

**Interfaces:** `TownStore(path:str)`; `get_settings() -> dict`; `update_settings(patch:dict) -> dict`; `get_layout() -> dict|None`; `apply_layout(layout:dict, base_revision:str|None) -> dict`; `restore_layout(base_revision:str) -> dict`; `record_state(state:dict) -> None`; `history(start:int,end:int,step:int=60) -> dict`. Define `LayoutConflict` for stale writes. Database path: `$STATE_DIR/town.sqlite3`.

- [ ] Write tests for persistence after reopen, first layout, apply/restore, stale-revision conflict, category/intent settings surviving seed changes, concurrent reader/writer use and missing intervals.
- [ ] Run `python3 -m unittest tests.test_town_store -v`; confirm missing-interface failures.
- [ ] Implement versioned SQLite migrations and bounded transactions for settings, active/previous layouts, 20-second numeric samples, incident transitions and 60-second mean/min/max/count rollups. Keep 24 hours of measurements; retain active settings/layouts independently. Do not import aggregate legacy JSON as per-container history.
- [ ] Use per-thread/per-operation SQLite connections with a 5-second busy timeout; never reuse a default sqlite connection across HTTP and collector threads. Use WAL on the local array-backed state path. Keep legacy `history.json` untouched.
- [ ] Test a spike in one 20-second sample survives the minute maximum, a poll gap remains missing, expired measurements are pruned and a database restart does not backfill synthetic values. Run the module; commit scoped files.

## Task 3: Cached town runtime and history sampling

**Files:** create `homelab/town/runtime.py`, `tests/test_town_runtime.py`; modify `homelab/server.py` collector initialisation/loop.

**Interfaces:** `TownRuntime(store:TownStore, clock:Callable)`; `update(roles:dict) -> None`; `snapshot() -> dict`. Runtime takes copies of existing cached roles, normalises via Task 1, records via Task 2 at most every 20 seconds and publishes a cached snapshot. Freshness threshold is 60 seconds for the host export; retain source timestamps independently.

- [ ] Write tests using an injected clock for boot with no sources, 20-second sampling, a 60-second stale source, recovery, unchanged logical IDs after recreation and no duplicate collection when two clients read snapshots.
- [ ] Run `python3 -m unittest tests.test_town_runtime -v`; verify missing-interface failures.
- [ ] Initialise the runtime/store once in `server.main()`. Copy source roles while holding the existing lock; normalisation/database work runs after releasing it. Preserve existing history/alert work. A town storage failure must be reported without stopping legacy collection.
- [ ] Ensure snapshots do not poll SSH or integrations from HTTP handlers. State remains available with explicit source/storage errors after partial failure.
- [ ] Run Tasks 1–3 tests together; commit the runtime and integration changes.

## Task 4: Additive API and `/town/` static serving

**Files:** create `homelab/town/http.py`, `tests/test_town_http.py`; modify `homelab/server.py` Handler/static MIME handling.

**Interfaces:** `handle_town_request(handler, runtime, store) -> bool` delegates only the new namespace; `validate_layout(layout:dict) -> dict` in `model.py` returns a clean document or raises ValueError. Routes: `GET /api/town/state`, `GET /api/town/layout`, `GET /api/town/settings`, `GET /api/town/history?start=&end=&step=60`; `POST /api/town/layout` with `{base_revision,layout}`; `POST /api/town/layout/restore` with `{base_revision}`; `POST /api/town/settings` with allowlisted category/expected-state presentation settings. Layout GET returns `{layout:LayoutV1|null}`; apply/restore return `{layout:LayoutV1}`. State/settings/history GET return their respective documents. No container-control endpoints in this milestone.

- [ ] Write HTTP tests with a local ephemeral server for state freshness, layout conflict (409), invalid bodies (400/413), unknown routes (404), history range validation, and absence of operational mutation routes.
- [ ] Test that `/viz/`, its API routes and `/` redirect retain their existing behaviour; town can be absent without making legacy routes fail.
- [ ] Implement delegated routes. Serve `web/town/dist` under `/town/`, redirect `/town` to `/town/`, and add GLB/glTF/bin/texture MIME support. Realpath containment must reject plain and encoded traversal and symlinks escaping the town root.
- [ ] Validate saved layout connectivity and footprints before committing. Both seed apply and restore require the current revision; settings cannot update arbitrary config/credential fields. History ranges must be ordered and at most 86,400 seconds; allowed steps are 60, 300 and 900 seconds. All timestamps are UTC Unix seconds; display uses Africa/Johannesburg.
- [ ] Run `python3 -m unittest tests.test_town_http -v` and the full Python suite; commit scoped API/static changes.

## Task 5: Deterministic island generation and saved-layout controls

**Files:** create `web/town/package.json`, lockfile, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/{types,api}.ts`, `src/scene/{layout,layout.test}.ts`, `src/components/SeedControls.tsx`.

**Interfaces:** `generateLayout(seed:string, inputs:LayoutInputs):LayoutV1`; `reconcileLayout(saved:LayoutV1, inputs:LayoutInputs):LayoutV1`; `validateLayout(layout:LayoutV1):LayoutProblem[]`. `LayoutInputs` contains sorted stable entity IDs, category IDs and topology links, not live metric values. `TownApi` exposes typed getState/getLayout/getSettings/getHistory/applyLayout/restoreLayout/updateSettings matching Task 4.

- [ ] Establish the Vite React/TypeScript project with base `/town/`, strict TypeScript, Vitest, `/api` dev proxy to the Python server and locked dependencies. Scripts: `dev`, `build`, `typecheck`, `test`. Use the HTML-entry production bundle so Python serves generated HTML/assets directly.
- [ ] Write tests proving: same seed/version/inputs gives identical output despite input ordering; several seeds change terrain/roads/district positions; every input entity including Internet/tailnet appears once; valid road connectivity and non-overlapping footprints; metric-only changes do not change layout.
- [ ] Implement a named deterministic PRNG/hash with generator version `island-v1`; independent random streams for terrain, roads, districts, lots and vegetation avoid cascading unrelated changes. Generate reserved lots for additions. If a district fills, append a connected overflow islet and lots without modifying existing terrain/roads/buildings. Never silently omit an entity or reshuffle to make room.
- [ ] Test 20 fixed seeds with inventories of 1, 33, 64 and 128 entities, then add/recreate/remove entities and recategorise one service. Retain removed slots as vacant reservations; only the recategorised service moves. Empty/missing peers do not remove the Internet/gateway nodes.
- [ ] Implement editable seed, Shuffle, local Preview, Apply and Restore. Cancel/refresh before Apply leaves the saved world intact. Handle 409 by keeping the preview and offering reload of the active revision; do not overwrite automatically.
- [ ] Run `npm test -- --run` and `npm run typecheck` in `web/town`; commit the frontend boundary and deterministic layout controls.

## Task 6: Production scene and real-data desktop controls

**Files:** create `web/town/src/{main,App}.tsx`, styles, `components/{TownCanvas,Overview,IncidentList,DetailsPanel,ServiceList}.tsx`, `scene/{engine,terrain,traffic,incidents}.ts`, scene/data-mapping tests and licensed assets under `public/assets/kaykit/`.

**Interfaces:** `createTownScene(canvas:HTMLCanvasElement, callbacks:{onSelect(id:string):void}):TownScene`; scene methods `setLayout(layout:LayoutV1)`, `setState(state:TownState)`, `focusEntity(id:string)`, `resetView()`, `setMotion(enabled:boolean)`, `dispose()`. Scene selection uses stable IDs and never contains simulated fixture state in production mode.

- [ ] Write mapping tests: fire only for confirmed down; unhealthy has a different non-fire signal; stopped/unknown never burn; unknown CPU/storage does not become zero fill; reclaimable cache is visually distinct from application RAM. All represented entities remain selectable through the service/topology lists.
- [ ] Extract/refactor the accepted island/art/activity code into focused TypeScript modules using generated saved layouts. Preserve the uneven shore, curved lanes, roundabout, hill, variation and waterfront; remove hardcoded service names, mock scenarios and numeric samples. Keep the spike unchanged as a reference.
- [ ] Add Internet, gateway/host and tailnet/peer scene objects with clear links and selectable measured details. Remote peers can occupy connected satellite islands; offline and unknown do not appear as container fires. Display host-visible tailnet coverage explicitly.
- [ ] Map measured host CPU load to the accepted dense/slow traffic metaphor. Use the existing approximately 7% movement window near 95% as an artistic mapping, not a claim of measured network congestion. Continue to show actual bandwidth numerically and unknown source status explicitly.
- [ ] Mount Three.js once through TownCanvas and update it imperatively; React owns panels/forms. Dispose render loops, controls, observers, GPU resources and fetches on unmount. Poll cached state every 5 seconds; do not restart the scene or move buildings on refresh. Keep rotation disabled and pan/zoom/select working on desktop.
- [ ] Implement operational controls as clearly unavailable in this milestone; do not present fake update results. Show the update banner only when a real future update provider supplies a result, otherwise expose the feature as not configured. Include a working link to `/viz/`.
- [ ] Run frontend tests, typecheck and production build. Open through the in-app browser at the actual `/town/` path; verify seed Preview/Apply/Restore, desktop selection, peer details, stale-source recovery, resize, disposal and no console errors. No mobile pass at this stage. Commit scoped production UI changes.

## Task 7: Package and prove the read-only milestone

**Files:** modify `Dockerfile`, `.dockerignore`, `deploy/unraid/README.md`; create `deploy/unraid/docker-compose.town.example.yml` and `deploy/unraid/host/README.md`; extend HTTP/package smoke tests.

**Interfaces:** image contains `/app/viz` and `/app/web/town/dist`, serves both on 9877, persists `STATE_DIR=/data` and existing configuration. Add runtime `openssh-client` for the configured fixed-command metadata transport. Existing evaluation Compose/image is not overwritten by this task.

- [ ] Add a Node build stage for the locked frontend and copy its dist into the Python runtime. Preserve existing collector tools and entrypoint. Keep assets local and licences packaged; no runtime CDN dependency.
- [ ] Document deployment of the fixed read-only exporter and a dedicated runtime SSH key restricted to that command with forwarding/PTY disabled. Prepare its Compose key/known-host mounts read-only and settings outside Git. Do not install keys or modify host access as part of merely writing the example.
- [ ] Run Python tests, frontend checks/build and image build. Start a disposable local container on a distinct port with fixture snapshots; verify `/viz/`, `/town/`, models/textures, both API namespaces, layout persistence across restart, invalid static paths and unknown-state behaviour when SSH is unavailable. This uses a local test container, not a production container restart.
- [ ] Review the complete branch and file diff, including accidental secrets and retained existing route behaviour. Prepare a candidate Unraid deployment/runbook using a separate image tag and state backup/rollback; leave the current evaluation running.
- [ ] Before live deployment, present the actual tested image/config and any host-collector access change for review. Existing session permissions may already cover routine deployment, but a new runtime access credential must be handled explicitly rather than inherited from this agent's SSH access.

## Subsequent plans, in order

1. Docker & Compose Manager: live stack membership/details, individual restart, stack restart, autostart toggle, action history and intentional-stop handling. Inspect the plugin's actual persisted format before writing it. Resolve the documented Tdarr restart hazard before exposing that action for Tdarr.
2. Real container-image update checks: checked timestamps, unavailable/failed/unknown states, authentic homepage banner; preserve restart versus update/recreate semantics.
3. Operational categories, media queues/streams, qBittorrent, Tdarr and other retained service APIs; Dozzle embedding/direct fallback; one shared polling layer.
4. Real 24-hour traces/replay using stored IDs and min/max events; storage fields/crops and disk I/O trucks; wallpaper/background selection.
5. Desktop polish and then responsive refinement, following user feedback on the production direction.

## Completion evidence

Working `/town/` and `/viz/` from the same candidate image; actual source-state semantics; saved and repeatable seed changes; Internet and measured host-visible tailnet; truthful gaps in newly collected history; documented unknown/unconfigured features; tests and desktop browser checks passing. No production switch is implied by local completion.

## Planning sources

- [Vite backend integration](https://vite.dev/guide/backend-integration) and current official Vite configuration docs via Context7: build assets separately and serve them through the existing backend.
- [Python 3.13 sqlite3](https://docs.python.org/3.13/library/sqlite3.html): transaction/threading behaviour informs per-thread connections.
- [Tailscale CLI reference](https://tailscale.com/docs/reference/tailscale-cli): read-only status output is the initial source, supplemented by the actual host feasibility check.

## Self-review

Coverage: this milestone implements shared collection, state/freshness, Internet/LAN/tailnet, seed settings, persistence, history start and the accepted desktop world. Every retained operational/visual requirement outside it is assigned to a subsequent plan above. Interfaces in Tasks 1–7 use the same state/layout/API names. Review-focus cases are assigned explicit checks in their owning tasks. Runtime host access remains a deployment concern with a concrete example, not an unstated prerequisite or requested credential now.

## Task 8: Publish GHCR image and deploy the project build

User extension: publish our project image and repoint the existing Unraid service to it.

**Files:** `.github/workflows/container.yml`, deployment/runbook and Compose examples.

- [ ] Add CI for Python/frontend checks and Docker build/push to ghcr.io/oliviergerdi/homedash with immutable commit tags and OCI source/revision labels.
- [ ] Push the reviewed feature commits to the user's project and run the workflow; verify its image digest.
- [ ] Install the fixed read-only exporter and its restricted runtime SSH identity; never expose a generic command or Docker socket in the application.
- [ ] Start an isolated candidate using the published image and copied configuration; verify real data, both UIs, asset loading, seed Apply/Restore, history and collector freshness.
- [ ] Back up live Compose/config/state, repoint homedash to the GHCR digest, recreate only this service and verify HTTPS /viz/, /town/ and both APIs. Retain the previous image/config for rollback.
- [ ] Report the deployed image/digest, URLs, tests and any measured data limitations.
