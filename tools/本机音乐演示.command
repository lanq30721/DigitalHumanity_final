#!/usr/bin/env python3
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import secrets
import subprocess
import webbrowser

songs = dict(zip(('3451003254','2613681664','2613680867','3368793123'), (
    'DOUDOU,燕云十六声 - 宝船.ncm', 'DOUDOU - 马（Live in 昆明 20231210）.ncm',
    'DOUDOU - 超度我（Live in 昆明 20231210）.ncm', 'DOUDOU - 荒唐谣.ncm')))
token = secrets.token_urlsafe()
class Preview(SimpleHTTPRequestHandler):
    def do_POST(self):
        if self.headers.get('Origin') != origin or self.headers.get('X-Preview-Token') != token:
            self.send_error(403)
            return
        song = songs.get(self.path.removeprefix('/native/')) if self.path.startswith('/native/') else None
        if not song:
            self.send_error(404)
            return
        result = subprocess.run(['open', '-a', 'NeteaseMusic', str(Path.home() / 'Music/网易云音乐' / song)])
        self.send_response(204 if result.returncode == 0 else 503)
        self.end_headers()

site = Path(__file__).resolve().parents[1] / 'site'
with ThreadingHTTPServer(('127.0.0.1', 0), partial(Preview, directory=str(site))) as server:
    origin = f'http://127.0.0.1:{server.server_port}'
    webbrowser.open(f'{origin}/?pre=1&native={token}')
    server.serve_forever()
