import concurrent.futures
import tempfile
import unittest
from pathlib import Path
from homelab.town.store import TownStore, LayoutConflict


class StoreTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.path = str(Path(self.temp.name)/'town.sqlite3'); self.store = TownStore(self.path)
    def tearDown(self): self.temp.cleanup()

    def test_layout_apply_restore_and_reopen(self):
        self.assertIsNone(self.store.get_layout())
        first = self.store.apply_layout({'seed': 'a'}, None)
        second = self.store.apply_layout({'seed': 'b'}, first['revision'])
        self.assertEqual(TownStore(self.path).get_layout()['seed'], 'b')
        restored = self.store.restore_layout(second['revision'])
        self.assertEqual(restored['seed'], 'a')
        self.assertNotEqual(restored['revision'], first['revision'])

    def test_stale_writer_cannot_overwrite(self):
        first = self.store.apply_layout({'seed': 'a'}, None)
        self.store.apply_layout({'seed': 'b'}, first['revision'])
        with self.assertRaises(LayoutConflict): self.store.apply_layout({'seed': 'c'}, first['revision'])
        self.assertEqual(self.store.get_layout()['seed'], 'b')

    def test_settings_merge_survives_layout_changes(self):
        self.store.update_settings({'categories': {'a': 'media'}})
        self.store.update_settings({'expected_states': {'a': 'stopped'}})
        self.store.apply_layout({'seed': 'a'}, None)
        self.assertEqual(self.store.get_settings()['categories'], {'a': 'media'})
        self.assertEqual(self.store.get_settings()['expected_states'], {'a': 'stopped'})
        with self.assertRaises(ValueError): self.store.update_settings({'ssh_key': 'not allowed'})

    def sample(self, ts, cpu):
        return {'collected_at': ts, 'host': {'cpu_percent': cpu}, 'containers': [], 'volumes': [], 'incidents': []}

    def test_spike_rollup_and_missing_interval(self):
        for ts, cpu in [(120, 5), (140, 95), (160, None), (240, 12)]: self.store.record_state(self.sample(ts, cpu))
        series = self.store.history(120, 300)['series']['host:cpu_percent']
        self.assertEqual(len(series), 2)
        self.assertEqual(series[0], {'t': 120, 'mean': 50, 'min': 5, 'max': 95, 'count': 2})
        self.assertEqual(series[1]['t'], 240)
        self.assertEqual(TownStore(self.path).history(120, 300), self.store.history(120, 300))

    def test_retention_does_not_delete_settings_or_fabricate(self):
        self.store.apply_layout({'seed': 'keep'}, None)
        self.store.record_state(self.sample(100, 1)); self.store.record_state(self.sample(90000, 3))
        self.assertFalse(self.store.history(0, 120)['series'])
        self.assertEqual(self.store.get_layout()['seed'], 'keep')

    def test_duplicate_sample_and_incident_transition(self):
        state = self.sample(120, 8); state['incidents'] = [{'id': 'down:x', 'target': 'x', 'kind': 'container_down'}]
        self.store.record_state(state); self.store.record_state(state)
        history = self.store.history(120, 180)
        self.assertEqual(history['series']['host:cpu_percent'][0]['count'], 1)
        self.assertEqual(len(history['events']), 1)

    def test_concurrent_readers_and_writers(self):
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            futures = [pool.submit(self.store.record_state, self.sample(120+i*20, i)) for i in range(12)]
            futures += [pool.submit(self.store.get_settings) for _ in range(8)]
            for future in futures: future.result()
        self.assertTrue(self.store.history(120, 400)['series'])
