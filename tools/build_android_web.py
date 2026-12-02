"""Copia i file del gioco in android-app/www (la cartella che finisce dentro l'app Android).

Uso (dalla cartella android-app):  npm run sync
Il service worker e le funzioni del server non servono nell'app: restano fuori.
"""
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'android-app' / 'www'
FILES = ['index.html', 'style.css', 'manifest.webmanifest']
DIRS = ['js', 'vendor', 'assets']

if OUT.exists():
    shutil.rmtree(OUT)
OUT.mkdir(parents=True)
for f in FILES:
    shutil.copy2(ROOT / f, OUT / f)
for d in DIRS:
    shutil.copytree(ROOT / d, OUT / d)
print('www aggiornata:', sum(1 for p in OUT.rglob('*') if p.is_file()), 'file')
