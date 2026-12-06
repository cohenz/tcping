#!/usr/bin/env python3
"""Refresh src/static/data/oui.txt, the MAC vendor list used by the MAC address lookup.

Source: the public IEEE registries (MA-L, MA-M, MA-S) as packaged by
https://github.com/silverwind/oui-data (BSD-2-Clause). Run now and then:
  python3 tools/update_oui.py
Output: one line per prefix, "PREFIX<TAB>Organisation<TAB>Country", sorted.
"""
import json, os, sys, urllib.request

URL = 'https://raw.githubusercontent.com/silverwind/oui-data/master/index.json'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'static', 'data', 'oui.txt')

src = sys.argv[1] if len(sys.argv) > 1 else None
data = json.load(open(src)) if src else json.load(urllib.request.urlopen(URL, timeout=60))
lines = []
for k, v in data.items():
    parts = [x.strip() for x in v.split('\n') if x.strip()]
    org = ' '.join(parts[0].split()).replace('\t', ' ') if parts else ''
    country = parts[-1] if len(parts) > 1 else ''
    lines.append(f'{k.upper()}\t{org}\t{country}')
lines.sort()
os.makedirs(os.path.dirname(OUT), exist_ok=True)
open(OUT, 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
print(f'{len(lines)} prefixes, {os.path.getsize(OUT):,} bytes -> {os.path.relpath(OUT)}')
