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
    return [['is-it-down', { t: d, type: 'http', run: 1 }], ['website-speed-test', { q: d, run: 1 }], ['ai-readiness-checker', { q: d, run: 1 }], ['dns-lookup', { q: d, run: 1 }], ['dns-propagation-checker', { t: d, type: 'dns', run: 1 }], ['tcp-ping', { t: d, type: 'tcp', run: 1 }], ['mx-lookup', { q: d, k: 'mx', run: 1 }], ['spf-checker', { q: d, k: 'spf', run: 1 }], ['ssl-checker', { t: d, type: 'http', run: 1 }], ['traceroute', { t: d, type: 'traceroute', run: 1 }]];
  }
  /* words: find tools by name */
  const w = v.toLowerCase().split(/\s+/);
  return PAGES.filter(p => p.slug && w.every(x => (p.name + ' ' + p.blurb + ' ' + p.title).toLowerCase().includes(x))).slice(0, 8).map(p => [p.slug, {}]);
}
homeSuggest = suggest;
let sugg = [];
function render() {
  sugg = suggest($('#hm-q').value).filter(([s]) => pageBySlug(s) && TOOLS.some(t => t.id === pageBySlug(s).tool));
  const hit = new Set(sugg.map(([s]) => s)), b = $('#hm-cats');
  if (b) { b.classList.toggle('filt', hit.size > 0); $$('.tile', b).forEach(a => a.classList.toggle('hit', hit.has(a.dataset.slug))); }
  $('#hm-s').innerHTML = sugg.length ? sugg.map(([s], i) => `<button type="button" class="chip${i ? '' : ' first'}" data-i="${i}">${esc(pageBySlug(s).name)}</button>`).join('') : ($('#hm-q').value.trim() ? '<span class="note">Try a domain, host:port, IP, AS number, subnet or MAC address, or a tool name.</span>' : '');
}
function goTo(i) {
  const x = sugg[i]; if (!x) return;
  const p = pageBySlug(x[0]);
  const q = Object.fromEntries(Object.entries({ ...(p.q || {}), ...x[1] }).map(([k, v]) => [k, String(v)]));
  if (!x[1].run && !Object.keys(x[1]).length) q._p = '1';
  Router.show(p.tool, q, true, p); window.scrollTo({ top: 0 });
}
/* the board: like a real toolbox drawer; Website checks and DNS & email are wide (two columns of tiles),
   IP & routing and Configs & captures share a column so every tool fits on one desktop screen */
const BOARD = [['reach'], ['web', 'dns'], ['ip', 'files'], ['calc']];
const tile = p => `<a class="tile" href="${pagePath(p)}" data-slug="${esc(p.slug)}" title="${esc(p.blurb)}">${icon(p.slug)}<span>${esc(p.name)}</span><i class="k k-${p.kind}">${esc((KINDS.find(k => k[0] === p.kind) || [, ''])[1])}</i></a>`;
const drawer = id => { const [, name] = CATS.find(c => c[0] === id); const ps = PAGES.filter(p => p.cat === id); return `<section class="drawer c-${id}${id === 'dns' || id === 'web' ? ' wide' : ''}"><h2>${icon('cat:' + id)}<span>${esc(name)}</span><small>${ps.length}</small></h2><div class="tiles">${ps.map(tile).join('')}</div></section>`; };
tool({
  id: 'home', title: 'tcping',
  html: `
<div class="hm">
<div class="hm-intro"><h1 id="h-home">Every network tool, one click away</h1>
<p>Free tools for website speed, ping, DNS, email, IP and subnets.</p>
<form class="cmd hm-cmd" id="hm-form" autocomplete="off" role="search" toolname="tcping_search" tooldescription="Open the right tcping network tool for a domain, IP address, host:port, AS number, subnet, MAC address or tool name, and start it."><input type="text" id="hm-q" name="q" toolparamdescription="A domain (example.com), IP, host:port, AS number (AS13335), subnet (10.0.0.0/22), MAC address or tool name" aria-label="Domain, IP, host:port, AS number, subnet, MAC address or tool name" placeholder="example.com, 8.8.8.8, AS13335…" spellcheck="false" autocapitalize="off" enterkeyhint="go"><button class="btn go" type="submit">Go</button></form>
<div class="chips" id="hm-s" aria-live="polite"></div>
<p class="hm-tip">Got a host, IP or AS number? Put <b class="mono">tcping.com/</b> in front of it in the address bar: <a class="mono" href="/example.com:443">tcping.com/example.com:443</a></p>
<ul class="kinds" aria-label="What the labels mean">${KINDS.map(([k, l, d]) => `<li><i class="k k-${k}">${esc(l)}</i><span>${esc(d)}</span></li>`).join('')}</ul></div>
<div class="board" id="hm-cats"></div>
</div>`,
  init(root) {
    $('#hm-cats', root).innerHTML = BOARD.map(col => `<div class="col${col.includes('dns') ? ' wide' : ''}">${col.map(drawer).join('')}</div>`).join('');
    $('#hm-q', root).addEventListener('input', render);
    $('#hm-form', root).addEventListener('submit', e => { e.preventDefault(); render(); if (sugg.length) { Stats.use('home'); goTo(0); } });
    $('#hm-s', root).addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) { Stats.use('home'); goTo(+b.dataset.i); } });
  },
  open(q) {
    const lead = $('#h-home')?.nextElementSibling; if (lead) lead.textContent = lead.textContent.replace('{N}', PAGES.filter(p => p.slug).length);
    if (q.q) { $('#hm-q').value = q.q; render(); }
    setTimeout(() => { if (Router.cur === 'home' && matchMedia('(pointer:fine)').matches) $('#hm-q').focus({ preventScroll: true }); }, 0);
  }
});
}
