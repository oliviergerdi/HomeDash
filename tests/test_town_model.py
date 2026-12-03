import copy
import unittest
from homelab.town.model import normalise_state


def fixture(status='running', now=1000):
    return {'unraid_host': [{'source': 'unraid', 'up': 1, 'schema_version': 1, 'sampled_at': now,
        'docker': {'status': 'ok', 'containers': [{'id': 'runtime-1', 'name': 'radarr', 'image': 'radarr:latest',
          'state': {'status': status, 'health': None, 'exit_code': 1},
          'labels': {'project': 'media', 'service': 'radarr', 'replica': '1'}}], 'events': []},
        'tailscale': {'status': 'ok', 'state': {'BackendState': 'Running', 'Self': {'ID': 'self', 'HostName': 'unraid', 'Online': True},
            'Peer': {'key': {'ID': 'peer-id', 'HostName': 'phone', 'Online': False, 'LastSeen': '2026-12-01T12:00:00Z', 'Relay': 'jnb', 'TailscaleIPs': ['100.64.1.2']}}}}, 'errors': []}],
        'town_metrics': [{'source': 'glances', 'up': 1, 'sampled_at': now, 'host': {'cpu_percent': 0, 'memory_bytes': None},
           'containers': [{'name': 'radarr', 'cpu_percent': None, 'memory_bytes': 0}], 'volumes': []}]}


class TownModelTests(unittest.TestCase):
    def test_recreation_retains_logical_identity(self):
        roles = fixture(); first = normalise_state(roles, {}, 1000)
        roles['unraid_host'][0]['docker']['containers'][0]['id'] = 'runtime-2'
        second = normalise_state(roles, {}, 1000)
        self.assertEqual(first['containers'][0]['id'], second['containers'][0]['id'])
        self.assertNotEqual(first['containers'][0]['runtime_id'], second['containers'][0]['runtime_id'])

    def test_null_metrics_are_distinct_from_zero(self):
        state = normalise_state(fixture(), {}, 1000)
        self.assertIsNone(state['containers'][0]['cpu_percent'])
        self.assertEqual(state['containers'][0]['memory_bytes'], 0)
        self.assertEqual(state['host']['cpu_percent'], 0)
        self.assertIsNone(state['host']['memory_bytes'])

    def test_initially_exited_is_intentionally_stopped(self):
        state = normalise_state(fixture('exited'), {}, 1000)
        self.assertEqual(state['containers'][0]['state'], 'stopped')
        self.assertFalse(state['incidents'])

    def test_expected_running_exit_is_down(self):
        roles = fixture('exited'); cid = normalise_state(roles, {}, 1000)['containers'][0]['id']
        state = normalise_state(roles, {'expected_states': {cid: 'running'}}, 1000)
        self.assertEqual(state['containers'][0]['state'], 'down')
        self.assertEqual(state['incidents'][0]['kind'], 'container_down')

    def test_stop_event_prevents_a_fire(self):
        roles = fixture('exited'); cid = normalise_state(roles, {}, 1000)['containers'][0]['id']
        roles['unraid_host'][0]['docker']['events'] = [{'id': 'runtime-1', 'action': 'stop', 'time': 990}]
        state = normalise_state(roles, {'expected_states': {cid: 'running'}}, 1000)
        self.assertEqual(state['containers'][0]['state'], 'stopped')

    def test_health_failure_is_not_down(self):
        roles = fixture(); roles['unraid_host'][0]['docker']['containers'][0]['state']['health'] = 'unhealthy'
        self.assertEqual(normalise_state(roles, {}, 1000)['containers'][0]['state'], 'unhealthy')

    def test_stale_export_never_confirms_exit(self):
        state = normalise_state(fixture('exited'), {}, 1100)
        self.assertEqual(state['containers'][0]['state'], 'unknown')
        self.assertFalse(state['incidents'])

    def test_docker_failure_does_not_hide_tailnet(self):
        roles = fixture(); roles['unraid_host'][0]['docker']['status'] = 'error'
        state = normalise_state(roles, {}, 1000)
        self.assertEqual(state['containers'][0]['state'], 'unknown')
        peer = next(n for n in state['nodes'] if n['kind'] == 'peer')
        self.assertEqual(peer['id'], 'peer:peer-id')
        self.assertEqual(peer['status'], 'offline')
        self.assertIsNotNone(peer['last_seen_at'])
        self.assertEqual(peer['connection'], 'unknown')  # inactive peers do not have a proven path

    def test_input_order_and_mutation(self):
        roles = fixture(); original = copy.deepcopy(roles)
        state = normalise_state(roles, {}, 1000)
        self.assertEqual(original, roles)
        self.assertTrue(any(n['kind'] == 'internet' and n['status'] == 'unknown' for n in state['nodes']))
        self.assertEqual(state['schema_version'], 1)


if __name__ == '__main__': unittest.main()
