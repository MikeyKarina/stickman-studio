#!/usr/bin/env python3
"""Static file server for Stick Studio (correct MIME types for .mjs/.wasm/.task)."""
import http.server
import mimetypes
import os
import socketserver

os.chdir(os.path.dirname(os.path.abspath(__file__)))

mimetypes.add_type('application/javascript', '.mjs')
mimetypes.add_type('application/javascript', '.js')
mimetypes.add_type('application/wasm', '.wasm')
mimetypes.add_type('application/octet-stream', '.task')

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.mjs': 'application/javascript',
        '.wasm': 'application/wasm',
        '.task': 'application/octet-stream',
    }
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        # allow cross-origin module loading (e.g. file:// previews)
        self.send_header('Access-Control-Allow-Origin', '*')
        super().end_headers()

class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True

if __name__ == '__main__':
    with Server(('0.0.0.0', 3000), Handler) as httpd:
        print('Serving Stick Studio on http://0.0.0.0:3000')
        httpd.serve_forever()
