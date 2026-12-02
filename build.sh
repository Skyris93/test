#!/bin/sh
# Baut dist/Dienstplan.html: die ganze App in einer Datei (zum Herunterladen / offline nutzen)
cd "$(dirname "$0")" && mkdir -p dist && python3 - <<'PY'
html = open('index.html').read()
out = (html.replace('<link rel="stylesheet" href="style.css">', '<style>\n' + open('style.css').read() + '\n</style>')
           .replace('<script src="app.js"></script>', '<script>\n' + open('app.js').read() + '\n</script>'))
import re
# Einzeldatei: PWA-Verweise (Manifest, Icons) weglassen, die gibt es dort nicht
out = re.sub(r'\n  <link rel="(manifest|icon|apple-touch-icon)"[^>]*>', '', out)
open('dist/Dienstplan.html', 'w').write(out)
PY
echo "dist/Dienstplan.html erstellt"
