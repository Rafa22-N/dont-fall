"""
Server di sviluppo per Don't Fall.

Come `python -m http.server`, ma dice al browser di ricontrollare SEMPRE
i file (Cache-Control: no-cache). Senza questo, dopo una modifica il
browser può continuare a usare una copia vecchia dei moduli JavaScript.

Uso (dalla cartella del progetto):
    python tools/serve.py          -> http://localhost:8000
    python tools/serve.py 8080     -> porta diversa

È raggiungibile anche dagli altri dispositivi sulla stessa rete Wi-Fi
(es. l'iPhone) all'indirizzo http://IP-DEL-PC:8000
"""
import http.server
import os
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


NoCacheHandler.extensions_map.update({
    ".js": "text/javascript",
    ".webmanifest": "application/manifest+json",
    ".webp": "image/webp",
})

if __name__ == "__main__":
    with http.server.ThreadingHTTPServer(("", PORT), NoCacheHandler) as server:
        print(f"Don't Fall: http://localhost:{PORT}  (Ctrl+C per fermare)")
        server.serve_forever()
