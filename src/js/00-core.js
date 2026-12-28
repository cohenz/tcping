/* ---------- core helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fmtMs = v => v == null || isNaN(v) ? '–' : (v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.round(v)) + ' ms';
const fmtNum = n => Number(n).toLocaleString('en-US');
const fmtBytes = b => { if (b == null) return '–'; const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (Math.abs(b) >= 1024 && i < u.length - 1) { b /= 1024; i++; } return (i ? b.toFixed(b < 10 ? 2 : 1) : b) + ' ' + u[i]; };
const store = {
  get(k, d) { try { const v = localStorage.getItem('tcping:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('tcping:' + k, JSON.stringify(v)); } catch { } }
};
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 1800); }
async function copy(text, what = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(what); }
  catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { } ta.remove(); toast(ok ? what : 'Copy blocked: select the text instead');
  }
}
/* latency colour scale, from the logo: 0 ms violet -> 40 magenta -> 130 amber -> 280+ crimson (same as --l0..--l3 in app.css) */
function latColor(ms) {
  if (ms == null || isNaN(ms)) return 'var(--bad)';
  const stops = [[0, [123, 79, 224]], [40, [192, 74, 159]], [130, [255, 165, 82]], [280, [163, 18, 58]]];
  if (ms >= 280) return 'rgb(163,18,58)';
  for (let i = 1; i < stops.length; i++) if (ms <= stops[i][0]) {
    const [a, ca] = stops[i - 1], [b, cb] = stops[i], t = (ms - a) / (b - a);
    return `rgb(${ca.map((c, j) => Math.round(c + (cb[j] - c) * t)).join(',')})`;
  }
}
async function getJSON(url, opts) {
  const r = await fetch(url, opts);
  let j = null; try { j = await r.json(); } catch { }
  if (!r.ok) { const e = new Error((j && (j.error?.message || j.message || j.detail)) || ('HTTP ' + r.status)); e.status = r.status; e.body = j; e.headers = r.headers; throw e; }
  return j;
}
/* ---------- shared lookups: RIPEstat, DNS over HTTPS, your own public addresses ---------- */
const ripeStat = (call, q) => getJSON(`https://stat.ripe.net/data/${call}/data.json?${new URLSearchParams({ ...q, sourceapp: 'tcping-toolbox' })}`).then(j => j.data);
const DOH = ['https://cloudflare-dns.com/dns-query', 'https://dns.google/resolve'];
async function doh(name, type) {
  let last;
  for (const r of DOH) {
    try { return await getJSON(r + '?name=' + encodeURIComponent(name) + '&type=' + type, { headers: { accept: 'application/dns-json' } }); } catch (e) { last = e; }
  }
  throw last;
}
/* answers of one type, TXT strings joined the way RFC 7208 says */
const dohAns = (j, type) => (j.Answer || []).filter(a => a.type === ({ A: 1, AAAA: 28, CNAME: 5, MX: 15, NS: 2, TXT: 16, PTR: 12 }[type] ?? a.type)).map(a => type === 'TXT' ? a.data.replace(/^"|"$/g, '').replace(/"\s*"/g, '') : a.data.replace(/\.$/, ''));
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);
let myIPsP = null;
function myIPs() {
  const one = u => withTimeout(getJSON(u), 6000).then(j => j.ip).catch(() => null);
  return myIPsP ||= Promise.all([one('https://api.ipify.org?format=json'), one('https://api6.ipify.org?format=json')]).then(([v4, v6]) => ({ v4: IP.parse4(v4 || '') != null ? v4 : null, v6: v6 && v6.includes(':') ? v6 : null }));
}
function netError(e) {
  if (e && e.name === 'TypeError') return window.top !== window && /claude|anthropic/i.test(location.hostname + document.referrer) ? 'This preview blocks calls to outside services, so live tests can\u2019t run here. They run once the site is on your own domain. The offline tools in the menu work fully here.' : 'Could not reach the service. Check your connection or any content blocker, then try again.';
  return e?.message || String(e);
}

/* ---------- IP library (BigInt, IPv4 + IPv6) ---------- */
const IP = {
  parse4(s) {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s); if (!m) return null;
    let n = 0n; for (let i = 1; i <= 4; i++) { const o = +m[i]; if (o > 255 || (m[i].length > 1 && m[i][0] === '0' && false)) return null; n = (n << 8n) | BigInt(o); } return n;
  },
  parse6(s) {
    s = s.replace(/^\[|\]$/g, '').replace(/%.*$/, '');
    if (!/^[0-9a-f:.]+$/i.test(s) || !s.includes(':')) return null;
    const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
    if (v4) { const n = IP.parse4(v4[1]); if (n == null) return null; s = s.slice(0, -v4[1].length) + (n >> 16n).toString(16) + ':' + (n & 0xffffn).toString(16); }
    const parts = s.split('::'); if (parts.length > 2) return null;
    const hs = x => x === '' ? [] : x.split(':');
    const a = hs(parts[0]), b = parts.length === 2 ? hs(parts[1]) : [];
    const tail = [], need = 8;
    let groups;
    if (parts.length === 2) { const fill = need - a.length - b.length; if (fill < 1) return null; groups = [...a, ...Array(fill).fill('0'), ...b]; }
    else { groups = a; if (groups.length !== need) return null; }
    let n = 0n;
    for (const g of groups) { if (!/^[0-9a-f]{1,4}$/i.test(g)) return null; n = (n << 16n) | BigInt(parseInt(g, 16)); }
    for (const t of tail) n = (n << 16n) | BigInt(t);
    return n;
  },
  parse(s) { s = String(s).trim(); let n = IP.parse4(s); if (n != null) return { v: 4, n }; n = IP.parse6(s); if (n != null) return { v: 6, n }; return null; },
  bits: v => v === 4 ? 32 : 128,
  fmt4: n => [24n, 16n, 8n, 0n].map(s => (n >> s) & 255n).join('.'),
  fmt6(n) {
    const g = []; for (let i = 7; i >= 0; i--) g.push(Number((n >> BigInt(i * 16)) & 0xffffn));
    let bs = -1, bl = 0; for (let i = 0; i < 8;) { if (g[i] === 0) { let j = i; while (j < 8 && g[j] === 0) j++; if (j - i > bl && j - i > 1) { bs = i; bl = j - i; } i = j; } else i++; }
    const h = g.map(x => x.toString(16));
    if (bs < 0) return h.join(':');
    return h.slice(0, bs).join(':') + '::' + h.slice(bs + bl).join(':');
  },
  fmt: (v, n) => v === 4 ? IP.fmt4(n) : IP.fmt6(n),
  full6(n) { const g = []; for (let i = 7; i >= 0; i--) g.push(((n >> BigInt(i * 16)) & 0xffffn).toString(16).padStart(4, '0')); return g.join(':'); },
  mask: (len, v) => { const b = BigInt(IP.bits(v)); return len === 0 ? 0n : (((1n << BigInt(len)) - 1n) << (b - BigInt(len))); },
  all: v => (1n << BigInt(IP.bits(v))) - 1n,
  /* parse "a.b.c.d/len", "a.b.c.d mask", "a.b.c.d wildcard", "x::/len", bare IP */
  cidr(s) {
    s = String(s).trim().replace(/\s+/g, ' ');
    let ip, len;
    let m = /^([^\s/]+)\s*\/\s*(\d{1,3})$/.exec(s);
    if (m) { ip = IP.parse(m[1]); len = +m[2]; if (!ip || len > IP.bits(ip.v)) return null; }
    else if ((m = /^(\S+)\s+(\d+\.\d+\.\d+\.\d+)$/.exec(s))) {
      ip = IP.parse(m[1]); const mk = IP.parse4(m[2]); if (!ip || ip.v !== 4 || mk == null) return null;
      len = IP.maskLen(mk, 4); if (len == null) { len = IP.maskLen(~mk & 0xffffffffn, 4); if (len == null) return null; }
    } else { ip = IP.parse(s); if (!ip) return null; len = IP.bits(ip.v); }
    const net = ip.n & IP.mask(len, ip.v);
    return { v: ip.v, n: net, len, addr: ip.n, exact: net === ip.n };
  },
  maskLen(mk, v) { const b = IP.bits(v); for (let l = 0; l <= b; l++) if (IP.mask(l, v) === mk) return l; return null; },
  str: p => IP.fmt(p.v, p.n) + '/' + p.len,
  last: p => p.n | (IP.all(p.v) ^ IP.mask(p.len, p.v)),
  contains: (a, b) => a.v === b.v && a.len <= b.len && (b.n & IP.mask(a.len, a.v)) === a.n,
  /* range [lo,hi] -> minimal CIDR list */
  rangeToCidrs(v, lo, hi) {
    const out = [], B = IP.bits(v);
    while (lo <= hi) {
      let len = B;
      while (len > 0) { const l2 = len - 1, size = 1n << BigInt(B - l2); if ((lo & (size - 1n)) !== 0n || lo + size - 1n > hi) break; len = l2; }
      out.push({ v, n: lo, len }); lo += 1n << BigInt(B - len); if (out.length > 100000) break;
    }
    return out;
  },
  classify(v, n, len) {
    const in4 = (s) => IP.contains(IP.cidr(s), { v, n, len: len ?? IP.bits(v) });
    const L = v === 4 ? [
      ['0.0.0.0/8', 'This network'], ['10.0.0.0/8', 'Private (RFC 1918)'], ['100.64.0.0/10', 'Carrier-grade NAT (RFC 6598)'], ['127.0.0.0/8', 'Loopback'],
      ['169.254.0.0/16', 'Link-local'], ['172.16.0.0/12', 'Private (RFC 1918)'], ['192.0.0.0/24', 'IETF protocol assignments'], ['192.0.2.0/24', 'Documentation (TEST-NET-1)'],
      ['192.88.99.0/24', '6to4 relay anycast (deprecated)'], ['192.168.0.0/16', 'Private (RFC 1918)'], ['198.18.0.0/15', 'Benchmarking (RFC 2544)'], ['198.51.100.0/24', 'Documentation (TEST-NET-2)'],
      ['203.0.113.0/24', 'Documentation (TEST-NET-3)'], ['224.0.0.0/4', 'Multicast'], ['240.0.0.0/4', 'Reserved'], ['255.255.255.255/32', 'Limited broadcast']
    ] : [
      ['::/128', 'Unspecified'], ['::1/128', 'Loopback'], ['::ffff:0:0/96', 'IPv4-mapped'], ['64:ff9b::/96', 'NAT64 well-known prefix'], ['64:ff9b:1::/48', 'Local-use NAT64'], ['100::/64', 'Discard-only'],
      ['2001::/32', 'Teredo'], ['2001:db8::/32', 'Documentation'], ['2002::/16', '6to4'], ['3fff::/20', 'Documentation'], ['fc00::/7', 'Unique local (ULA)'], ['fe80::/10', 'Link-local'], ['ff00::/8', 'Multicast'], ['2000::/3', 'Global unicast']
    ];
    for (const [c, name] of L) if (in4(c)) return name;
    return v === 4 ? 'Public' : 'Reserved by IETF';
  },
  /* pull every IP / CIDR / range out of messy text */
  extract(text) {
    const out = [], bad = [];
    for (let line of String(text).split(/\n/)) {
      line = line.replace(/(#|\/\/).*$/, '').trim(); if (!line) continue;
      const rng = /^(\S+)\s*-\s*(\S+)$/.exec(line);
      if (rng) { const a = IP.parse(rng[1]), b = IP.parse(rng[2]); if (a && b && a.v === b.v && a.n <= b.n) { out.push(...IP.rangeToCidrs(a.v, a.n, b.n)); continue; } }
      const toks = line.split(/[\s,;]+/).filter(Boolean); let got = false;
      for (let i = 0; i < toks.length; i++) {
        let t = toks[i].replace(/^[("'[]+|[)"'\],]+$/g, '');
        if (toks[i + 1] && /^\d+\.\d+\.\d+\.\d+$/.test(t) && /^255\.|^0\./.test(toks[i + 1]) && IP.parse4(toks[i + 1]) != null) { const c = IP.cidr(t + ' ' + toks[i + 1]); if (c) { out.push(c); got = true; i++; continue; } }
        const c = IP.cidr(t); if (c) { out.push(c); got = true; }
      }
      if (!got) bad.push(line);
    }
    return { list: out, bad };
  },
  /* merge + aggregate a prefix list */
  aggregate(list) {
    const res = [];
    for (const v of [4, 6]) {
      const B = IP.bits(v);
      const rs = list.filter(p => p.v === v).map(p => [p.n, IP.last(p)]).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
      const merged = [];
      for (const r of rs) { const L = merged[merged.length - 1]; if (L && r[0] <= L[1] + 1n) { if (r[1] > L[1]) L[1] = r[1]; } else merged.push([r[0], r[1]]); }
      for (const [lo, hi] of merged) res.push(...IP.rangeToCidrs(v, lo, hi));
      void B;
    }
    return res;
  },
  subtract(list, minus) {
    const res = [];
    for (const v of [4, 6]) {
      let rs = IP.aggregate(list.filter(p => p.v === v)).map(p => [p.n, IP.last(p)]);
      const ms = IP.aggregate(minus.filter(p => p.v === v)).map(p => [p.n, IP.last(p)]);
      for (const [mlo, mhi] of ms) {
        const nx = [];
        for (const [lo, hi] of rs) { if (mhi < lo || mlo > hi) { nx.push([lo, hi]); continue; } if (lo < mlo) nx.push([lo, mlo - 1n]); if (hi > mhi) nx.push([mhi + 1n, hi]); }
        rs = nx;
      }
      for (const [lo, hi] of rs) res.push(...IP.rangeToCidrs(v, lo, hi));
    }
    return res;
  },
  ptrZone(p) {
    if (p.v === 4) { const o = IP.fmt4(p.n).split('.'); const k = Math.max(1, Math.floor(p.len / 8)); return o.slice(0, k).reverse().join('.') + '.in-addr.arpa'; }
    const nib = IP.full6(p.n).replace(/:/g, '').split(''); const k = Math.max(1, Math.floor(p.len / 4)); return nib.slice(0, k).reverse().join('.') + '.ip6.arpa';
  },
  ptrName(v, n) {
    if (v === 4) return IP.fmt4(n).split('.').reverse().join('.') + '.in-addr.arpa';
    return IP.full6(n).replace(/:/g, '').split('').reverse().join('.') + '.ip6.arpa';
  }
};

/* ---------- world dot map ---------- */
const WORLD = { W: 144, H: 62, top: 80, bot: -58, hex: '{{MASK}}' };
WORLD.bits = (() => { const b = []; for (const c of WORLD.hex) { const n = parseInt(c, 16); b.push(n >> 3 & 1, n >> 2 & 1, n >> 1 & 1, n & 1); } return b; })();
function drawWorld(svg, points, opts = {}) {
  const W = svg.clientWidth || 800, H = svg.clientHeight || 340;
  const cw = W / WORLD.W, ch = H / WORLD.H, r = Math.max(1, Math.min(cw, ch) * 0.34);
  const X = lon => (lon + 180) / 360 * W, Y = lat => (WORLD.top - lat) / (WORLD.top - WORLD.bot) * H;
  let g = '<g style="fill:var(--land)">';
  for (let y = 0; y < WORLD.H; y++) for (let x = 0; x < WORLD.W; x++) if (WORLD.bits[y * WORLD.W + x]) g += `<circle cx="${((x + .5) * cw).toFixed(1)}" cy="${((y + .5) * ch).toFixed(1)}" r="${r.toFixed(2)}"/>`;
  g += '</g>';
  const pr = Math.max(4, Math.min(8, W / 110));
  const pts = [...points].sort((a, b) => (b.ms ?? 1e9) - (a.ms ?? 1e9));
  for (const p of pts) {
    if (p.lat == null) continue;
    const cx = X(p.lon).toFixed(1), cy = Y(Math.max(WORLD.bot, Math.min(WORLD.top, p.lat))).toFixed(1);
    if (p.state === 'wait') g += `<circle cx="${cx}" cy="${cy}" r="${pr}" fill="none" style="stroke:var(--mute)" stroke-width="1.5"/><circle class="pulse" cx="${cx}" cy="${cy}" r="4" fill="none" style="stroke:var(--mute)"/>`;
    else if (p.state === 'fail') g += `<g style="stroke:var(--bad)" stroke-width="2.5" stroke-linecap="round"><path d="M${cx - pr} ${cy - pr}L${+cx + pr} ${+cy + pr}M${+cx + pr} ${cy - pr}L${cx - pr} ${+cy + pr}"/></g>`;
    else g += `<circle cx="${cx}" cy="${cy}" r="${pr}" fill="${latColor(p.ms)}" style="stroke:var(--bg)" stroke-width="1.5"><title>${esc(p.title || '')}</title></circle>`;
  }
  if (opts.labels && W > 520) {
    for (const p of opts.labels) { if (p.lat == null) continue; const cx = X(p.lon), cy = Y(p.lat), right = cx < W * .75; g += `<text x="${cx + (right ? pr + 5 : -pr - 5)}" y="${cy + 4}" text-anchor="${right ? 'start' : 'end'}" font-weight="700">${esc(p.label)}</text>`; }
  }
  if (!points.length && opts.empty) g += `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" style="font-size:15px;fill:var(--mute)">${esc(opts.empty)}</text>`;
  svg.innerHTML = g;
}

/* ---------- pages, router & tool registry ---------- */
/* PAGES and CATS come from src/catalog.py: one real URL per tool or everyday search (build.py injects them) */
const PAGES = {{PAGES}};
const CATS = {{CATS}};
/* line icons by page slug ('cat:<id>' for categories) and the three kinds of tool, from src/icons.py */
const ICONS = {{ICONS}};
const KINDS = {{KINDS}};
const icon = (k, cls = 'ic') => ICONS[k] ? `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]}</svg>` : '';
const HTTP = location.protocol.startsWith('http');
const pageBySlug = s => PAGES.find(p => p.slug === s);
const pageForTool = id => PAGES.find(p => p.tool === id && !p.q) || PAGES.find(p => p.tool === id);
const pagePath = p => '/' + (p.slug ? p.slug + '/' : '');
/* the landing page that fits a tool and its state best: the current page if it fits, then a page whose preset matches */
function matchPage(id, q = {}, here = Router.page) {
  const fits = p => p && p.tool === id && Object.entries(p.q || {}).every(([k, v]) => q[k] === v || (k === 'q' && !q.q));
  return (fits(here) ? here : null) || PAGES.find(p => p.q && p.tool === id && Object.entries(p.q).every(([k, v]) => q[k] === v)) || (here?.tool === id ? here : null) || pageForTool(id);
}
/* short names for the address bar: tcping.com/ping/example.com, tcping.com/mx/example.com, tcping.com/ip
   word: [page slug, query for a target t]. The same words are listed in src/static/.htaccess. */
const SHORT = {
  ping: ['ping', t => ({ t, type: 'ping', run: '1' })], trace: ['traceroute', t => ({ t, type: 'traceroute', run: '1' })], mtr: ['mtr', t => ({ t, type: 'mtr', run: '1' })],
  up: ['is-it-down', t => ({ t, type: 'http', run: '1' })], ssl: ['ssl-checker', t => ({ t, type: 'http', run: '1' })], port: ['port-checker', t => ({ t, run: '1' })],
  dns: ['dns-lookup', t => ({ q: t })], propagation: ['dns-propagation-checker', t => ({ t, type: 'dns', run: '1' })],
  mx: ['mx-lookup', t => ({ k: 'mx', q: t, run: '1' })], spf: ['spf-checker', t => ({ k: 'spf', q: t, run: '1' })], dmarc: ['dmarc-checker', t => ({ k: 'dmarc', q: t, run: '1' })],
  speed: ['website-speed-test', t => ({ q: t, run: '1' })], ready: ['ai-readiness-checker', t => ({ q: t, run: '1' })],
  ip: ['what-is-my-ip', null]
};
/* what to type after tcping.com/ to get back to this tool and target; '' when there is no short form */
function shortFor(id, q = {}, page = Router.page) {
  const t = String((id === 'tcping' || id === 'port' ? q.t : q.q) || '').trim().replace(/^\/+|\/+$/g, '');
  const word = w => /^[0-9a-z._:\[\]-]+$/i.test(t) ? w + '/' + t : '';
  if (id === 'tcping') {
    if (!t) return '';
    const type = q.type || 'tcp';
    if (type === 'tcp') return Router.fromCommand(t)?.id === 'tcping' ? t : '';
    if (type === 'http') { const m = /^(?:https:\/\/)?([0-9a-z.-]+)\/?$/i.exec(t); return m ? (page?.slug === 'ssl-checker' ? 'ssl/' : 'up/') + m[1] : ''; }
    return word({ ping: 'ping', traceroute: 'trace', mtr: 'mtr', dns: 'propagation' }[type]);
  }
  if (id === 'port') return q.p && t ? 'port/' + (t.includes(':') ? `[${t}]` : t) + ':' + q.p : '';
  if (id === 'mail') return SHORT[q.k] && t ? word(q.k) : '';
  if (id === 'dns') return !q.t || (q.t === 'PTR' && IP.parse(t)) ? word('dns') : '';
  if (id === 'speed' || id === 'ready') return word(id);
  if (id === 'myip') return 'ip';
  if (id === 'lookup' || id === 'subnet' || id === 'mac') return Router.fromCommand(t)?.id === id ? t : '';
  return '';
}
const TOOLS = [];
/* the home box's "what does this input mean" (set in 05-home.js), reused by the WebMCP tools in 98-webmcp.js */
let homeSuggest = null;
function tool(def) { TOOLS.push(def); }
const Router = {
  cur: null, page: null,
  /* "URL as a command": /example.com:443, /AS13335, /10.0.0.0/22, /8.8.8.8, /example.com, /00:1a:2b:3c:4d:5e */
  fromCommand(cmd) {
    try { cmd = decodeURIComponent(cmd); } catch { }
    cmd = cmd.trim().replace(/^\/+|\/+$/g, '');
    if (!cmd || /^index\.html?$/i.test(cmd) || /^404\.html?$/i.test(cmd)) return null;
    /* tcping.com/ in front of a whole web address: servers may fold the // into one / */
    const web = /^(https?):\/+([0-9a-z.-]+\.[a-z]{2,}(?::\d{1,5})?(?:\/.*)?)$/i.exec(cmd);
    if (web) return { id: 'tcping', q: { t: web[1].toLowerCase() + '://' + web[2], type: 'http', run: '1' }, page: pageBySlug('is-it-down') };
    /* a missing file (robots.txt, wp-login.php, favicon.ico …) is not a target: never start a test for it */
    if (/\.(txt|xml|html?|php|asp|aspx|jsp|js|css|json|ico|png|jpe?g|gif|svg|webp|map|env|ini|bak|zip|gz|webmanifest)$/i.test(cmd)) return null;
    const sh = /^([a-z]+)(?:\/([0-9a-z._:\[\]-]+))?$/i.exec(cmd), way = sh && Object.hasOwn(SHORT, sh[1].toLowerCase()) && SHORT[sh[1].toLowerCase()];
    if (way) {
      const page = pageBySlug(way[0]);
      if (!sh[2]) return { id: page.tool, q: { ...(page.q || {}), _p: '1' }, page };
      if (way[1]) return { id: page.tool, q: way[1](sh[2]), page };
      return IP.parse(sh[2]) ? Router.fromCommand(sh[2]) : null;
    }
    if (/^AS\d+(\s*[,+& ]\s*AS?\d+)?$/i.test(cmd)) return { id: 'lookup', q: { q: cmd.replace(/[+&,]/g, ' ') } };
    if (/^[0-9a-f:.]+\/\d{1,3}$/i.test(cmd) && IP.cidr(cmd)) return { id: 'subnet', q: { q: cmd } };
    if (/^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$|^([0-9a-f]{4}\.){2}[0-9a-f]{4}$/i.test(cmd) && TOOLS.some(t => t.id === 'mac')) return { id: 'mac', q: { q: cmd } };
    if (IP.parse(cmd)) return { id: 'lookup', q: { q: cmd }, page: pageBySlug('ip-lookup') };
    if (/^\[?[0-9a-z.:-]+\]?(:\d{1,5})?$/i.test(cmd) && /[a-z0-9]\.[a-z]{2,}|\]/i.test(cmd)) return { id: 'tcping', q: { t: cmd, type: 'tcp', run: '1' } };
    if (/^[0-9.]+:\d{1,5}$/.test(cmd)) return { id: 'tcping', q: { t: cmd, type: 'tcp', run: '1' } };
    return null;
  },
  parse() {
    const path = location.pathname.replace(/^\/+|\/+$/g, '');
    const here = HTTP ? pageBySlug(path) : pageBySlug(window.TCP_PAGE ?? '');
    const h = location.hash.replace(/^#\/?/, '');
    if (h) {
      const [id, qs] = h.split('?');
      if (TOOLS.some(t => t.id === id)) { const q = Object.fromEntries(new URLSearchParams(qs || '')); return { id, q, page: matchPage(id, q, here) }; }
      const c = Router.fromCommand(h); if (c) return c;
    }
    const sp = new URLSearchParams(location.search);
    if (sp.get('m')) return { id: 'tcping', q: { m: sp.get('m') }, page: here };
    if (sp.get('q') != null) { const c = Object.hasOwn(SHORT, sp.get('q').trim().toLowerCase()) ? null : Router.fromCommand(sp.get('q')); return c || { id: 'home', q: { q: sp.get('q') } }; }
    if (here) return { id: here.tool, q: { ...(here.q || {}), _p: '1' }, page: here };
    if (path && HTTP) { const c = Router.fromCommand(path); if (c) return c; }
    return { id: 'home', q: {} };
  },
  /* a share link for this tool and state, on the tool's own page */
  link(id, q = {}) {
    const qs = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== '' && v != null)).toString();
    if (!HTTP) return location.href.split('#')[0] + '#' + id + (qs ? '?' + qs : '');
    if (id === 'tcping' && q.t && !q.m && !qs.includes('&')) return location.origin + '/' + q.t;
    const p = Router.page?.tool === id ? Router.page : pageForTool(id);
    return location.origin + (p ? pagePath(p) : '/') + '#' + id + (qs ? '?' + qs : '');
  },
  set(id, q = {}) {
    const qs = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== '' && v != null)).toString();
    const h = '#' + id + (qs ? '?' + qs : '');
    try { history.replaceState(null, '', h); } catch { }
    Brand.show(id, q, true);
  },
  /* show a tool; page = the landing page it is shown as (keeps the URL, title and explainer in step) */
  show(id, q = {}, push, page) {
    const t = TOOLS.find(x => x.id === id) || TOOLS.find(x => x.id === 'home');
    if (!page || page.tool !== t.id) page = matchPage(t.id, q || {}) || pageBySlug('');
    for (const x of TOOLS) { const s = $('#t-' + x.id); if (s) s.hidden = x !== t; }
    $$('a[data-slug]').forEach(a => { if (a.dataset.slug === page.slug && a.closest('#side, .dir')) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    const changed = Router.page !== page;
    Router.page = page;
    document.title = page.title;
    if (!t._inited) { t._inited = true; $('#t-' + t.id + ' .wrap').innerHTML = t.html; t.init?.($('#t-' + t.id)); }
    const h1 = $('#h-' + t.id);
    if (h1 && page.h1) { h1.textContent = page.h1; const lead = h1.nextElementSibling; if (lead && lead.tagName === 'P') { lead.dataset.orig ??= lead.textContent; lead.textContent = page.lead || lead.dataset.orig; } }
    if (changed) renderArticle(page);
    UX.decorate(t.id);
    Brand.show(t.id, q && !q._p ? q : {});
    t.open?.(q || {});
    if (q && q.run) Stats.use(t.id);
    Router.cur = t.id;
    if (HTTP) {
      const want = pagePath(page);
      if (push) { try { history.pushState(null, '', want); } catch { location.href = want; } }
      else if (location.pathname !== want) { try { history.replaceState(null, '', want + location.search + location.hash); } catch { } }
    } else if (push) { try { history.pushState(null, '', '#' + t.id); } catch { } }
    document.documentElement.dataset.page = page.slug ? 'tool' : 'home';
    { const n = $('#side'), c = $('#side a[aria-current]'); if (n && c && n.scrollHeight > n.clientHeight) { const r = c.offsetTop - n.scrollTop; if (r < 0 || r > n.clientHeight - c.offsetHeight) n.scrollTop = c.offsetTop - n.clientHeight / 2; } }
  }
};
/* the explainer and FAQ under each tool; build.py writes the same markup into every page for search engines */
function renderArticle(p) {
  let a = $('#seo');
  if (!p.slug) { if (a) a.hidden = true; return; }
  if (!a) { a = document.createElement('article'); a.id = 'seo'; a.className = 'band seo'; a.setAttribute('role', 'region'); a.setAttribute('aria-label', 'About this tool'); $('#app').after(a); }
  a.hidden = false;
  const ln = (s, cls) => { const r = pageBySlug(s); return r ? `<a href="${pagePath(r)}" data-slug="${esc(r.slug)}"${cls ? ` class="${cls}"` : ''}>${esc(r.name)}</a>` : ''; };
  a.innerHTML = `<div class="wrap"><div class="seocols"><div><h2>About the ${esc(p.name)}</h2>${p.body}</div>${p.faq?.length ? `<div><h2>Questions</h2>${p.faq.map(([q, x]) => `<details><summary>${esc(q)}</summary><p>${x}</p></details>`).join('')}</div>` : ''}</div>${p.related?.length ? `<p class="rel"><b>Related:</b> ${p.related.map(s => ln(s, 'chip')).join(' ')}</p>` : ''}</div>`;
}
/* ---------- anonymous usage counts (GoatCounter: no cookies, no targets or inputs sent) ---------- */
const Stats = (() => {
  const queue = [], used = new Set();
  const send = v => { const gc = window.goatcounter; if (gc && gc.count) gc.count(v); else queue.push(v); };
  document.getElementById('gc')?.addEventListener('load', () => { while (queue.length) send(queue.shift()); });
  return {
    /* one count per page load: the landing page path (/, /dns-lookup/ ...) with the referring site */
    visit() { const p = Router.page; send({ path: p ? pagePath(p) : '/', title: p?.name || 'tcping' }); },
    /* one event per page per load, the first time someone actually uses the tool on it */
    use(id) {
      const p = Router.page?.tool === id ? Router.page : pageForTool(id);
      const key = p ? p.slug : id; if (used.has(key)) return; used.add(key);
      send({ path: 'tool: ' + (p?.name || id), title: p?.title || id, event: true });
    }
  };
})();
/* ---------- the "All tools" menu: opens on click or "/", filters as you type ---------- */
function initMenu() {
  const b = $('#menu-b'), m = $('#menu'), q = $('#menu-q'); if (!b || !m) return;
  const filter = () => {
    const w = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    $$('.dir li', m).forEach(li => { const p = pageBySlug(li.firstElementChild.dataset.slug); const hay = (p.name + ' ' + p.blurb + ' ' + p.title).toLowerCase(); li.hidden = !w.every(x => hay.includes(x)); });
    $$('.dir>div', m).forEach(d => d.hidden = !$$('li:not([hidden])', d).length);
  };
  const open = on => { m.hidden = !on; b.setAttribute('aria-expanded', on); if (on) { q.value = ''; filter(); q.focus(); } };
  b.addEventListener('click', () => open(m.hidden));
  q.addEventListener('input', filter);
  q.addEventListener('keydown', e => { if (e.key === 'Enter') $('.dir li:not([hidden]) a', m)?.click(); if (e.key === 'Escape') { open(false); b.focus(); } });
  document.addEventListener('keydown', e => { if (e.key === '/' && !e.target.closest('input, textarea, select, [contenteditable]')) { e.preventDefault(); open(true); } else if (e.key === 'Escape' && !m.hidden) open(false); });
  document.addEventListener('click', e => { if (!m.hidden && !e.target.closest('#menu, #menu-b')) open(false); });
  m.addEventListener('click', e => { if (e.target.closest('a[data-slug]')) open(false); });
}
function boot() {
  /* sections are filled the first time they are shown, so each page holds one tool (and one H1) */
  $('#app').innerHTML = TOOLS.map(t => `<section class="tool band" id="t-${t.id}" hidden aria-labelledby="h-${t.id}"><div class="wrap"></div></section>`).join('');
  initMenu();
  document.addEventListener('click', e => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const s = e.target.closest('a[data-slug]');
    if (s) { const p = pageBySlug(s.dataset.slug); if (!p) return; e.preventDefault(); Router.show(p.tool, { ...(p.q || {}), _p: '1' }, true, p); window.scrollTo({ top: 0 }); return; }
    const a = e.target.closest('a[data-go]'); if (!a) return;
    e.preventDefault();
    Router.show(a.dataset.go, a.dataset.q ? Object.fromEntries(new URLSearchParams(a.dataset.q)) : {}, true); window.scrollTo({ top: 0 });
  });
  /* typing, submitting, picking an option, clicking a button or dropping a file inside a tool counts as using it */
  for (const ev of ['submit', 'input', 'change', 'click', 'drop']) $('#app').addEventListener(ev, e => {
    if (ev === 'click' && !e.target.closest('button, label, [data-p], [data-r], [data-q]')) return;
    const sec = e.target.closest('section.tool'); if (sec && sec.id !== 't-home') Stats.use(sec.id.slice(2));
  }, true);
  const go = () => { const r = Router.parse(); Router.show(r.id, r.q, false, r.page); };
  window.addEventListener('hashchange', go); window.addEventListener('popstate', go);
  go();
  Stats.visit();
}
/* small util: sortable table rendering */
function sortRows(rows, key, dir) { return [...rows].sort((a, b) => { const x = a[key], y = b[key]; if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (x < y ? -1 : x > y ? 1 : 0) * dir; }); }
