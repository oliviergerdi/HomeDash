import copy
import http.client
import json
import tempfile
import threading
import unittest
from pathlib import Path
from http.server import ThreadingHTTPServer
from unittest.mock import patch
from homelab import server
from homelab.town.store import TownStore
from homelab.town.runtime import TownRuntime
from homelab.town.model import validate_layout


def layout(seed='test'):
    return {'schema_version': 1, 'generator_version': 'island-v1', 'seed': seed,
            'terrain': {'islands': [{'id': 'main', 'x': 0, 'z': 0, 'radiusX': 25, 'radiusZ': 25, 'phase': .2, 'hillHeight': 6}]},
            'roads': [{'id': 'loop', 'points': [[-4,0],[0,4],[4,0],[0,-4],[-4,0]], 'closed': True}],
            'districts': [], 'lots': [{'id': 'lot-a', 'category': 'tools', 'x': 0, 'z': 0, 'width': 2, 'rotation': 0, 'islandId': 'main'}],
            'placements': {'container:x': 'lot-a'}}


class HttpTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(); self.root=Path(self.temp.name)
        (self.root/'index.html').write_text('<h1>Town</h1>'); (self.root/'escape').symlink_to('/etc/hostname')
        self.store=TownStore(str(self.root/'data/town.sqlite3')); self.runtime=TownRuntime(self.store)
        self.patches=[patch.object(server,'TOWN',self.runtime),patch.object(server,'TOWN_STORE',self.store),patch.object(server,'TOWN_STATIC_DIR',str(self.root))]
        for p in self.patches:p.start()
        self.http=ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        self.thread=threading.Thread(target=self.http.serve_forever,daemon=True);self.thread.start()
    def tearDown(self):
        self.http.shutdown();self.http.server_close();self.thread.join()
        for p in reversed(self.patches):p.stop()
        self.temp.cleanup()
    def request(self,path,doc=None,method=None):
        conn=http.client.HTTPConnection('127.0.0.1',self.http.server_port)
        body=json.dumps(doc) if doc is not None else None
        conn.request(method or ('POST' if doc is not None else 'GET'),path,body,{'Content-Type':'application/json'})
        response=conn.getresponse();data=response.read();status=response.status;conn.close();return status,data

    def test_cached_state_and_legacy_routes(self):
        self.assertEqual(self.request('/api/town/state')[0],200)
        self.assertEqual(json.loads(self.request('/api/town/state')[1])['schema_version'],1)
        for path in ['/viz/','/api/state','/api/topology','/api/history']:
            self.assertEqual(self.request(path)[0],200,path)
        self.assertEqual(self.request('/')[0],302)

    def test_seed_apply_conflict_and_restore(self):
        self.assertEqual(json.loads(self.request('/api/town/layout')[1]),{'layout':None})
        first=json.loads(self.request('/api/town/layout',{'base_revision':None,'layout':layout()})[1])['layout']
        second=json.loads(self.request('/api/town/layout',{'base_revision':first['revision'],'layout':layout('second')})[1])['layout']
        self.assertEqual(self.request('/api/town/layout',{'base_revision':first['revision'],'layout':layout('stale')})[0],409)
        restored=json.loads(self.request('/api/town/layout/restore',{'base_revision':second['revision']})[1])['layout']
        self.assertEqual(restored['seed'],'test')

    def test_invalid_json_settings_and_unknown_operations(self):
        self.assertEqual(self.request('/api/town/settings',{'private_key':'no'})[0],400)
        self.assertEqual(self.request('/api/town/restart',{'id':'x'})[0],404)
        self.assertEqual(self.request('/api/town/history?start=100&end=1')[0],400)
        self.assertEqual(self.request('/api/town/history?start=0&end=1000000')[0],400)
        self.assertEqual(self.request('/api/town/history?start=0&end=100&step=1')[0],400)

    def test_static_containment_and_redirect(self):
        self.assertEqual(self.request('/town')[0],302)
        self.assertIn(b'Town',self.request('/town/')[1])
        for path in ['/town/%2e%2e/LICENSE','/town/escape','/town/%00']:
            self.assertEqual(self.request(path)[0],404,path)


class LayoutValidationTests(unittest.TestCase):
    def test_valid_layout_and_nonfinite_geometry(self):
        self.assertEqual(validate_layout(layout())['seed'],'test')
        bad=layout();bad['lots'][0]['x']=float('nan')
        with self.assertRaises(ValueError):validate_layout(bad)

    def test_overlapping_lots_and_duplicate_occupancy(self):
        bad=layout();bad['lots'].append(dict(bad['lots'][0],id='b'));bad['placements']['y']='b'
        with self.assertRaises(ValueError):validate_layout(bad)
        bad=layout();bad['placements']['y']='lot-a'
        with self.assertRaises(ValueError):validate_layout(bad)

    def test_disconnected_roads_and_unknown_lot(self):
        bad=layout();bad['roads'].append({'id':'far','points':[[100,100],[110,110]],'closed':False})
        with self.assertRaises(ValueError):validate_layout(bad)
        bad=layout();bad['placements']['y']='absent'
        with self.assertRaises(ValueError):validate_layout(bad)
