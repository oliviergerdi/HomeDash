import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from homelab.town.runtime import TownRuntime
from homelab.town.store import TownStore
from tests.test_town_model import fixture


class RuntimeTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(); self.store=TownStore(str(Path(self.temp.name)/'town.sqlite3'))
        self.now=1000; self.runtime=TownRuntime(self.store, lambda:self.now)
    def tearDown(self): self.temp.cleanup()

    def test_boot_is_unknown_without_polling(self):
        self.assertEqual(self.runtime.snapshot()['containers'], [])
        self.assertTrue(all(s['status']=='unknown' for s in self.runtime.snapshot()['sources']))

    def test_sampling_is_at_most_every_twenty_seconds(self):
        with patch.object(self.store, 'record_state', wraps=self.store.record_state) as record:
            self.runtime.update(fixture()); self.now=1005; self.runtime.update(fixture())
            self.runtime.snapshot(); self.runtime.snapshot()
            self.assertEqual(record.call_count, 1)
            self.now=1020; self.runtime.update(fixture(now=1020)); self.assertEqual(record.call_count, 2)

    def test_failure_keeps_building_unknown_not_on_fire(self):
        self.runtime.update(fixture()); self.now=1020
        self.runtime.update({})
        self.assertEqual(self.runtime.snapshot()['containers'][0]['state'], 'unknown')
        self.assertFalse(self.runtime.snapshot()['incidents'])

    def test_intent_survives_start_then_unexpected_exit(self):
        self.runtime.update(fixture('exited'))
        self.now=1020; self.runtime.update(fixture('running', now=1020))
        self.now=1040; self.runtime.update(fixture('exited', now=1040))
        self.assertEqual(self.runtime.snapshot()['containers'][0]['state'], 'down')

    def test_stale_snapshot_and_recovery(self):
        self.runtime.update(fixture()); self.now=1100
        self.assertEqual(self.runtime.snapshot()['containers'][0]['state'], 'unknown')
        self.runtime.update(fixture(now=1100))
        self.assertEqual(self.runtime.snapshot()['containers'][0]['state'], 'running')

    def test_recreation_keeps_identity(self):
        self.runtime.update(fixture()); first=self.runtime.snapshot()['containers'][0]['id']
        roles=fixture(now=1020); roles['unraid_host'][0]['docker']['containers'][0]['id']='new'
        self.now=1020; self.runtime.update(roles)
        self.assertEqual(self.runtime.snapshot()['containers'][0]['id'], first)

    def test_storage_failure_does_not_stop_current_state(self):
        with patch.object(self.store,'record_state',side_effect=OSError('disk full')):
            self.runtime.update(fixture())
        state=self.runtime.snapshot()
        self.assertEqual(state['containers'][0]['state'],'running')
        self.assertTrue(any(s['id']=='history' and s['status']=='unknown' for s in state['sources']))
