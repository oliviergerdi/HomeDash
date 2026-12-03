"""Bounded town API. Container operations deliberately do not exist here."""
import json
import time
import urllib.parse
from .model import validate_layout
from .store import LayoutConflict


def handle_town_request(handler, runtime, store):
    path = urllib.parse.urlsplit(handler.path).path
    if not path.startswith('/api/town/'): return False
    def send(code, doc):
        handler._send(code, json.dumps(doc, allow_nan=False, separators=(',', ':')).encode(), 'application/json'); return True
    if runtime is None: return send(503, {'error': 'Town is initialising'})
    if handler.command == 'GET' and path == '/api/town/state': return send(200, runtime.snapshot())
    if path not in ('/api/town/layout', '/api/town/layout/restore', '/api/town/settings', '/api/town/history'):
        return send(404, {'error': 'not found'})
    if store is None: return send(503, {'error': 'Town storage is unavailable'})
    try:
        if handler.command == 'GET':
            if path == '/api/town/layout': return send(200, {'layout': store.get_layout()})
            if path == '/api/town/settings': return send(200, store.get_settings())
            if path == '/api/town/history':
                query = urllib.parse.parse_qs(urllib.parse.urlsplit(handler.path).query)
                end = int(query.get('end', [int(time.time())])[0]); start = int(query.get('start', [end-86400])[0]); step = int(query.get('step', [60])[0])
                if not 0 <= start < end or end-start > 86400 or step not in (60, 300, 900): raise ValueError('invalid history range or step')
                series_key = query.get('series', [None])[0]
                if series_key is not None and len(series_key) > 320: raise ValueError('invalid series')
                return send(200, store.history(start, end, step, series_key=series_key))
        if handler.command == 'POST' and path != '/api/town/history':
            size = int(handler.headers.get('Content-Length', '0'))
            if size > 1048576: return send(413, {'error': 'request too large'})
            if size <= 0: raise ValueError('empty request')
            body = json.loads(handler.rfile.read(size))
            if not isinstance(body, dict): raise ValueError('expected an object')
            if path == '/api/town/settings': return send(200, store.update_settings(body))
            if path == '/api/town/layout':
                return send(200, {'layout': store.apply_layout(validate_layout(body.get('layout')), body.get('base_revision'), reconcile=body.get('reconcile') is True)})
            if path == '/api/town/layout/restore': return send(200, {'layout': store.restore_layout(body.get('base_revision'))})
        return send(404, {'error': 'not found'})
    except LayoutConflict as exc: return send(409, {'error': str(exc)})
    except (ValueError, TypeError, KeyError, AttributeError, UnicodeError) as exc: return send(400, {'error': str(exc)[:200]})
    except Exception: return send(503, {'error': 'Town storage is temporarily unavailable'})
