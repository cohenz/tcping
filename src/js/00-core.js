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
/* latency colour scale: 0 ms blue -> 60 teal -> 150 yellow -> 300+ red */
function latColor(ms) {
  if (ms == null || isNaN(ms)) return 'var(--bad)';
  const stops = [[0, [59, 79, 216]], [40, [79, 193, 198]], [130, [247, 228, 99]], [280, [232, 69, 44]]];
  if (ms >= 280) return 'rgb(232,69,44)';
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
  let g = '<g fill="#22336e">';
  for (let y = 0; y < WORLD.H; y++) for (let x = 0; x < WORLD.W; x++) if (WORLD.bits[y * WORLD.W + x]) g += `<circle cx="${((x + .5) * cw).toFixed(1)}" cy="${((y + .5) * ch).toFixed(1)}" r="${r.toFixed(2)}"/>`;
  g += '</g>';
  const pr = Math.max(4, Math.min(8, W / 110));
  const pts = [...points].sort((a, b) => (b.ms ?? 1e9) - (a.ms ?? 1e9));
  for (const p of pts) {
    if (p.lat == null) continue;
    const cx = X(p.lon).toFixed(1), cy = Y(Math.max(WORLD.bot, Math.min(WORLD.top, p.lat))).toFixed(1);
    if (p.state === 'wait') g += `<circle cx="${cx}" cy="${cy}" r="${pr}" fill="none" stroke="#a3afdc" stroke-width="1.5"/><circle class="pulse" cx="${cx}" cy="${cy}" r="4" fill="none" stroke="#a3afdc"/>`;
    else if (p.state === 'fail') g += `<g stroke="#ff6a52" stroke-width="2.5" stroke-linecap="round"><path d="M${cx - pr} ${cy - pr}L${+cx + pr} ${+cy + pr}M${+cx + pr} ${cy - pr}L${cx - pr} ${+cy + pr}"/></g>`;
    else g += `<circle cx="${cx}" cy="${cy}" r="${pr}" fill="${latColor(p.ms)}" stroke="#0b1433" stroke-width="1.5"><title>${esc(p.title || '')}</title></circle>`;
  }
  if (opts.labels && W > 520) {
    for (const p of opts.labels) { if (p.lat == null) continue; const cx = X(p.lon), cy = Y(p.lat), right = cx < W * .75; g += `<text x="${cx + (right ? pr + 5 : -pr - 5)}" y="${cy + 4}" text-anchor="${right ? 'start' : 'end'}" font-weight="700">${esc(p.label)}</text>`; }
  }
  if (!points.length && opts.empty) g += `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#a3afdc" style="font-size:15px">${esc(opts.empty)}</text>`;
  svg.innerHTML = g;
}

/* ---------- router & tool registry ---------- */
const TOOLS = [];
function tool(def) { TOOLS.push(def); }
const Router = {
  cur: null,
  /* "URL as a command": /example.com:443, /AS13335, /10.0.0.0/22, /8.8.8.8, /example.com */
  fromCommand(cmd) {
    cmd = decodeURIComponent(cmd).trim().replace(/^\/+|\/+$/g, '');
    if (!cmd || /^index\.html?$/i.test(cmd) || /^404\.html?$/i.test(cmd)) return null;
    if (/^AS\d+(\s*[,+& ]\s*AS?\d+)?$/i.test(cmd)) return { id: 'lookup', q: { q: cmd.replace(/[+&,]/g, ' ') } };
    if (/^[0-9a-f:.]+\/\d{1,3}$/i.test(cmd) && IP.cidr(cmd)) return { id: 'subnet', q: { q: cmd } };
    if (IP.parse(cmd)) return { id: 'lookup', q: { q: cmd } };
    if (/^\[?[0-9a-z.:-]+\]?(:\d{1,5})?$/i.test(cmd) && /[a-z0-9]\.[a-z]{2,}|\]/i.test(cmd)) return { id: 'tcping', q: { t: cmd, run: '1' } };
    if (/^[0-9.]+:\d{1,5}$/.test(cmd)) return { id: 'tcping', q: { t: cmd, run: '1' } };
    return null;
  },
  parse() {
    const h = location.hash.replace(/^#\/?/, '');
    if (h) {
      const [id, qs] = h.split('?');
      if (TOOLS.some(t => t.id === id)) return { id, q: Object.fromEntries(new URLSearchParams(qs || '')) };
      const c = Router.fromCommand(h); if (c) return c;
    }
    const sp = new URLSearchParams(location.search);
    if (sp.get('m')) return { id: 'tcping', q: { m: sp.get('m') } };
    const path = location.pathname.split('/').filter(Boolean);
    if (path.length && location.protocol.startsWith('http')) { const c = Router.fromCommand(path.join('/')); if (c) return c; }
    return { id: 'tcping', q: {} };
  },
  link(id, q = {}) {
    const qs = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== '' && v != null)).toString();
    const base = location.protocol.startsWith('http') ? location.origin + location.pathname.replace(/[^/]*$/, '') : location.href.split('#')[0];
    if (id === 'tcping' && q.t && !q.m && location.protocol.startsWith('http') && !qs.includes('&')) return base + '#' + q.t;
    return base.split('?')[0] + '#' + id + (qs ? '?' + qs : '');
  },
  set(id, q = {}) {
    const qs = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== '' && v != null)).toString();
    const h = '#' + id + (qs ? '?' + qs : '');
    try { history.replaceState(null, '', h); } catch { }
  },
  show(id, q = {}, push) {
    const t = TOOLS.find(x => x.id === id) || TOOLS[0];
    for (const x of TOOLS) { const s = $('#t-' + x.id); if (s) s.hidden = x !== t; }
    $$('#nav a').forEach(a => { if (a.dataset.go === t.id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    document.title = (t.title ? t.title + ' · ' : '') + 'tcping';
    if (!t._inited) { t._inited = true; t.init?.($('#t-' + t.id)); }
    t.open?.(q || {});
    if (q && q.run) Stats.use(t.id);
    Router.cur = t.id;
    if (push) { try { history.pushState(null, '', '#' + t.id); } catch { location.hash = t.id; } }
    const a = $(`#nav a[data-go="${t.id}"]`); a?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
};
/* ---------- anonymous usage counts (GoatCounter: no cookies, no targets or inputs sent) ---------- */
const Stats = (() => {
  const queue = [], used = new Set();
  const send = v => { const gc = window.goatcounter; if (gc && gc.count) gc.count(v); else queue.push(v); };
  document.getElementById('gc')?.addEventListener('load', () => { while (queue.length) send(queue.shift()); });
  return {
    /* one count per page load: shows as "/" (visits) with the referring site */
    visit() { send({ path: '/', title: 'tcping' }); },
    /* one event per tool per page load, the first time someone actually uses it */
    use(id) {
      if (used.has(id)) return; used.add(id);
      const t = TOOLS.find(x => x.id === id);
      send({ path: 'tool: ' + (t?.nav || id), title: t?.title || id, event: true });
    }
  };
})();
function boot() {
  $('#app').innerHTML = TOOLS.map(t => `<section class="tool band" id="t-${t.id}" hidden aria-labelledby="h-${t.id}"><div class="wrap">${t.html}</div></section>`).join('');
  $('#nav').innerHTML = TOOLS.filter(t => t.nav).map(t => `<a href="#${t.id}" data-go="${t.id}">${esc(t.nav)}</a>`).join('');
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-go]'); if (!a) return;
    e.preventDefault(); const id = a.dataset.go === 'home' ? 'tcping' : a.dataset.go;
    Router.show(id, a.dataset.q ? Object.fromEntries(new URLSearchParams(a.dataset.q)) : {}, true); window.scrollTo({ top: 0 });
  });
  /* typing, submitting, picking an option, clicking a button or dropping a file inside a tool counts as using it */
  for (const ev of ['submit', 'input', 'change', 'click', 'drop']) $('#app').addEventListener(ev, e => {
    if (ev === 'click' && !e.target.closest('button, label, [data-p], [data-r], [data-q]')) return;
    const sec = e.target.closest('section.tool'); if (sec) Stats.use(sec.id.slice(2));
  }, true);
  Stats.visit();
  const go = () => { const r = Router.parse(); Router.show(r.id, r.q); };
  window.addEventListener('hashchange', go); window.addEventListener('popstate', go);
  go();
}
/* small util: sortable table rendering */
function sortRows(rows, key, dir) { return [...rows].sort((a, b) => { const x = a[key], y = b[key]; if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (x < y ? -1 : x > y ? 1 : 0) * dir; }); }
