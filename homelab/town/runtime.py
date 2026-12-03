"""One cache and sampling clock, shared by every browser and both interfaces."""
import copy
import threading
import time
from .model import normalise_state


class TownRuntime:
    def __init__(self, store, clock=time.time):
        self.store, self.clock = store, clock
        self.lock = threading.RLock()
        self.settings = {}
        self.last_record = None
        self.current = normalise_state({}, {}, clock())

    def update(self, roles):
        now = self.clock(); storage_error = None
        try:
            if self.store: self.settings = self.store.get_settings()
            else: storage_error = 'History storage unavailable'
        except Exception:
            storage_error = 'History storage unavailable'
        state = normalise_state(roles, self.settings, now)
        if next(s for s in state['sources'] if s['id'] == 'docker')['status'] != 'ok':
            known = {c['id'] for c in state['containers']}
            with self.lock:
                for c in self.current['containers']:
                    if c['id'] not in known:
                        old = copy.deepcopy(c); old['state'] = 'unknown'
                        for key in ('cpu_percent', 'memory_bytes', 'rx_bytes_per_second', 'tx_bytes_per_second'): old[key] = None
                        state['containers'].append(old)
        try:
            if self.store and not storage_error:
                if next(s for s in state['sources'] if s['id'] == 'docker')['status'] == 'ok':
                    intents = {c['id']: c['expected_state'] for c in state['containers'] if c['state'] != 'unknown'}
                    changed = {k:v for k,v in intents.items() if self.settings.get('expected_states', {}).get(k) != v}
                    if changed: self.settings = self.store.update_settings({'expected_states': changed})
                if self.last_record is None or now-self.last_record >= 20:
                    self.store.record_state(state); self.last_record = now
        except Exception:
            storage_error = 'History storage unavailable'
        if storage_error: state['sources'].append({'id': 'history', 'status': 'unknown', 'last_success_at': self.last_record, 'error': storage_error})
        with self.lock: self.current = state

    def snapshot(self):
        with self.lock: state = copy.deepcopy(self.current)
        if self.clock()-state['collected_at'] > 60:
            for source in state['sources']:
                if source['status'] == 'ok': source.update(status='stale', error='Collector has not refreshed')
            for c in state['containers']:
                c['state'] = 'unknown'
                for key in ('cpu_percent', 'memory_bytes', 'rx_bytes_per_second', 'tx_bytes_per_second'): c[key] = None
            for key in state['host']:
                if key != 'sampled_at': state['host'][key] = None
            for node in state['nodes']: node['status'] = 'unknown'
            state['incidents'] = []
        return state
