/* ---------- home: one box that understands what you type, and every tool by category ---------- */
{
/* what to offer for each kind of input: [page slug, query for the tool] (first one runs on Enter) */
function suggest(raw) {
  const v = raw.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, s => /^\/\d{1,3}$/.test(s) ? s : '');
  if (!v) return [];
  if (/^AS\s?\d+(\s+AS?\s?\d+)?$/i.test(v)) return [['asn-lookup', { q: v, run: 1 }]];
  if (/^([0-9a-f]{2}[:-]){2,5}[0-9a-f]{2}$|^([0-9a-f]{4}\.){1,2}[0-9a-f]{4}$|^[0-9a-f]{6,12}$/i.test(v) && !/^\d+$/.test(v)) return [['mac-address-lookup', { q: v, run: 1 }]];
  if (/\/\d{1,3}$/.test(v) && IP.cidr(v)) return [['subnet-calculator', { q: v }], ['ip-lookup', { q: v, run: 1 }], ['cidr-aggregator', {}]];
  const ip = IP.parse(v);
  if (ip) {
    const s = IP.fmt(ip.v, ip.n);
    return [['ip-lookup', { q: s, run: 1 }], ['ping', { t: s, type: 'ping', run: 1 }], ['traceroute', { t: s, type: 'traceroute', run: 1 }], ['reverse-dns-lookup', { q: s, t: 'PTR', run: 1 }], ['port-checker', { t: s }]];
  }
  const hp = /^([a-z0-9.-]+\.[a-z]{2,}|\[[0-9a-f:]+\]|[0-9.]+):(\d{1,5})$/i.exec(v);
  if (hp) return [['tcp-ping', { t: v, type: 'tcp', run: 1 }], ['port-checker', { t: v, run: 1 }]];
  if (/^[a-z0-9_-]+(\.[a-z0-9_-]+)*\.[a-z]{2,}\.?$/i.test(v) || /^xn--/i.test(v)) {
    const d = v.replace(/\.$/, '');
    return [['is-it-down', { t: d, type: 'http', run: 1 }], ['dns-lookup', { q: d, run: 1 }], ['dns-propagation-checker', { t: d, type: 'dns', run: 1 }], ['tcp-ping', { t: d, type: 'tcp', run: 1 }], ['mx-lookup', { q: d, k: 'mx', run: 1 }], ['spf-checker', { q: d, k: 'spf', run: 1 }], ['ssl-checker', { t: d, type: 'http', run: 1 }], ['traceroute', { t: d, type: 'traceroute', run: 1 }]];
  }
  /* words: find tools by name */
  const w = v.toLowerCase().split(/\s+/);
  return PAGES.filter(p => p.slug && w.every(x => (p.name + ' ' + p.blurb + ' ' + p.title).toLowerCase().includes(x))).slice(0, 8).map(p => [p.slug, {}]);
}
homeSuggest = suggest;
let sugg = [];
function render() {
  sugg = suggest($('#hm-q').value).filter(([s]) => pageBySlug(s) && TOOLS.some(t => t.id === pageBySlug(s).tool));
  $('#hm-s').innerHTML = sugg.length ? sugg.map(([s], i) => `<button type="button" class="chip${i ? '' : ' first'}" data-i="${i}">${esc(pageBySlug(s).name)}</button>`).join('') : ($('#hm-q').value.trim() ? '<span class="note">Try a domain, host:port, IP, AS number, subnet or MAC address, or a tool name.</span>' : '');
}
function goTo(i) {
  const x = sugg[i]; if (!x) return;
  const p = pageBySlug(x[0]);
  const q = Object.fromEntries(Object.entries({ ...(p.q || {}), ...x[1] }).map(([k, v]) => [k, String(v)]));
  if (!x[1].run && !Object.keys(x[1]).length) q._p = '1';
  Router.show(p.tool, q, true, p); window.scrollTo({ top: 0 });
}
tool({
  id: 'home', title: 'tcping',
  html: `
<div class="hero"><h1 id="h-home">Every network tool you need, free</h1>
<p>Type a domain, IP, ASN or subnet and press Enter, or pick a tool. No sign-up, no ads, and the calculators never send your data anywhere.</p>
<form class="cmd" id="hm-form" autocomplete="off" role="search" toolname="tcping_search" tooldescription="Open the right tcping network tool for a domain, IP address, host:port, AS number, subnet, MAC address or tool name, and start it."><input type="text" id="hm-q" name="q" toolparamdescription="A domain (example.com), IP, host:port, AS number (AS13335), subnet (10.0.0.0/22), MAC address or tool name" aria-label="Domain, IP, host:port, AS number, subnet, MAC address or tool name" placeholder="example.com, 8.8.8.8, AS13335, 10.0.0.0/22…" spellcheck="false" autocapitalize="off" enterkeyhint="go"><button class="btn go" type="submit">Go</button></form>
<div class="chips" id="hm-s" aria-live="polite" style="margin-top:12px;min-height:34px"></div></div>
<div class="homecats" id="hm-cats"></div>`,
  init(root) {
    $('#hm-cats', root).innerHTML = CATS.map(([id, name]) => `<section><h2>${esc(name)}</h2><div class="tiles">${PAGES.filter(p => p.cat === id).map(p => `<a href="${pagePath(p)}" data-slug="${esc(p.slug)}"><b>${esc(p.name)}</b><span>${esc(p.blurb)}</span></a>`).join('')}</div></section>`).join('');
    $('#hm-q', root).addEventListener('input', render);
    $('#hm-form', root).addEventListener('submit', e => { e.preventDefault(); render(); if (sugg.length) { Stats.use('home'); goTo(0); } });
    $('#hm-s', root).addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) { Stats.use('home'); goTo(+b.dataset.i); } });
  },
  open(q) { if (q.q) { $('#hm-q').value = q.q; render(); } setTimeout(() => { if (Router.cur === 'home' && matchMedia('(pointer:fine)').matches) $('#hm-q').focus({ preventScroll: true }); }, 0); }
});
}
