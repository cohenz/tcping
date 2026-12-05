#!/usr/bin/env python3
"""Build tcping into dist/: one self-contained index.html plus the static files.

Usage: python3 build.py
Upload everything in dist/ (including the hidden .htaccess) to your web root.
"""
import glob, os, shutil

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, 'src')
DIST = os.path.join(ROOT, 'dist')

shell = open(os.path.join(SRC, 'shell.html'), encoding='utf-8').read()
js = '\n'.join(open(f, encoding='utf-8').read() for f in sorted(glob.glob(os.path.join(SRC, 'js', '*.js'))))
js = js.replace('{{MASK}}', open(os.path.join(SRC, 'mask.hex')).read().strip())
out = shell.replace('<!--TOOLS-->', '').replace('<!--SCRIPTS-->', '<script>\n"use strict";\n{\n' + js + '\n}\n</script>')

shutil.rmtree(DIST, ignore_errors=True)
os.makedirs(DIST)
open(os.path.join(DIST, 'index.html'), 'w', encoding='utf-8').write(out)
for f in glob.glob(os.path.join(SRC, 'pages', '*.html')) + glob.glob(os.path.join(SRC, 'static', '*')) + glob.glob(os.path.join(SRC, 'static', '.*')):
    shutil.copy(f, DIST)
print(f'dist/index.html: {len(out):,} bytes; files: {", ".join(sorted(os.listdir(DIST)))}')
