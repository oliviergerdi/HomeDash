"""Vendor-independent town state. Absence of evidence never becomes an outage."""
import datetime
import hashlib
import math
import copy


def number(value):
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) else None


def timestamp(value):
    if number(value) is not None: return value
    try:
        if value and not value.startswith('0001-'):
            return datetime.datetime.fromisoformat(value.replace('Z', '+00:00')).timestamp()
    except (ValueError, TypeError, AttributeError): pass
    return None


def category(name):
    name = name.lower()
    if any(x in name for x in ('plex', 'sonarr', 'radarr', 'bazarr', 'readarr', 'overseerr', 'prowlarr', 'tautulli')): return 'media'
    if any(x in name for x in ('tdarr', 'qbittorrent', 'syncthing', 'shinobi', 'motionboi', 'flaresolverr', 'webdav')): return 'work'
    if any(x in name for x in ('adguard', 'npm_', 'headscale', 'tailscale', 'postgres', 'redis', '-db', '_db', 'sql', 'supabase', 'gasso', 'ntfy', 'cloudflare')): return 'data'
    return 'tools'


def normalise_state(roles, settings, now):
    host_entry = next(iter(roles.get('unraid_host', [])), {})
    metrics = next(iter(roles.get('town_metrics', [])), {})
    sampled = number(host_entry.get('sampled_at'))
    fresh = bool(host_entry.get('up')) and sampled is not None and 0 <= now-sampled <= 60
    metric_time = number(metrics.get('sampled_at'))
    metric_fresh = bool(metrics.get('up')) and metric_time is not None and 0 <= now-metric_time <= 60
    docker = host_entry.get('docker') or {}
    tail = host_entry.get('tailscale') or {}
    docker_ok = fresh and docker.get('status') == 'ok'
    tail_ok = fresh and tail.get('status') == 'ok'
    sources = []
    for sid, ok, last, present in [('docker', docker_ok, sampled, bool(docker)), ('tailscale', tail_ok, sampled, bool(tail)), ('glances', metric_fresh, metric_time, bool(metrics))]:
        sources.append({'id': sid, 'status': 'ok' if ok else 'stale' if present else 'unknown',
                        'last_success_at': last if ok else None, 'error': None if ok else 'No recent successful collection',
                        **({'visibility': 'host-visible'} if sid == 'tailscale' else {})})
    host = dict(metrics.get('host') or {}) if metric_fresh else {}
    for key in ('cpu_percent', 'memory_bytes', 'memory_total_bytes', 'cache_bytes', 'rx_bytes_per_second', 'tx_bytes_per_second'):
        host[key] = number(host.get(key))
    host['cpu_percent'] = max(0, min(100, host['cpu_percent'])) if host['cpu_percent'] is not None else None
    host['sampled_at'] = metric_time
    metric_by_name = {c.get('name'): c for c in metrics.get('containers', [])} if metric_fresh else {}
    containers, incidents = [], []
    stopped = {event.get('id'): event['time'] for event in docker.get('events', []) if event.get('action') == 'stop' and number(event.get('time')) is not None and 0 <= now-event['time'] <= 180}
    for c in docker.get('containers') or []:
        name = c.get('name') or 'unnamed'
        labels = c.get('labels') or {}
        identity = ':'.join(str(labels[k]) for k in ('project', 'service', 'replica')) if all(labels.get(k) for k in ('project', 'service', 'replica')) else name
        cid = 'container:unraid:'+identity
        raw_state = c.get('state') or {}
        running = raw_state.get('status') in ('running', 'restarting', 'paused')
        expected = settings.get('expected_states', {}).get(cid, 'running' if running else settings.get('inferred_states', {}).get(cid, 'stopped'))
        finished = timestamp(raw_state.get('finished_at'))
        stop_time = stopped.get(c.get('id'))
        if stop_time is not None and not running and expected != 'unknown' and (finished is None or abs(stop_time-finished) <= 2): expected = 'stopped'
        if not docker_ok: state = 'unknown'
        elif raw_state.get('status') in ('restarting', 'created') or raw_state.get('health') == 'starting': state = 'starting'
        elif raw_state.get('status') == 'paused': state = 'stopped'
        elif running: state = 'unhealthy' if raw_state.get('health') == 'unhealthy' else 'running'
        elif raw_state.get('status') in ('exited', 'dead') and expected == 'running': state = 'down'
        elif raw_state.get('status') in ('exited', 'dead', 'removed'): state = 'unknown' if expected == 'unknown' else 'stopped'
        else: state = 'unknown'
        m = metric_by_name.get(name, {})
        record = {'id': cid, 'runtime_id': c.get('id'), 'name': name, 'image': c.get('image'),
                  'category': settings.get('categories', {}).get(cid, category(name)),
                  'compose_project': labels.get('project'), 'compose_service': labels.get('service'),
                  'state': state, 'expected_state': expected, 'sampled_at': sampled,
                  'cpu_percent': number(m.get('cpu_percent')), 'cpu_semantics': 'docker-core-percent',
                  'memory_bytes': number(m.get('memory_bytes')), 'rx_bytes_per_second': number(m.get('rx_bytes_per_second')),
                  'tx_bytes_per_second': number(m.get('tx_bytes_per_second'))}
        if state in ('stopped', 'down') and docker_ok:
            for key in ('cpu_percent', 'memory_bytes', 'rx_bytes_per_second', 'tx_bytes_per_second'): record[key] = 0
        containers.append(record)
        if state in ('down', 'unhealthy'):
            incidents.append({'id': 'state:'+cid, 'kind': 'container_'+state, 'target': cid, 'level': 'critical' if state == 'down' else 'warning',
                              'text': name+(' exited unexpectedly' if state == 'down' else ' has a failing health check')})
    containers.sort(key=lambda c: c['id'])
    volumes = []
    if metric_fresh:
        for volume in metrics.get('volumes') or []:
            v = dict(volume)
            v['id'] = 'volume:'+hashlib.sha256(str(v.get('mount', v.get('name', ''))).encode()).hexdigest()[:16]
            for key in ('size_bytes', 'used_bytes', 'free_bytes', 'percent'): v[key] = number(v.get(key))
            volumes.append(v)
            if v.get('percent') is not None and v['percent'] >= 90:
                incidents.append({'id': 'capacity:'+v['id'], 'kind': 'capacity', 'target': v['id'], 'level': 'warning', 'text': str(v.get('name'))+' is '+str(round(v['percent']))+'% full'})
    def node(id, kind, name, status='unknown', **extra):
        return {'id': id, 'kind': kind, 'name': name, 'status': status, 'last_seen_at': None,
                'addresses': [], 'routes': [], 'connection': 'unknown', **extra}
    nodes = [node('internet', 'internet', 'Internet'), node('gateway', 'gateway', 'Router', addresses=['10.0.0.1']),
             node('unraid', 'host', 'Unraid', 'online' if docker_ok or metric_fresh else 'unknown', addresses=['10.0.0.2']),
             node('tailnet', 'tailnet', 'Tailscale', 'online' if tail_ok and tail.get('state', {}).get('BackendState') == 'Running' else 'unknown')]
    links = [{'a': 'internet', 'b': 'gateway', 'kind': 'wan'}, {'a': 'gateway', 'b': 'unraid', 'kind': 'lan'}, {'a': 'unraid', 'b': 'tailnet', 'kind': 'vpn'}]
    for key, peer in (tail.get('state', {}).get('Peer') or {}).items():
        pid = 'peer:'+str(peer.get('ID') or key)
        peer_ok = tail_ok and tail.get('state', {}).get('BackendState') == 'Running'
        active = bool(peer.get('Active')) and peer_ok
        connection = 'direct' if active and peer.get('CurAddr') else 'relay' if active and (peer.get('Relay') or peer.get('PeerRelay')) else 'unknown'
        nodes.append(node(pid, 'peer', peer.get('HostName') or peer.get('DNSName') or 'Tailscale peer',
                          ('online' if peer['Online'] else 'offline') if peer_ok and isinstance(peer.get('Online'), bool) else 'unknown',
                          last_seen_at=timestamp(peer.get('LastSeen')), addresses=peer.get('TailscaleIPs') or [],
                          routes=peer.get('PrimaryRoutes') or [], connection=connection))
        links.append({'a': pid, 'b': 'tailnet', 'kind': 'vpn'})
    return {'schema_version': 1, 'collected_at': now, 'sources': sources, 'host': host, 'containers': containers,
            'volumes': volumes, 'nodes': sorted(nodes, key=lambda n: n['id']), 'links': links, 'incidents': incidents}


def validate_layout(layout):
    """Validate geometry as data, including road connectivity and occupied footprints."""
    if not isinstance(layout, dict) or layout.get('schema_version') != 1 or layout.get('generator_version') != 'island-v1':
        raise ValueError('unsupported layout version')
    if not isinstance(layout.get('seed'), str) or not 1 <= len(layout['seed']) <= 64: raise ValueError('seed must be 1–64 characters')
    def scalar(value, low=-500, high=500):
        if number(value) is None or not low <= value <= high: raise ValueError('invalid finite geometry coordinate')
        return value
    def identifier(value):
        if not isinstance(value, str) or not 1 <= len(value) <= 256: raise ValueError('invalid entity ID')
        return value
    islands = layout.get('terrain', {}).get('islands') if isinstance(layout.get('terrain'), dict) else None
    if not isinstance(islands, list) or not 1 <= len(islands) <= 64: raise ValueError('invalid terrain')
    island_ids = set()
    for island in islands:
        iid = identifier(island.get('id'))
        if iid in island_ids: raise ValueError('duplicate island')
        island_ids.add(iid)
        for key in ('x', 'z'): scalar(island.get(key))
        for key in ('radiusX', 'radiusZ'): scalar(island.get(key), 3, 120)
        scalar(island.get('phase'), -100, 100); scalar(island.get('hillHeight'), 0, 30)
    roads = layout.get('roads')
    if not isinstance(roads, list) or not 1 <= len(roads) <= 1000: raise ValueError('invalid roads')
    grid, adjacent, ids, total = {}, [set() for _ in roads], set(), 0
    for i, road in enumerate(roads):
        rid = identifier(road.get('id'))
        if rid in ids: raise ValueError('duplicate road')
        ids.add(rid)
        points = road.get('points')
        if not isinstance(points, list) or not 2 <= len(points): raise ValueError('invalid road points')
        total += len(points)
        if total > 20000: raise ValueError('too many road points')
        for point in points:
            if not isinstance(point, list) or len(point) != 2: raise ValueError('invalid road point')
            x, z = map(scalar, point); cell = (math.floor(x/3.6), math.floor(z/3.6))
            for dx in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    for j, px, pz in grid.get((cell[0]+dx, cell[1]+dz), []):
                        if j != i and (px-x)**2+(pz-z)**2 <= 3.6**2:
                            adjacent[i].add(j); adjacent[j].add(i)
            grid.setdefault(cell, []).append((i, x, z))
    reached, pending = set(), [0]
    while pending:
        i = pending.pop()
        if i not in reached: reached.add(i); pending.extend(adjacent[i]-reached)
    if len(reached) != len(roads): raise ValueError('roads must form a connected network')
    lots = layout.get('lots'); placements = layout.get('placements')
    if not isinstance(lots, list) or len(lots) > 1000 or not isinstance(placements, dict) or len(placements) > 1000: raise ValueError('invalid lots or placements')
    lot_by_id = {}
    for lot in lots:
        lid = identifier(lot.get('id'))
        if lid in lot_by_id: raise ValueError('duplicate lot')
        for key in ('x', 'z', 'rotation'): scalar(lot.get(key))
        scalar(lot.get('width'), .2, 12)
        if lot.get('islandId') not in island_ids: raise ValueError('unknown island')
        if lot.get('category') not in ('media', 'work', 'data', 'tools', 'unassigned', 'topology', 'storage'): raise ValueError('unknown category')
        lot_by_id[lid] = lot
    occupied = []
    for eid, lid in placements.items():
        identifier(eid)
        if not isinstance(lid, str) or lid not in lot_by_id: raise ValueError('unknown lot')
        occupied.append(lot_by_id[lid])
    if len(set(placements.values())) != len(placements): raise ValueError('lot has multiple occupants')
    for i, a in enumerate(occupied):
        for b in occupied[i+1:]:
            dx, dz = b['x']-a['x'], b['z']-a['z']
            if dx*dx+dz*dz > ((a['width']+b['width'])*.71)**2: continue
            axes = [(math.cos(l['rotation']), math.sin(l['rotation'])) for l in (a, b)]
            axes += [(-z, x) for x, z in axes]
            overlap = True
            for ax, az in axes:
                radii = []
                for l in (a, b):
                    c, s = math.cos(l['rotation']), math.sin(l['rotation'])
                    radii.append(l['width']/2*(abs(ax*c+az*s)+abs(-ax*s+az*c)))
                if abs(dx*ax+dz*az) >= sum(radii)-.01: overlap = False; break
            if overlap: raise ValueError('occupied building footprints overlap')
    return copy.deepcopy(layout)
