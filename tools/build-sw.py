#!/usr/bin/env python3
"""Write the precache list and a content-hash version into sw.js.

Run from anywhere after changing any app file:  python3 tools/build-sw.py
"""
import hashlib
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
INCLUDE = ['index.html', 'manifest.webmanifest', 'css', 'js', 'icons']

files = []
for item in INCLUDE:
    p = ROOT / item
    if p.is_dir():
        files += sorted(x for x in p.rglob('*') if x.is_file() and not x.name.startswith('.'))
    elif p.is_file():
        files.append(p)

digest = hashlib.sha256()
for f in files:
    digest.update(f.relative_to(ROOT).as_posix().encode())
    digest.update(f.read_bytes())

app_version = re.search(r"APP_VERSION\s*=\s*'([^']+)'", (ROOT / 'js/version.js').read_text()).group(1)
version = f"{app_version}-{digest.hexdigest()[:10]}"
assets = ['./'] + ['./' + f.relative_to(ROOT).as_posix() for f in files]

sw = ROOT / 'sw.js'
src = sw.read_text()
src = re.sub(r"const VERSION = '[^']*';", f"const VERSION = '{version}';", src, count=1)
listing = 'const ASSETS = [\n' + ''.join(f"  '{a}',\n" for a in assets) + '];'
src = re.sub(r"const ASSETS = \[[\s\S]*?\];", listing, src, count=1)
sw.write_text(src)
total = sum(f.stat().st_size for f in files)
print(f"sw.js: version {version}, {len(assets)} assets, {total / 1024:.0f} KiB")
