"""Regressions from final production review."""
import tempfile
import unittest
from pathlib import Path
from homelab.town.model import normalise_state
from homelab.town.store import TownStore
from homelab.town.runtime import TownRuntime
from tests.test_town_model import fixture

class ReviewTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(); self.store=TownStore(str(Path(self.temp.name)/'town.db'))
    def tearDown(self): self.temp.cleanup()
    def test_explicit_intent_is_not_overwritten_by_running(self):
        cid=normalise_state(fixture(),{},1000)['containers'][0]['id']
        self.store.update_settings({'expected_states':{cid:'unknown'}})
        runtime=TownRuntime(self.store,lambda:1000); runtime.update(fixture())
        self.assertEqual(self.store.get_settings()['expected_states'][cid],'unknown')
        runtime.update(fixture('exited'))
        self.assertEqual(runtime.snapshot()['containers'][0]['state'],'unknown')
    def test_earlier_stop_cannot_mask_later_crash(self):
        roles=fixture('exited'); cid=normalise_state(roles,{},1000)['containers'][0]['id']
        roles['unraid_host'][0]['docker']['events']=[{'id':'runtime-1','action':'stop','time':980}]
        roles['unraid_host'][0]['docker']['containers'][0]['state']['finished_at']=995
        self.assertEqual(normalise_state(roles,{'expected_states':{cid:'running'}},1000)['containers'][0]['state'],'down')
    def test_unknown_does_not_close_incident(self):
        state=normalise_state(fixture('exited'),{},1000); cid=state['containers'][0]['id']
        state=normalise_state(fixture('exited'),{'expected_states':{cid:'running'}},1000)
        self.store.record_state(state)
        self.store.record_state(normalise_state({}, {},1020))
        self.assertEqual([e['transition'] for e in self.store.history(960,1080)['events']],['opened'])
        self.store.record_state(normalise_state(fixture(now=1040),{},1040))
        self.assertEqual([e['transition'] for e in self.store.history(960,1080)['events']],['opened','closed'])
    def test_reconciliation_keeps_previous_seed(self):
        a=self.store.apply_layout({'seed':'a'},None)
        b=self.store.apply_layout({'seed':'b'},a['revision'])
        b2=self.store.apply_layout({'seed':'b','extra':'new service'},b['revision'],reconcile=True)
        self.assertEqual(self.store.restore_layout(b2['revision'])['seed'],'a')
    def test_history_filters_exact_series(self):
        self.store.record_state({'collected_at':1000,'host':{'cpu_percent':3,'memory_bytes':400},'incidents':[]})
        self.assertEqual(list(self.store.history(960,1080,series_key='host:cpu_percent')['series']),['host:cpu_percent'])
    def test_missing_peer_online_and_stopped_backend_are_unknown(self):
        roles=fixture(); del roles['unraid_host'][0]['tailscale']['state']['Peer']['key']['Online']
        self.assertEqual(next(n for n in normalise_state(roles,{},1000)['nodes'] if n['kind']=='peer')['status'],'unknown')
        roles['unraid_host'][0]['tailscale']['state']['BackendState']='Stopped'
        roles['unraid_host'][0]['tailscale']['state']['Peer']['key']['Online']=True
        self.assertEqual(next(n for n in normalise_state(roles,{},1000)['nodes'] if n['kind']=='peer')['status'],'unknown')
    def test_stale_volumes_and_peer_identity(self):
        now=[1000]; runtime=TownRuntime(self.store,lambda:now[0]); roles=fixture()
        roles['town_metrics'][0]['volumes']=[{'mount':'/data','percent':96,'size_bytes':100,'used_bytes':96,'free_bytes':4}]
        runtime.update(roles); now[0]=1100
        state=runtime.snapshot(); self.assertIsNone(state['volumes'][0]['percent'])
        runtime.update({}); state=runtime.snapshot()
        self.assertTrue(any(n['kind']=='peer' and n['status']=='unknown' for n in state['nodes']))
