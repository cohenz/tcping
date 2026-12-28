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
import datetime, glob, hashlib, html, json, os, re, shutil, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, 'src')
DIST = os.path.join(ROOT, 'dist')
sys.path.insert(0, SRC)
from catalog import SITE, CATS, PAGES, CONTACT, SAME_AS  # noqa: E402  (src/catalog.py)
from icons import ICONS, CAT_ICONS, KINDS, kind, svg  # noqa: E402  (src/icons.py)

# Key for Google's free PageSpeed Insights and Chrome UX Report APIs (website checks), from google-key.txt next to this
# file or from the environment. Visitors can see it in app.js, so in Google Cloud it must be limited to your website and to
# these two APIs, in a project without billing. It stays out of git so that key scanners don't pick it up.
KEY_FILE = os.path.join(ROOT, 'google-key.txt')
GOOGLE_KEY = os.environ.get('TCPING_GOOGLE_KEY') or (open(KEY_FILE).read().strip() if os.path.exists(KEY_FILE) else '')
assert re.fullmatch(r'[\w-]*', GOOGLE_KEY), 'google-key.txt should hold only the key'

E = lambda s: html.escape(str(s), quote=True)
read = lambda *p: open(os.path.join(SRC, *p), encoding='utf-8').read()

# ---------- checks: every page is unique and points at a real tool
slugs = [p['slug'] for p in PAGES]
assert len(slugs) == len(set(slugs)), 'duplicate slug'
for p in PAGES:
    for r in p.get('related', []):
        assert r in slugs, f'{p["slug"]}: unknown related page {r}'
    assert len(p['title']) <= 90, f'{p["slug"]}: title too long'
    assert not p['slug'] or p['slug'] in ICONS, f'{p["slug"]}: no icon in src/icons.py'
    p['kind'] = kind(p) if p['slug'] else None
    p['lead'] = p.get('lead', '').replace('{N}', str(sum(1 for x in PAGES if x['slug'])))

# ---------- assets
js = '\n'.join(open(f, encoding='utf-8').read() for f in sorted(glob.glob(os.path.join(SRC, 'js', '*.js'))))
js = js.replace('{{MASK}}', read('mask.hex').strip()).replace('{{GOOGLE_KEY}}', GOOGLE_KEY)
client_pages = [{k: p.get(k) for k in ('slug', 'tool', 'q', 'cat', 'name', 'blurb', 'title', 'h1', 'lead', 'body', 'faq', 'related', 'top', 'kind')} for p in PAGES]
js = js.replace('{{PAGES}}', json.dumps(client_pages, separators=(',', ':'))).replace('{{CATS}}', json.dumps(CATS, separators=(',', ':')))
js = js.replace('{{ICONS}}', json.dumps({**ICONS, **{'cat:' + k: v for k, v in CAT_ICONS.items()}}, separators=(',', ':'))).replace('{{KINDS}}', json.dumps(KINDS, separators=(',', ':')))
js = '"use strict";\n{\n' + js + '\n}\n'
css = read('app.css')
h = lambda s: hashlib.sha1(s.encode()).hexdigest()[:10]
JS_NAME, CSS_NAME = f'app.{h(js)}.js', f'app.{h(css)}.css'

# WebMCP tools: a small script of its own that loads first, so the tools register even if app.js fails (src/webmcp.js)
agent_pages = [{k: p.get(k) for k in ('slug', 'name', 'blurb', 'title', 'lead')} for p in PAGES if p['slug']]
webmcp = read('webmcp.js').replace('{{AGENT_PAGES}}', json.dumps(agent_pages, separators=(',', ':')))
WEBMCP_NAME = f'webmcp.{h(webmcp)}.js'
shell = read('shell.html').replace('{{CSS}}', CSS_NAME).replace('<!--SCRIPTS-->', f'<script src="{{{{ROOT}}}}assets/{WEBMCP_NAME}"></script><script src="{{{{ROOT}}}}assets/{JS_NAME}"></script>')


def url(p):
    return SITE + '/' + (p['slug'] + '/' if p['slug'] else '')


def href(p):
    return '/' + (p['slug'] + '/' if p['slug'] else '')


ORG_ID, SITE_ID = SITE + '/#organization', SITE + '/#website'
# Who runs the site, for search engines and AI agents. Add social or directory profiles to SAME_AS in src/catalog.py.
ORG_LD = {
    '@context': 'https://schema.org', '@type': 'Organization', '@id': ORG_ID, 'name': 'tcping', 'url': SITE + '/',
    'logo': {'@type': 'ImageObject', 'url': SITE + '/icon-512.png', 'width': 512, 'height': 512},
    'description': 'tcping makes free, open-source network tools that run in the browser: ping and traceroute from 50+ countries, DNS, email DNS, IP, port and subnet tools.',
    'email': CONTACT, 'contactPoint': {'@type': 'ContactPoint', 'contactType': 'customer support', 'email': CONTACT, 'url': SITE + '/contact.html', 'availableLanguage': ['English']},
    'sameAs': SAME_AS}
SITE_LD = {
    '@context': 'https://schema.org', '@type': 'WebSite', '@id': SITE_ID, 'name': 'tcping', 'url': SITE + '/', 'inLanguage': 'en',
    'publisher': {'@id': ORG_ID},
    'potentialAction': {'@type': 'SearchAction', 'target': {'@type': 'EntryPoint', 'urlTemplate': SITE + '/?q={search_term_string}'}, 'query-input': 'required name=search_term_string'}}


def head(p):
    t, d, u = p['title'], p['desc'], url(p)
    og_t = t.replace(' | tcping', '')
    ld = [ORG_LD, SITE_LD, {
        '@context': 'https://schema.org', '@type': 'WebApplication', 'name': p['name'] if p['slug'] else 'tcping',
        'url': u, 'description': d, 'applicationCategory': 'DeveloperApplication', 'operatingSystem': 'Any (web browser)',
        'isAccessibleForFree': True, 'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'USD'},
        'publisher': {'@id': ORG_ID}, 'isPartOf': {'@id': SITE_ID},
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
        f'<link rel="alternate" type="text/markdown" href="{E(u)}index.md" title="This page as Markdown">',
        '<link rel="describedby" type="text/plain" href="/llms.txt" title="llms.txt: tcping for AI agents">',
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


by = {p['slug']: p for p in PAGES}


def directory(cls):
    out = [f'<div class="{cls}">']
    for cid, cname in CATS:
        items = [p for p in PAGES if p.get('cat') == cid]
        out.append(f'<div><h3>{E(cname)}</h3><ul>' + ''.join(f'<li>{link(p)}</li>' for p in items) + '</ul></div>')
    out.append('</div>')
    return ''.join(out)


MENU = ('<span class="tagline">The free<br>network toolbox</span><span class="sp"></span>'
        '<button class="btn small menub" id="menu-b" type="button" aria-expanded="false" aria-controls="menu" aria-label="Find a tool" title="Find a tool (/)">'
        '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>'
        '<span>Find a tool</span> <kbd>/</kbd></button>'
        '<a class="btn small ghb" href="https://github.com/cohenz/tcping" rel="noopener" aria-label="Source code on GitHub" title="Source code on GitHub">'
        '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.7c-2.8.6-3.4-1.3-3.4-1.3-.5-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.6 2.4 1.1 3 .9.1-.7.4-1.1.6-1.4-2.2-.3-4.6-1.1-4.6-5a3.9 3.9 0 0 1 1-2.7 3.6 3.6 0 0 1 .1-2.7s.8-.3 2.8 1a9.6 9.6 0 0 1 5 0c1.9-1.3 2.8-1 2.8-1 .5 1.4.2 2.4.1 2.7a3.9 3.9 0 0 1 1 2.7c0 3.9-2.3 4.7-4.6 5 .4.3.7.9.7 1.9V21c0 .3.2.6.7.5A10 10 0 0 0 12 2z"/></svg></a>'
        '<button class="btn small themeb" id="theme-b" type="button" aria-pressed="false" aria-label="Dark mode" title="Dark mode">'
        '<svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>'
        '<svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>'
        '</div><div class="menu" id="menu" hidden><div class="menuin"><input type="search" id="menu-q" placeholder="Find a tool: dns, mx, subnet, port…" aria-label="Find a tool" autocomplete="off" spellcheck="false">'
        + directory('dir') + '</div>')

# the toolbox drawer: every tool one click away on tool pages (wide screens; CSS hides it on the home page and on phones)
SIDE = ['<nav class="side" id="side" aria-label="All tools"><a class="sidehome" href="/" data-slug="">' + svg('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>') + 'All tools</a>']
for cid, cname in CATS:
    SIDE.append(f'<h2 class="c-{cid}">{E(cname)}</h2><ul>' + ''.join(
        f'<li><a href="{href(p)}" data-slug="{E(p["slug"])}">{svg(ICONS[p["slug"]])}<span>{E(p["name"])}</span></a></li>'
        for p in PAGES if p.get('cat') == cid) + '</ul>')
SIDE.append('</nav>')
SIDE = ''.join(SIDE)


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


HOME_BOARD = [['reach'], ['web', 'dns'], ['ip', 'files'], ['calc']]  # same as BOARD in src/js/05-home.js


def prerender(p):
    """What #app holds before the script runs: the page's H1, intro and (on the home page) every tool.
    Agents and crawlers that do not run JavaScript read this; the script replaces it with the live tool."""
    if not p['slug']:
        # the same markup as the home tool in src/js/05-home.js, so nothing moves when the script takes over
        kn = {k: l for k, l, _ in KINDS}

        def tile(x):
            return (f'<a class="tile" href="{href(x)}" data-slug="{E(x["slug"])}" title="{E(x["blurb"])}">{svg(ICONS[x["slug"]])}'
                    f'<span>{E(x["name"])}</span><i class="k k-{x["kind"]}">{E(kn.get(x["kind"], ""))}</i></a>')

        def drawer(cid):
            cname = dict(CATS)[cid]
            ps = [x for x in PAGES if x.get('cat') == cid]
            return (f'<section class="drawer c-{cid}{" wide" if cid in ("dns", "web") else ""}"><h2>{svg(CAT_ICONS[cid])}<span>{E(cname)}</span><small>{len(ps)}</small></h2>'
                    f'<div class="tiles">{"".join(tile(x) for x in ps)}</div></section>')
        board = ''.join(f'<div class="col{" wide" if "dns" in col else ""}">{"".join(drawer(c) for c in col)}</div>' for col in HOME_BOARD)
        kinds = ''.join(f'<li><i class="k k-{k}">{E(l)}</i><span>{E(d)}</span></li>' for k, l, d in KINDS)
        return (f'<section class="tool band" id="t-home"><div class="wrap"><div class="hm"><div class="hm-intro"><h1>{E(p["h1"])}</h1><p>{E(p["lead"])}</p>'
                '<form class="cmd hm-cmd" action="/" method="get" role="search"><input type="text" name="q" aria-label="Domain, IP, host:port, AS number, subnet, MAC address or tool name" placeholder="example.com, 8.8.8.8, AS13335…"><button class="btn go" type="submit">Go</button></form>'
                '<p class="hm-tip">Got a host, IP or AS number? Put <b class="mono">tcping.com/</b> in front of it in the address bar: <a class="mono" href="/example.com:443">tcping.com/example.com:443</a></p>'
                f'<ul class="kinds" aria-label="What the labels mean">{kinds}</ul></div><div class="board">{board}</div></div></div></section>')
    lead = f'<p>{E(p["lead"])}</p>' if p.get('lead') else ''
    return (f'<section class="tool band" id="t-{E(p["tool"])}"><div class="wrap"><div class="head"><div><h1>{E(p["h1"])}</h1>{lead}</div></div>'
            '<noscript><p>This tool runs in your browser and needs JavaScript. The explainer below works without it.</p></noscript></div></section>')


FOOT_DIR = '<div class="wrap footdir"><h2>All tools</h2>' + directory('dir') + '</div>'

shutil.rmtree(DIST, ignore_errors=True)
os.makedirs(os.path.join(DIST, 'assets'))
open(os.path.join(DIST, 'assets', JS_NAME), 'w', encoding='utf-8').write(js)
open(os.path.join(DIST, 'assets', WEBMCP_NAME), 'w', encoding='utf-8').write(webmcp)
open(os.path.join(DIST, 'assets', CSS_NAME), 'w', encoding='utf-8').write(css)
for p in PAGES:
    out = (shell.replace('<!--HEAD-->', head(p)).replace('<!--MENU-->', MENU).replace('<!--SIDE-->', SIDE)
           .replace('{{PAGEKIND}}', 'tool' if p['slug'] else 'home').replace('<!--TOOLS-->', prerender(p))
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

# ---------- for AI agents: a Markdown copy of every page, llms.txt and llms-full.txt
# .htaccess serves index.md instead of index.html when a client sends "Accept: text/markdown".


def md(h):
    """The small HTML subset used in catalog.py bodies and FAQ answers, as Markdown."""
    def a(m):
        u = m.group(1)
        if not re.match(r'^[a-z]+:', u):
            u = SITE + '/' + re.sub(r'^\.?/', '', u)
        return f'[{m.group(2)}]({u})'
    h = re.sub(r'<a [^>]*?href="([^"]+)"[^>]*>(.*?)</a>', a, h, flags=re.S)
    h = re.sub(r'</?(b|strong)>', '**', h)
    h = re.sub(r'</?(i|em)>', '*', h)
    h = re.sub(r'</?code>', '`', h)
    h = re.sub(r'<li>\s*', '- ', h)
    h = re.sub(r'</li>', '\n', h)
    h = re.sub(r'</?(ul|ol|p)>', '\n\n', h)
    h = re.sub(r'<br\s*/?>', '\n', h)
    h = re.sub(r'<[^>]+>', '', h)
    h = html.unescape(h)
    h = re.sub(r'(?m)^[ \t]+|[ \t]+$', '', h)
    return re.sub(r'\n{3,}', '\n\n', h).strip()


ABOUT = ('tcping is a free, open-source (MIT) network toolbox at tcping.com. Every tool runs in the visitor\'s browser: '
         'there is no sign-up, no cookies and no server-side code. Calculators, config tools and the pcap viewer never send data anywhere. '
         'Network tests go from the browser straight to free public services: Globalping (probes in 50+ countries), RIPEstat and PeeringDB '
         '(routing and peering), Cloudflare and Google DNS over HTTPS, Google PageSpeed Insights and the Chrome UX Report (website checks), and ipify (your own IP).')


def page_md(p):
    out = [f'# {p["h1"]}', '', f'> {p["desc"]}', '']
    if p.get('lead'):
        out += [p['lead'], '']
    if p['slug']:
        out += [f'Open the tool: {url(p)}', '']
        if p.get('body'):
            out += [f'## About the {p["name"]}', '', md(p['body']), '']
        if p.get('faq'):
            out += ['## Questions', '']
            for q, ans in p['faq']:
                out += [f'### {md(q)}', '', md(ans), '']
        if p.get('related'):
            out += ['## Related tools', ''] + [f'- [{by[r]["name"]}]({url(by[r])}): {by[r]["blurb"]}' for r in p['related']] + ['']
    else:
        for cid, cname in CATS:
            out += [f'## {cname}', ''] + [f'- [{x["name"]}]({url(x)}): {x["desc"]}' for x in PAGES if x.get('cat') == cid] + ['']
        out += ['## How it works', '', ABOUT, '',
                'You can also put a target straight in the address: `https://tcping.com/example.com:443`, `https://tcping.com/AS13335` or `https://tcping.com/10.0.0.0/22`. Short names pick the test: `/ping/example.com`, `/trace/example.com`, `/mtr/example.com`, `/up/example.com`, `/ssl/example.com`, `/port/example.com:443`, `/dns/example.com`, `/propagation/example.com`, `/speed/example.com`, `/ready/example.com`, `/mx/example.com`, `/spf/example.com`, `/dmarc/example.com` and `/ip`.', '']
    out += ['---', '', f'tcping: free network tools. [About]({SITE}/about.html) · [Contact]({SITE}/contact.html) · '
            f'[Terms]({SITE}/terms.html) · [Privacy]({SITE}/privacy.html) · [Source](https://github.com/cohenz/tcping) · {CONTACT}', '']
    return '\n'.join(out)


for p in PAGES:
    d = os.path.join(DIST, p['slug']) if p['slug'] else DIST
    open(os.path.join(d, 'index.md'), 'w', encoding='utf-8').write(page_md(p))

# Markdown copies of the static pages (about.html -> about.md), from their <main>
for f in glob.glob(os.path.join(SRC, 'pages', '*.html')):
    if os.path.basename(f) == '404.html':
        continue
    src = open(f, encoding='utf-8').read()
    body = re.search(r'<main>(.*)</main>', src, re.S).group(1)
    body = re.sub(r'<h1>(.*?)</h1>', r'<p># \1</p>', body)
    body = re.sub(r'<h2[^>]*>(.*?)</h2>', r'<p>## \1</p>', body)
    body = re.sub(r'<(p|div)\b[^>]*>', '<p>', body).replace('</div>', '</p>')
    name = os.path.basename(f)[:-5]
    open(os.path.join(DIST, name + '.md'), 'w', encoding='utf-8').write(md(body) + '\n')

home = by['']
llms = [f'# tcping', '', f'> {home["desc"]}', '', ABOUT, '',
        'Every page below has a Markdown version: add `index.md` to its URL, or request the page with `Accept: text/markdown`. '
        f'[llms-full.txt]({SITE}/llms-full.txt) has all of them in one file.', '']
for cid, cname in CATS:
    llms += [f'## {cname}', ''] + [f'- [{x["name"]}]({url(x)}): {x["desc"]}' for x in PAGES if x.get('cat') == cid] + ['']
llms += ['## About tcping', '',
         f'- [About]({SITE}/about.html): who makes tcping and how it works',
         f'- [Contact]({SITE}/contact.html): {CONTACT}, bug reports and tool requests',
         f'- [Terms of use]({SITE}/terms.html)',
         f'- [Privacy]({SITE}/privacy.html): no cookies, anonymous visit counts only',
         '- [Source code](https://github.com/cohenz/tcping): MIT licence', '',
         '## Optional', '',
         f'- [Sitemap]({SITE}/sitemap.xml)',
         f'- [OpenSearch description]({SITE}/opensearch.xml): search tcping from the browser address bar', '']
open(os.path.join(DIST, 'llms.txt'), 'w', encoding='utf-8').write('\n'.join(llms))
full = ['\n'.join(llms)] + [page_md(p) for p in PAGES if p['slug']]
open(os.path.join(DIST, 'llms-full.txt'), 'w', encoding='utf-8').write('\n\n'.join(full))

today = datetime.date.today().isoformat()
sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
for p in PAGES:
    sm.append(f'  <url><loc>{url(p)}</loc><lastmod>{today}</lastmod><priority>{"1.0" if not p["slug"] else "0.8"}</priority></url>')
for x in ('about.html', 'contact.html', 'terms.html', 'privacy.html'):
    sm.append(f'  <url><loc>{SITE}/{x}</loc><priority>0.2</priority></url>')
sm.append('</urlset>')
open(os.path.join(DIST, 'sitemap.xml'), 'w').write('\n'.join(sm) + '\n')

n = sum(len(fs) for _, _, fs in os.walk(DIST))
print(f'dist/: {len(PAGES)} pages, {JS_NAME} {len(js):,} bytes, {CSS_NAME} {len(css):,} bytes, {n} files')
if not GOOGLE_KEY:
    print('No google-key.txt: the page half of the website checks will say it is not available. Do not upload this build.')
