"""Thread-safe-by-connection SQLite state, optimistic layout writes and truthful rollups."""
import contextlib
import json
import os
import sqlite3
import uuid
from .model import number


class LayoutConflict(ValueError): pass


class TownStore:
    def __init__(self, path):
        self.path = path
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        with self.connect() as db:
            db.executescript('''
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK(id=1), doc TEXT NOT NULL);
                INSERT OR IGNORE INTO settings VALUES(1,'{"categories":{},"expected_states":{}}');
                CREATE TABLE IF NOT EXISTS layouts (slot TEXT PRIMARY KEY, doc TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS samples (series TEXT NOT NULL, ts INTEGER NOT NULL, value REAL NOT NULL, PRIMARY KEY(series,ts));
                CREATE TABLE IF NOT EXISTS rollups (series TEXT NOT NULL, ts INTEGER NOT NULL, total REAL NOT NULL, count INTEGER NOT NULL,
                    minimum REAL NOT NULL, maximum REAL NOT NULL, PRIMARY KEY(series,ts));
                CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, target TEXT, doc TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS incident_state (id TEXT PRIMARY KEY, doc TEXT NOT NULL);
                CREATE INDEX IF NOT EXISTS samples_time ON samples(ts);
                CREATE INDEX IF NOT EXISTS rollups_time ON rollups(ts);
                CREATE INDEX IF NOT EXISTS events_time ON events(ts);
                PRAGMA user_version=1;
            ''')

    @contextlib.contextmanager
    def connect(self):
        db = sqlite3.connect(self.path, timeout=5)
        try:
            with db: yield db
        finally: db.close()

    def get_settings(self):
        with self.connect() as db: return json.loads(db.execute('SELECT doc FROM settings WHERE id=1').fetchone()[0])

    def update_settings(self, patch):
        if not isinstance(patch, dict) or set(patch)-{'categories', 'expected_states'}: raise ValueError('unsupported settings')
        for kind, mapping in patch.items():
            if not isinstance(mapping, dict) or len(mapping) > 1000: raise ValueError('invalid settings map')
            allowed = ('media', 'work', 'data', 'tools', 'unassigned') if kind == 'categories' else ('running', 'stopped', 'unknown')
            if any(not isinstance(k, str) or not 0 < len(k) <= 256 or v not in allowed for k, v in mapping.items()): raise ValueError('invalid setting value')
        return self._merge_settings(patch)

    def learn_intents(self, mapping):
        return self._merge_settings({'inferred_states': mapping})

    def _merge_settings(self, patch):
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            settings = json.loads(db.execute('SELECT doc FROM settings WHERE id=1').fetchone()[0])
            for kind, mapping in patch.items(): settings.setdefault(kind, {}).update(mapping)
            db.execute('UPDATE settings SET doc=? WHERE id=1', (json.dumps(settings),))
            return settings

    @staticmethod
    def _layout(db, slot='active'):
        row = db.execute('SELECT doc FROM layouts WHERE slot=?', (slot,)).fetchone()
        return json.loads(row[0]) if row else None

    def get_layout(self):
        with self.connect() as db: return self._layout(db)

    def apply_layout(self, layout, base_revision, reconcile=False):
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            old = self._layout(db)
            if base_revision != (old or {}).get('revision'): raise LayoutConflict('layout changed in another window')
            if reconcile and old and layout.get('seed') != old.get('seed'): raise ValueError('reconciliation cannot change seed')
            if old and not reconcile: db.execute('INSERT OR REPLACE INTO layouts VALUES(?,?)', ('previous', json.dumps(old)))
            result = dict(layout, revision=uuid.uuid4().hex)
            db.execute('INSERT OR REPLACE INTO layouts VALUES(?,?)', ('active', json.dumps(result)))
            return result

    def restore_layout(self, base_revision):
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            current, previous = self._layout(db), self._layout(db, 'previous')
            if base_revision != (current or {}).get('revision'): raise LayoutConflict('layout changed in another window')
            if not previous: raise ValueError('no previous layout')
            restored = dict(previous, revision=uuid.uuid4().hex)
            db.execute('INSERT OR REPLACE INTO layouts VALUES(?,?)', ('previous', json.dumps(current)))
            db.execute('INSERT OR REPLACE INTO layouts VALUES(?,?)', ('active', json.dumps(restored)))
            return restored

    def record_state(self, state):
        now = int(state['collected_at']); ts = now//20*20; minute = ts//60*60
        points = {'host:'+key: value for key, value in state.get('host', {}).items() if key != 'sampled_at'}
        for collection in ('containers', 'volumes'):
            for entity in state.get(collection, []):
                for key in ('cpu_percent', 'memory_bytes', 'rx_bytes_per_second', 'tx_bytes_per_second', 'size_bytes', 'used_bytes', 'free_bytes', 'percent'):
                    if key in entity: points[entity['id']+':'+key] = entity[key]
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            for series, value in points.items():
                if number(value) is None: continue
                if db.execute('INSERT OR IGNORE INTO samples VALUES(?,?,?)', (series, ts, value)).rowcount:
                    db.execute('''INSERT INTO rollups VALUES(?,?,?,1,?,?) ON CONFLICT(series,ts) DO UPDATE SET
                                  total=total+excluded.total,count=count+1,minimum=min(minimum,excluded.minimum),maximum=max(maximum,excluded.maximum)''',
                               (series, minute, value, value, value))
            active = {entry['id']: json.dumps(entry, sort_keys=True) for entry in state.get('incidents', [])}
            previous = dict(db.execute('SELECT id,doc FROM incident_state'))
            for id, doc in active.items():
                if previous.get(id) != doc:
                    event = dict(json.loads(doc), transition='opened' if id not in previous else 'changed')
                    db.execute('INSERT INTO events(ts,target,doc) VALUES(?,?,?)', (ts, event.get('target'), json.dumps(event)))
            for id, doc in previous.items():
                if id not in active:
                    incident = json.loads(doc)
                    target = incident.get('target')
                    entity = next((e for group in ('containers', 'volumes') for e in state.get(group, []) if e['id'] == target), None)
                    known = entity is not None and (entity.get('state') not in ('unknown', 'starting') if 'state' in entity else entity.get('percent') is not None)
                    if not known:
                        active[id] = doc
                        continue
                    event = dict(incident, transition='closed')
                    db.execute('INSERT INTO events(ts,target,doc) VALUES(?,?,?)', (ts, event.get('target'), json.dumps(event)))
            db.execute('DELETE FROM incident_state')
            db.executemany('INSERT INTO incident_state VALUES(?,?)', active.items())
            for table in ('samples', 'rollups', 'events'): db.execute('DELETE FROM '+table+' WHERE ts<?', (now-86400,))

    def history(self, start, end, step=60, series_key=None):
        series = {}
        with self.connect() as db:
            rows = db.execute('''SELECT series,CAST(ts / ? AS INTEGER)*?,SUM(total)/SUM(count),MIN(minimum),MAX(maximum),SUM(count)
                                 FROM rollups WHERE ts>=? AND ts<? AND (? IS NULL OR series=?) GROUP BY series,CAST(ts / ? AS INTEGER) ORDER BY ts''', (step, step, start, end, series_key, series_key, step))
            for key, ts, mean, low, high, count in rows:
                series.setdefault(key, []).append({'t': ts, 'mean': mean, 'min': low, 'max': high, 'count': count})
            events = [dict(json.loads(doc), t=ts) for ts, doc in db.execute('SELECT ts,doc FROM events WHERE ts>=? AND ts<? ORDER BY ts LIMIT 1000', (start, end))]
        return {'start': start, 'end': end, 'step': step, 'series': series, 'events': events}
