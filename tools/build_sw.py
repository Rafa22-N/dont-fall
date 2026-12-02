"""
Aggiorna sw.js con l'elenco dei file del gioco e un numero di versione.

Da lanciare dalla cartella del progetto PRIMA di pubblicare:
    python tools/build_sw.py

La versione è un "impronta" (hash) del contenuto di tutti i file:
se cambi anche una sola riga, cambia la versione e il service worker
scarica la nuova copia del gioco; se non cambi nulla, resta uguale.
"""
import hashlib
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Cartelle e file che fanno parte del gioco pubblicato
INCLUDE_FILES = ["index.html", "style.css", "manifest.webmanifest"]
INCLUDE_DIRS = ["js", "vendor", "assets"]
EXTENSIONS = {".js", ".css", ".html", ".webp", ".png", ".jpg", ".woff2", ".webmanifest"}
SKIP = {"assets/share-preview.jpg"}  # serve solo ai social, non al gioco offline


def collect():
    files = list(INCLUDE_FILES)
    for d in INCLUDE_DIRS:
        for base, _, names in os.walk(os.path.join(ROOT, d)):
            for name in names:
                rel = os.path.relpath(os.path.join(base, name), ROOT).replace("\\", "/")
                if os.path.splitext(name)[1] in EXTENSIONS and rel not in SKIP:
                    files.append(rel)
    return sorted(set(files))


def main():
    files = collect()
    digest = hashlib.sha256()
    for rel in files:
        with open(os.path.join(ROOT, rel), "rb") as f:
            digest.update(rel.encode())
            digest.update(f.read())
    version = digest.hexdigest()[:10]

    listing = ",\n  ".join(f"'./{f}'" for f in files)
    block = (
        "// >>> GENERATO DA tools/build_sw.py — NON MODIFICARE A MANO\n"
        f"const VERSION = '{version}';\n"
        f"const FILES = [\n  './',\n  {listing},\n];\n"
        "// <<< FINE PARTE GENERATA"
    )
    path = os.path.join(ROOT, "sw.js")
    with open(path, encoding="utf-8") as f:
        text = f.read()
    text = re.sub(r"// >>> GENERATO DA tools/build_sw\.py[\s\S]*?// <<< FINE PARTE GENERATA", block, text)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    total = sum(os.path.getsize(os.path.join(ROOT, f)) for f in files)
    print(f"sw.js aggiornato: versione {version}, {len(files)} file, {total / 1024:.0f} KB")


if __name__ == "__main__":
    main()
