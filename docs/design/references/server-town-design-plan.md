# Server Town: design plan

A home server shown as a busy little town. Open the page and see, at a glance, what the last 24 hours have been like.

These are exploratory ideas, not fixed requirements. Change what doesn't work.

## The experience

1. **Open the page:** the town shows the server now, with visible traces of the last 24 hours. This is the default view.
2. **Glance:** quiet, busy, filling up or broken should be obvious without reading a number.
3. **Replay:** one button reruns the last 24 hours in fast motion, with the sun crossing the sky.
4. **Poke:** hover or tap anything for its name and real figures.

Slow sampling is fine (15–30 s or even 1 min). This isn't a live ops console.

## Desktop and phone

Both are first-class.

- Fixed camera angle, no rotation.
- Touch and mouse: drag to pan, pinch or scroll to zoom, tap or click for details.
- Nothing depends on hover.
- On a phone, the whole town should still read at a glance in portrait. Tapping a district flies in.
- Details open in a side panel on desktop and a bottom sheet on phone.
- Phones get fewer cars and lighter effects, with the same meaning.

## Look and feel

- A **modern** stylised town. Not OpenTTD or retro pixel art.
- **Starting point for art: Kenney's city kits; KayKit would also work well.** Low-poly 3D.
- Direction (proposed): soft lighting and shadows, warm lit windows at night, restrained interface. [fable-cities](https://github.com/rawprogress/fable-cities) is a lighting reference, especially at night; it is much heavier than a phone should carry.
- The inspiration is how homelab_live builds nodes and shows data moving between them, **as a busy little city instead of a data-heavy UI**.
- Procedurally generated from a seed and the server's topology, so places stay put between visits. New disks and containers add to the town without reshuffling it.

## Districts

A whole town with four kinds of area. **Each container is assigned a category, and that decides where it appears.**

| District | Example categories (proposed) |
|---|---|
| Office | Databases, dashboards, development and productivity apps |
| Industrial | Transcoding, downloads, backups, CI runners |
| Suburbs | Media, photos, home automation; also Wi-Fi devices as houses |
| Rural | Disks and storage as corn fields and farm buildings |

- Categories are user-editable. Guess a starting one where possible.
- Unassigned containers need a visible default home.
- Changing a category moves only that business.

## Art assets

### Kenney, by district

| District | Starting kit |
|---|---|
| Office | [City Kit Commercial](https://kenney.nl/assets/city-kit-commercial) |
| Industrial | [City Kit Industrial](https://kenney.nl/assets/city-kit-industrial) |
| Suburbs | [City Kit Suburban](https://www.kenney.nl/assets/city-kit-suburban) |
| Rural | [Nature Kit](https://kenney.nl/assets/nature-kit); check it covers corn and farm buildings |
| Everywhere | [City Kit Roads](https://kenney.nl/assets/city-kit-roads), [Car Kit](https://www.kenney.nl/assets/car-kit) |

### Other asset options

| Pack | Cost and licence | Use and caveats |
|---|---|---|
| [KayKit City Builder Bits](https://github.com/KayKit-Game-Assets/KayKit-City-Builder-Bits-1.0) | CC0 | Alternative town base. Includes glTF, 32+ models, so a small set. Test side by side with Kenney. |
| [Quaternius Farm Buildings](https://quaternius.itch.io/lowpoly-farm-buildings) | CC0, name your price | Rural district. 13 buildings in FBX, OBJ and Blend, so convert for web. Commenters report missing textures. |
| Quaternius crops pack | Licence not checked | Possible source for corn fields. |
| [Synty POLYGON City](https://syntystore.com/products/polygon-city-pack) | US$19.99 (listed as sold out) or subscription from US$30/month | More polished. Skip for now; check licence terms for web use first. |

If mixing packs, give them a shared palette and lighting.

## The metaphor

| Server | Town |
|---|---|
| Internet | Highway out of town |
| Router, switch | Main interchange, roundabout |
| Server | Town centre |
| Network traffic | Cars, direction showing in or out |
| Disk reads and writes | Trucks between the fields and town |
| Disk space | One corn field per disk, fuller as it fills |
| RAM | Parking lot; cache shown as faded cars |
| CPU | Lit windows, factory smoke |
| Docker containers | One building each, in its category's district, lit when busy |
| Wi-Fi devices | Houses in the suburbs |
| Load | Congestion |
| Alerts and failures | Smoke, roadworks, flashing lights |
| Spun-down disk | Field asleep |

## Design rules

- **A car is a chunk of data, not a packet.** Scale it logarithmically.
- **Jams must mean something.** Tie road width to link capacity.
- **Calm is a state too.** An idle server is a sleepy village, not a broken page.
- **Normal isn't alarming.** Linux using spare RAM as cache shouldn't look like a crisis.
- **Consistent meaning.** Equal traffic looks equal everywhere.

## The last 24 hours at a glance

| What | Now | Earlier in the window |
|---|---|---|
| Corn | Current fill | Strip showing growth over 24 h |
| Parking | Cars for current RAM use | Marker at the 24 h peak |
| Roads | Current traffic | Wear from total volume |
| Incidents | Active problems | Leftover marks where something spiked or failed |

## Replay

- The last 24 hours in about two minutes, with play, pause and scrub.
- Any moment can be drawn directly from history; no simulation has to run up to it.
- Interpolate between samples so movement stays smooth.
- Short spikes should remain noticeable at replay speed.

## Starting point

Leading option: **fork homelab_live, keep its backend, build a new town front end.** Its integrations return generic "roles" that the page draws, so the town is another way of drawing them. It targets a general homelab; the server here runs Unraid.

Known gaps:

- Its 24-hour history holds totals, so per-disk, per-volume and per-container history needs adding.
- From the code, non-ZFS volumes are all labelled "System disk", which matters for Unraid.
- It was young when checked (12 commits, no stars).

## Build order

1. **Toy town:** fake data, all four districts, a highway, replay slider, on desktop and phone. Answer one question: is it fun, modern and readable?
2. **Real data:** connect the server and start collecting history early.
3. **Last 24 hours:** traces of earlier activity and real replay.
4. **Fill the town:** container categories, devices, incidents.
5. **Charm:** day and night, weather, small details.

## Open question

- Kenney or KayKit as the base, and does it feel modern enough with better lighting? Compare both in the toy town, on desktop and phone.

## References

| Project | Worth borrowing |
|---|---|
| [homelab_live](https://github.com/2nistechworld/homelab_live) (MIT) | Primary inspiration: nodes, flows, integrations, history |
| [isometric-city](https://github.com/amilich/isometric-city) (MIT code; check sprite origins) | Road traffic and car queueing (not its visual style) |
| [liikennematto](https://github.com/klemola/liikennematto) (BSD-3, Elm) | Playful small-town traffic, parking, procedural lots |
| [Signalro](https://github.com/MeyerThorsten/Signalro) (MIT) | Packets as vehicles, themed fleets |
| [GRIDCITY](https://github.com/chapeee/GRIDCITY) (MIT) | Infrastructure as a stable city |
| [Glances](https://github.com/nicolargo/glances) | Server metrics source that homelab_live already reads |
| [Unraid Management Agent](https://github.com/ruaan-deysel/unraid-management-agent) | Alternative Unraid metrics source |
| [fable-cities](https://github.com/rawprogress/fable-cities) (MIT, CC0 assets) | Lighting, night scenes, day cycle |
| [Kenney](https://kenney.nl) | City kits; confirm each pack's licence (typically CC0) |
| [itch.io free 3D city builder assets](https://itch.io/game-assets/free/tag-3d/tag-city-builder) | Further asset browsing; check each licence |
