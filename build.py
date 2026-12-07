#!/usr/bin/env python3
"""Build tcping into dist/.

One real page per tool (dist/<slug>/index.html, see src/catalog.py) so search engines can
index every tool, plus shared assets that browsers cache between pages:
  dist/assets/app.<hash>.js   all of src/js/*.js
  dist/assets/app.<hash>.css  src/app.css
and the static files (legal pages, .htaccess, robots.txt, og image, data files).

Usage: python3 build.py
Upload everything in dist/ (including the hidden .htaccess) to your web root.
"""
import datetime, glob, hashlib, html, json, os, shutil, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, 'src')
DIST = os.path.join(ROOT, 'dist')
sys.path.insert(0, SRC)
from catalog import SITE, CATS, PAGES  # noqa: E402  (src/catalog.py)

E = lambda s: html.escape(str(s), quote=True)
read = lambda *p: open(os.path.join(SRC, *p), encoding='utf-8').read()

# ---------- checks: every page is unique and points at a real tool
slugs = [p['slug'] for p in PAGES]
assert len(slugs) == len(set(slugs)), 'duplicate slug'
for p in PAGES:
    for r in p.get('related', []):
        assert r in slugs, f'{p["slug"]}: unknown related page {r}'
    assert len(p['title']) <= 90, f'{p["slug"]}: title too long'

# ---------- assets
js = '\n'.join(open(f, encoding='utf-8').read() for f in sorted(glob.glob(os.path.join(SRC, 'js', '*.js'))))
js = js.replace('{{MASK}}', read('mask.hex').strip())
client_pages = [{k: p.get(k) for k in ('slug', 'tool', 'q', 'cat', 'name', 'blurb', 'title', 'h1', 'lead', 'body', 'faq', 'related', 'top')} for p in PAGES]
js = js.replace('{{PAGES}}', json.dumps(client_pages, separators=(',', ':'))).replace('{{CATS}}', json.dumps(CATS, separators=(',', ':')))
js = '"use strict";\n{\n' + js + '\n}\n'
css = read('app.css')
h = lambda s: hashlib.sha1(s.encode()).hexdigest()[:10]
JS_NAME, CSS_NAME = f'app.{h(js)}.js', f'app.{h(css)}.css'

shell = read('shell.html').replace('{{CSS}}', CSS_NAME).replace('<!--SCRIPTS-->', f'<script src="{{{{ROOT}}}}assets/{JS_NAME}"></script>')


def url(p):
    return SITE + '/' + (p['slug'] + '/' if p['slug'] else '')


def href(p):
    return '/' + (p['slug'] + '/' if p['slug'] else '')


def head(p):
    t, d, u = p['title'], p['desc'], url(p)
    og_t = t.replace(' | tcping', '')
    ld = [{
        '@context': 'https://schema.org', '@type': 'WebApplication', 'name': p['name'] if p['slug'] else 'tcping',
        'url': u, 'description': d, 'applicationCategory': 'DeveloperApplication', 'operatingSystem': 'Any (web browser)',
        'isAccessibleForFree': True, 'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'USD'},
        'license': 'https://opensource.org/licenses/MIT', 'codeRepository': 'https://github.com/cohenz/tcping'}]
    if p['slug']:
        ld.append({'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': 'tcping', 'item': SITE + '/'},
            {'@type': 'ListItem', 'position': 2, 'name': p['name'], 'item': u}]})
    if p.get('faq'):
        ld.append({'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [
            {'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in p['faq']]})
    alt = 'tcping: free network tools. Ping, DNS, IP, port and subnet tools that run in your browser.'
    return '\n'.join([
        f'<title>{E(t)}</title>',
        f'<meta name="description" content="{E(d)}">',
        '<meta name="theme-color" content="#fbf9ff">',
        f'<link rel="canonical" href="{E(u)}">',
        '<link rel="search" type="application/opensearchdescription+xml" title="tcping" href="/opensearch.xml">',
        '<link rel="manifest" href="/manifest.webmanifest">',
        '<link rel="apple-touch-icon" href="/icon-512.png">',
        f'<meta property="og:title" content="{E(og_t)}">',
        f'<meta property="og:description" content="{E(d)}">',
        '<meta property="og:type" content="website">',
        '<meta property="og:site_name" content="tcping">',
        f'<meta property="og:url" content="{E(u)}">',
        f'<meta property="og:image" content="{SITE}/og-image.jpg">',
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
        f'<meta property="og:image:alt" content="{E(alt)}">',
        '<meta name="twitter:card" content="summary_large_image">',
        f'<meta name="twitter:title" content="{E(og_t)}">',
        f'<meta name="twitter:description" content="{E(d)}">',
        f'<meta name="twitter:image" content="{SITE}/og-image.jpg">',
        *[f'<script type="application/ld+json">{json.dumps(x, separators=(",", ":"))}</script>' for x in ld],
        f'<script>window.TCP_PAGE={json.dumps(p["slug"])}</script>',
    ])


def link(p, cls=''):
    return f'<a href="{href(p)}" data-slug="{E(p["slug"])}"{f" class={chr(34)}{cls}{chr(34)}" if cls else ""}>{E(p["name"])}</a>'


TOP = ['what-is-my-ip', 'tcp-ping', 'ping', 'dns-lookup', 'dns-propagation-checker', 'port-checker', 'mx-lookup', 'subnet-calculator', 'traceroute', 'asn-lookup', 'pcap-viewer']
by = {p['slug']: p for p in PAGES}


def directory(cls):
    out = [f'<div class="{cls}">']
    for cid, cname in CATS:
        items = [p for p in PAGES if p.get('cat') == cid]
        out.append(f'<div><h3>{E(cname)}</h3><ul>' + ''.join(f'<li>{link(p)}</li>' for p in items) + '</ul></div>')
    out.append('</div>')
    return ''.join(out)


MENU = ('<nav class="nav" id="nav" aria-label="Popular tools">' + ''.join(link(by[s]) for s in TOP) + '</nav>'
        '<button class="btn small menub" id="menu-b" type="button" aria-expanded="false" aria-controls="menu">All tools <kbd>/</kbd></button>'
        '<button class="btn small themeb" id="theme-b" type="button" aria-pressed="false" aria-label="Dark mode" title="Dark mode">'
        '<svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>'
        '<svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>'
        '</div><div class="menu" id="menu" hidden><div class="menuin"><input type="search" id="menu-q" placeholder="Find a tool: dns, mx, subnet, port…" aria-label="Find a tool" autocomplete="off" spellcheck="false">'
        + directory('dir') + '</div>')


def article(p):
    if not p['slug']:
        return ''
    out = [f'<article class="band seo" id="seo" role="region" aria-label="About this tool"><div class="wrap"><div class="seocols"><div><h2>About the {E(p["name"])}</h2>{p["body"]}</div>']
    if p.get('faq'):
        out.append('<div><h2>Questions</h2>' + ''.join(f'<details><summary>{E(q)}</summary><p>{a}</p></details>' for q, a in p['faq']) + '</div>')
    out.append('</div>')
    if p.get('related'):
        out.append('<p class="rel"><b>Related:</b> ' + ' '.join(link(by[r], 'chip') for r in p['related']) + '</p>')
    out.append('</div></article>')
    return ''.join(out)


FOOT_DIR = '<div class="wrap footdir"><h2>All tools</h2>' + directory('dir') + '</div>'

shutil.rmtree(DIST, ignore_errors=True)
os.makedirs(os.path.join(DIST, 'assets'))
open(os.path.join(DIST, 'assets', JS_NAME), 'w', encoding='utf-8').write(js)
open(os.path.join(DIST, 'assets', CSS_NAME), 'w', encoding='utf-8').write(css)
for p in PAGES:
    out = (shell.replace('<!--HEAD-->', head(p)).replace('<!--MENU-->', MENU).replace('<!--TOOLS-->', '')
           .replace('<!--ARTICLE-->', article(p)).replace('<!--FOOTDIR-->', FOOT_DIR)
           .replace('{{ROOT}}', '../' if p['slug'] else ''))  # relative, so dist/ also opens from disk
    d = os.path.join(DIST, p['slug']) if p['slug'] else DIST
    os.makedirs(d, exist_ok=True)
    open(os.path.join(d, 'index.html'), 'w', encoding='utf-8').write(out)

# ---------- static files and data
for f in glob.glob(os.path.join(SRC, 'pages', '*')) + glob.glob(os.path.join(SRC, 'static', '*')) + glob.glob(os.path.join(SRC, 'static', '.*')):
    if os.path.isdir(f):
        shutil.copytree(f, os.path.join(DIST, os.path.basename(f)))
    else:
        shutil.copy(f, DIST)
shutil.copy(os.path.join(ROOT, 'docs', 'icon-512.png'), DIST)

today = datetime.date.today().isoformat()
sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
for p in PAGES:
    sm.append(f'  <url><loc>{url(p)}</loc><lastmod>{today}</lastmod><priority>{"1.0" if not p["slug"] else "0.8"}</priority></url>')
for x in ('terms.html', 'privacy.html'):
    sm.append(f'  <url><loc>{SITE}/{x}</loc><priority>0.2</priority></url>')
sm.append('</urlset>')
open(os.path.join(DIST, 'sitemap.xml'), 'w').write('\n'.join(sm) + '\n')

n = sum(len(fs) for _, _, fs in os.walk(DIST))
print(f'dist/: {len(PAGES)} pages, {JS_NAME} {len(js):,} bytes, {CSS_NAME} {len(css):,} bytes, {n} files')
