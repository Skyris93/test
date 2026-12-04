#!/bin/sh
# Baut dist/Dienstplan.html: die ganze App in einer Datei (zum Herunterladen / offline nutzen)
cd "$(dirname "$0")" && mkdir -p dist && python3 - <<'PY'
html = open('index.html').read()
import re
css, js = open('style.css').read(), open('app.js').read()
out = re.sub(r'<link rel="stylesheet" href="style\.css(\?[^"]*)?">', lambda m: '<style>\n' + css + '\n</style>', html)
out = re.sub(r'<script src="app\.js(\?[^"]*)?"></script>', lambda m: '<script>\n' + js + '\n</script>', out)
# Einzeldatei: PWA-Verweise (Manifest, Icons) weglassen, die gibt es dort nicht
out = re.sub(r'\n  <link rel="(manifest|icon|apple-touch-icon)"[^>]*>', '', out)
open('dist/Dienstplan.html', 'w').write(out)
PY
echo "dist/Dienstplan.html erstellt"
