/* ---------- tcping: global checks through Globalping ---------- */
{
const GP = 'https://api.globalping.io/v1/measurements';
const TYPES = [
  { id: 'tcp', label: 'TCP ping', go: 'Ping' },
  { id: 'ping', label: 'ICMP ping', go: 'Ping' },
  { id: 'http', label: 'HTTP', go: 'Fetch' },
  { id: 'dns', label: 'DNS', go: 'Resolve' },
  { id: 'mtr', label: 'MTR', go: 'Trace' },
  { id: 'traceroute', label: 'Traceroute', go: 'Trace' }
];
const PLACES = ['World', 'Europe', 'North America', 'South America', 'Asia', 'Oceania', 'Africa'];
const PH = { tcp: 'example.com:443', ping: 'example.com', http: 'https://example.com/', dns: 'example.com', mtr: 'example.com', traceroute: 'example.com' };
const S = { type: 'tcp', places: ['World'], limit: 20, sort: 'ms', dir: 1, m: null, open: new Set(), remaining: null, running: false };

tool({
  id: 'tcping', nav: 'TCP ping', title: 'Global TCP ping',
  html: `
<div class="head"><div><h1 id="h-tcping">Is it up from everywhere?</h1>
<p>TCP ping any host and port from up to 50 places at once, or run ICMP ping, HTTP, DNS, MTR and traceroute from the same probes. Every result gets a link you can share.</p></div>
<div class="legend" aria-label="Latency colour scale"><span>0 ms</span><span class="bar"></span><span>280+ ms</span><span><b class="bad">×</b> no answer</span></div></div>
<form class="cmd" id="tp-form" autocomplete="off"><input type="text" id="tp-t" aria-label="Target host and port" placeholder="example.com:443" spellcheck="false" autocapitalize="off" enterkeyhint="go"><button class="btn go" id="tp-go" type="submit">Ping</button></form>
<div class="opts">
 <div><label id="tp-type-l">Test</label><div class="seg" id="tp-type" role="group" aria-labelledby="tp-type-l"></div></div>
 <div><label id="tp-n-l">Probes</label><div class="seg" id="tp-n" role="group" aria-labelledby="tp-n-l"></div></div>
 <div id="tp-extra" class="row" style="align-items:end"></div>
</div>
<div class="opts" style="margin-top:10px">
 <div style="flex:1 1 30em"><label id="tp-from-l">From</label><div class="chips" id="tp-from" role="group" aria-labelledby="tp-from-l"></div></div>
 <div style="flex:1 1 16em"><label for="tp-custom">Or type places, comma separated</label><input type="text" id="tp-custom" placeholder="Germany, Tokyo, AS3320, aws-us-east-1" spellcheck="false"></div>
</div>
<div class="row" id="tp-recent" style="margin-top:12px"></div>
<div id="tp-out" aria-live="polite"></div>`,
  init(root) {
    $('#tp-type', root).innerHTML = TYPES.map(t => `<button type="button" data-v="${t.id}">${t.label}</button>`).join('');
    $('#tp-n', root).innerHTML = [5, 10, 20, 50].map(n => `<button type="button" data-v="${n}">${n}</button>`).join('');
    $('#tp-from', root).innerHTML = PLACES.map(p => `<button type="button" class="chip" data-v="${p}">${p}</button>`).join('');
    const saved = store.get('tp', {}); Object.assign(S, { type: saved.type || 'tcp', limit: saved.limit || 20, places: saved.places || ['World'] });
    $('#tp-type', root).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.type = b.dataset.v; sync(); });
    $('#tp-n', root).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.limit = +b.dataset.v; sync(); });
    $('#tp-from', root).addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const v = b.dataset.v;
      if (v === 'World') S.places = ['World']; else { S.places = S.places.filter(p => p !== 'World'); S.places = S.places.includes(v) ? S.places.filter(p => p !== v) : [...S.places, v]; if (!S.places.length) S.places = ['World']; }
      $('#tp-custom').value = ''; sync();
    });
    $('#tp-custom', root).addEventListener('input', () => sync(true));
    $('#tp-form', root).addEventListener('submit', e => { e.preventDefault(); run(); });
    $('#tp-recent', root).addEventListener('click', e => { const b = e.target.closest('button[data-t]'); if (!b) return; $('#tp-t').value = b.dataset.t; S.type = b.dataset.type || S.type; sync(); run(); });
    $('#tp-out', root).addEventListener('click', onOutClick);
    $('#tp-out', root).addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr.click')) { e.preventDefault(); e.target.click(); } });
    const ro = new ResizeObserver(() => S.m && drawMap()); ro.observe(root);
    sync(); renderRecent(); renderIdle();
  },
  open(q) {
    if (q.type && TYPES.some(t => t.id === q.type)) S.type = q.type;
    if (q.from) { const f = q.from.split(','); const known = f.filter(p => PLACES.includes(p)); if (known.length === f.length) { S.places = known; $('#tp-custom').value = ''; } else $('#tp-custom').value = q.from; }
    if (q.n) S.limit = Math.min(50, Math.max(1, +q.n || 20));
    if (q.t) $('#tp-t').value = q.t;
    sync();
    if (q.m) loadShared(q.m);
    else if (q.t && q.run) run();
  }
});

function sync(fromCustom) {
  $$('#tp-type button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === S.type));
  $$('#tp-n button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.v === S.limit));
  const custom = $('#tp-custom').value.trim();
  $$('#tp-from button').forEach(b => b.setAttribute('aria-pressed', !custom && S.places.includes(b.dataset.v)));
  const t = TYPES.find(x => x.id === S.type); $('#tp-go').textContent = t.go;
  $('#tp-t').placeholder = PH[S.type];
  if (!fromCustom) renderExtra();
  store.set('tp', { type: S.type, limit: S.limit, places: S.places });
}
function renderExtra() {
  const x = $('#tp-extra'), prev = readExtra();
  const sel = (id, label, opts, v) => `<div><label for="${id}">${label}</label><select id="${id}">${opts.map(o => `<option${o === v ? ' selected' : ''}>${o}</option>`).join('')}</select></div>`;
  const num = (id, label, v, min, max) => `<div style="width:7.5em"><label for="${id}">${label}</label><input type="number" id="${id}" value="${v}" min="${min}" max="${max}" inputmode="numeric"></div>`;
  let h = '';
  if (S.type === 'tcp' || S.type === 'ping') h = num('tp-pk', 'Packets', prev.packets || 3, 1, 16);
  if (S.type === 'http') h = sel('tp-meth', 'Method', ['HEAD', 'GET', 'OPTIONS'], prev.method || 'HEAD') + sel('tp-proto', 'Protocol', ['Auto from URL', 'HTTPS', 'HTTP', 'HTTP2'], prev.proto || 'Auto from URL');
  if (S.type === 'dns') h = sel('tp-q', 'Record', ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SOA', 'CAA', 'SRV', 'PTR', 'HTTPS', 'DNSKEY', 'DS'], prev.q || 'A') + `<div style="width:11em"><label for="tp-res">Resolver</label><input type="text" id="tp-res" placeholder="probe default" value="${esc(prev.res || '')}" spellcheck="false"></div>`;
  if (S.type === 'mtr' || S.type === 'traceroute') h = sel('tp-tproto', 'Protocol', ['ICMP', 'TCP', 'UDP'], prev.tproto || 'ICMP') + num('tp-port', 'Port', prev.port || 443, 1, 65535) + (S.type === 'mtr' ? num('tp-pk', 'Packets', prev.packets || 3, 1, 16) : '');
  x.innerHTML = h;
}
function readExtra() {
  const v = id => document.getElementById(id)?.value;
  return { packets: v('tp-pk'), method: v('tp-meth'), proto: v('tp-proto'), q: v('tp-q'), res: v('tp-res'), tproto: v('tp-tproto'), port: v('tp-port') };
}
/* accept host, host:port, [v6]:port, v6, URL */
function parseTarget(raw, type) {
  raw = raw.trim().replace(/^(tcping|ping|telnet|nc)\s+/i, '');
  const sp = raw.split(/\s+/); if (sp.length === 2 && /^\d+$/.test(sp[1])) raw = sp[0] + ':' + sp[1];
  let url = null;
  if (/^[a-z]+:\/\//i.test(raw)) { try { url = new URL(raw); } catch { } }
  let host = raw, port = null, path = '/', query = '', proto = null;
  if (url) { host = url.hostname.replace(/^\[|\]$/g, ''); port = url.port ? +url.port : null; path = url.pathname || '/'; query = url.search.replace(/^\?/, ''); proto = url.protocol.replace(':', '').toUpperCase(); }
  else {
    let m;
    if ((m = /^\[([0-9a-f:.]+)\](?::(\d+))?$/i.exec(raw))) { host = m[1]; port = m[2] ? +m[2] : null; }
    else if (IP.parse6(raw) != null) host = raw;
    else if ((m = /^([^:/\s]+):(\d+)(\/.*)?$/.exec(raw))) { host = m[1]; port = +m[2]; if (m[3]) path = m[3]; }
    else if ((m = /^([^/\s]+)(\/.*)$/.exec(raw))) { host = m[1]; path = m[2]; }
  }
  host = host.replace(/\.$/, '');
  if (!host || !/^[0-9a-z.:_-]+$/i.test(host)) return { err: 'That doesn’t look like a host name or IP address.' };
  if (port != null && (port < 1 || port > 65535)) return { err: 'Ports go from 1 to 65535.' };
  return { host, port, path, query, proto };
}
function buildRequest(tg) {
  const ex = readExtra(); const pk = Math.min(16, Math.max(1, +ex.packets || 3));
  const custom = $('#tp-custom').value.split(',').map(s => s.trim()).filter(Boolean);
  const places = custom.length ? custom : S.places;
  const per = Math.max(1, Math.ceil(S.limit / places.length));
  const locations = places.map(p => p === 'World' ? { magic: 'world', limit: S.limit } : { magic: p, limit: per });
  const body = { type: S.type === 'tcp' ? 'ping' : S.type, target: tg.host, locations, inProgressUpdates: true };
  let label = tg.host;
  if (S.type === 'tcp') { const port = tg.port || 443; body.measurementOptions = { protocol: 'TCP', port, packets: pk }; label = (tg.host.includes(':') ? `[${tg.host}]` : tg.host) + ':' + port; }
  if (S.type === 'ping') body.measurementOptions = { packets: pk };
  if (S.type === 'http') {
    let protocol = ex.proto && ex.proto !== 'Auto from URL' ? ex.proto : (tg.proto === 'HTTP' ? 'HTTP' : 'HTTPS');
    body.measurementOptions = { protocol, request: { method: ex.method || 'HEAD' } };
    if (tg.path && tg.path !== '/') body.measurementOptions.request.path = tg.path;
    if (tg.query) body.measurementOptions.request.query = tg.query;
    if (tg.port) body.measurementOptions.port = tg.port;
    label = (protocol === 'HTTP' ? 'http' : 'https') + '://' + tg.host + (tg.port ? ':' + tg.port : '') + (tg.path || '/');
  }
  if (S.type === 'dns') { body.measurementOptions = { query: { type: ex.q || 'A' } }; if (ex.res) body.measurementOptions.resolver = ex.res.trim(); label = tg.host + ' ' + (ex.q || 'A'); }
  if (S.type === 'mtr' || S.type === 'traceroute') { body.measurementOptions = { protocol: ex.tproto || 'ICMP' }; if (ex.tproto && ex.tproto !== 'ICMP') body.measurementOptions.port = +ex.port || 443; if (S.type === 'mtr') body.measurementOptions.packets = pk; }
  return { body, label, places };
}

async function run(reuseId, homeOnly) {
  if (S.running) return;
  const raw = $('#tp-t').value || '';
  if (!raw.trim()) { $('#tp-t').focus(); $('#tp-t').value = PH[S.type]; }
  const tg = parseTarget($('#tp-t').value, S.type);
  if (tg.err) return showErr(tg.err);
  /* Globalping wants a sign-in for tests of inner pages (from February 22, 2027): test the home page then, and say so */
  const asked = tg.path + (tg.query ? '?' + tg.query : '');
  if (homeOnly) Object.assign(tg, { path: '/', query: '' });
  const { body, label, places } = buildRequest(tg);
  if (reuseId) body.locations = reuseId;
  S.running = true; $('#tp-go').disabled = true; S.open.clear();
  S.m = { target: tg.host, type: body.type, measurementOptions: body.measurementOptions, results: [], status: 'in-progress', _label: label, _kind: S.type, _asked: homeOnly ? asked : '' };
  renderOut('Asking ' + (typeof body.locations === 'string' ? 'the same probes' : places.join(', ')) + '…');
  try {
    const r = await fetch(GP, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const rem = r.headers.get('x-ratelimit-remaining'), reset = r.headers.get('x-ratelimit-reset');
    if (rem != null) S.remaining = { rem: +rem, reset: +reset };
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (r.status === 429) throw new Error(`You have used this hour's free tests from this network. They refill in about ${Math.ceil((+reset || 3600) / 60)} minutes.`);
      if (r.status === 401 && !homeOnly && Web.isCustom(body.measurementOptions)) { S.running = false; $('#tp-go').disabled = false; return run(null, true); }
      if (reuseId && r.status === 422) { S.running = false; $('#tp-go').disabled = false; return run(); }
      const params = j?.error?.params ? Object.values(j.error.params).join(' ') : '';
      throw new Error((j?.error?.message || 'The measurement was refused') + (params ? ': ' + params : ''));
    }
    S.m.id = j.id;
    Router.set('tcping', { t: $('#tp-t').value.trim(), type: S.type === 'tcp' ? '' : S.type, m: j.id });
    addRecent($('#tp-t').value.trim(), S.type);
    await poll(j.id);
  } catch (e) { showErr(netError(e)); }
  finally { S.running = false; $('#tp-go').disabled = false; }
}
async function poll(id) {
  const t0 = Date.now();
  while (Date.now() - t0 < 90000) {
    await sleep(Date.now() - t0 < 4000 ? 400 : 900);
    const m = await getJSON(GP + '/' + id);
    S.m = Object.assign(m, { _label: S.m._label, _kind: S.m._kind, _asked: S.m._asked });
    renderOut();
    if (m.status !== 'in-progress') return;
  }
}
async function loadShared(id) {
  S.m = { results: [], status: 'in-progress', _label: '' };
  renderOut('Loading shared result…');
  try {
    const m = await getJSON(GP + '/' + encodeURIComponent(id));
    m._kind = m.type === 'ping' && m.measurementOptions?.protocol === 'TCP' ? 'tcp' : m.type;
    m._label = m._kind === 'tcp' ? m.target + ':' + m.measurementOptions.port : m.target;
    S.type = m._kind; sync();
    if (!$('#tp-t').value) $('#tp-t').value = m._kind === 'tcp' ? m._label : m.target;
    S.m = m; renderOut();
    Brand.show('tcping', again(), true);
    if (m.status === 'in-progress') await poll(id);
  } catch (e) { showErr(e.status === 404 ? 'That shared result has expired or never existed. Run the test again to get a fresh one.' : netError(e)); }
}
/* the query that repeats the test on screen, as the address-bar shortcut and copies need it */
const again = () => ({ t: S.m._kind === 'http' ? httpUrl(S.m) : S.m._kind === 'tcp' && S.m.target.includes(':') ? `[${S.m.target}]:${S.m.measurementOptions?.port || 443}` : S.m._kind === 'tcp' ? S.m.target + ':' + (S.m.measurementOptions?.port || 443) : S.m.target, type: S.m._kind });
function httpUrl(m) { const o = m.measurementOptions || {}, p = o.request?.path || '/'; return (o.protocol === 'HTTP' ? 'http' : 'https') + '://' + m.target + (o.port ? ':' + o.port : '') + p; }
function asCard() {
  const R = rows(), k = S.m._kind, done = R.filter(r => r.done), ok = done.filter(r => r.ok), GOOD = '#4FD08F', BAD = '#FF7062', SOME = '#FFB55C';
  const share = [`${ok.length} of ${R.length}`, { http: 'answered below 400', dns: 'resolved without error', mtr: 'probes reached it', traceroute: 'probes reached it' }[k] || 'probes got a reply', ok.length === R.length ? GOOD : ok.length ? SOME : BAD];
  const by = ok.filter(r => r.ms != null).sort((a, b) => a.ms - b.ms), figs = [share];
  if (k === 'dns') { const n = new Set(done.map(r => r.ans.join(' '))).size; figs.push([String(n), n === 1 ? 'answer everywhere' : 'different answers']); }
  if (by.length) figs.push([fmtMs(median(by.map(r => r.ms))), { http: 'median total time', dns: 'median lookup time' }[k] || 'median round trip'], [fmtMs(by[0].ms), 'fastest, ' + by[0].city], [fmtMs(by[by.length - 1].ms), 'slowest, ' + by[by.length - 1].city]);
  return {
    title: S.m._label || S.m.target, sub: `${TYPES.find(t => t.id === k)?.label} from ${R.length} ${R.length === 1 ? 'place' : 'places'}${new Set(R.map(r => r.continent)).size > 1 ? ' around the world' : ''}`,
    when: new Date(S.m.createdAt || Date.now()).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC',
    figs, points: R.map(r => ({ lat: r.lat, lon: r.lon, ms: r.ms, state: r.ok || (k === 'http' && r.hok) ? 'ok' : 'fail' })), short: shortFor('tcping', again())
  };
}
function showErr(msg) { $('#tp-out').innerHTML = `<div class="err" role="alert">${esc(msg)}</div>`; }

/* ---------- normalise results ---------- */
function rows() {
  const m = S.m, k = m._kind;
  return (m.results || []).map((r, i) => {
    const p = r.probe || {}, x = r.result || {};
    const o = { i, city: p.city || '', country: p.country || '', state: p.state, continent: p.continent, net: p.network || '', asn: p.asn, lat: p.latitude, lon: p.longitude, done: x.status !== 'in-progress', status: x.status, ip: x.resolvedAddress || '', raw: x.rawOutput || '' };
    o.where = o.city + (o.state && o.country === 'US' ? ', ' + o.state : '') + ', ' + o.country;
    if (k === 'tcp' || k === 'ping') { const s = x.stats || {}; o.ms = s.avg ?? null; o.min = s.min; o.max = s.max; o.loss = s.loss; o.tim = (x.timings || []).map(t => t.rtt); o.ok = o.done && s.rcv > 0; }
    if (k === 'http') { const t = x.timings || {}; o.code = x.statusCode; o.ms = t.total ?? null; o.ttfb = t.firstByte; o.tcp = t.tcp; o.tls = t.tls; o.dns = t.dns; o.tlsx = x.tls; o.ok = o.done && x.statusCode > 0 && x.statusCode < 400; o.headers = x.headers; o.hok = x.statusCode; }
    if (k === 'dns') { o.ans = (x.answers || []).map(a => a.value).sort(); o.ms = x.timings?.total ?? null; o.rcode = x.statusCodeName; o.ok = o.done && x.statusCode === 0; o.resolver = x.resolver; }
    if (k === 'mtr' || k === 'traceroute') { const hops = x.hops || []; o.hops = hops; const last = hops[hops.length - 1]; o.nh = hops.length; o.reached = !!(last && x.resolvedAddress && last.resolvedAddress === x.resolvedAddress); o.ms = last ? (last.stats?.avg ?? (last.timings || []).reduce((a, t, _, A) => a + t.rtt / A.length, 0)) || null : null; o.ok = o.done && o.reached; }
    if (o.done && !o.ok && k !== 'http') o.ms = k === 'dns' ? o.ms : null;
    if (x.status === 'failed' || x.status === 'offline') o.ok = false;
    return o;
  });
}
const median = a => { const s = a.filter(x => x != null && !isNaN(x)).sort((x, y) => x - y); if (!s.length) return null; const h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

/* ---------- rendering ---------- */
function renderOut(msg) {
  const m = S.m, k = m._kind, R = rows(), done = R.filter(r => r.done), ok = done.filter(r => r.ok);
  const fin = m.status !== 'in-progress';
  const best = [...ok].filter(r => r.ms != null).sort((a, b) => a.ms - b.ms);
  const fig = (b, s) => `<div><b>${b}</b><span>${s}</span></div>`;
  let figs = '';
  if (R.length) {
    if (k === 'tcp' || k === 'ping' || k === 'mtr' || k === 'traceroute') {
      figs += fig(`<span class="${ok.length === R.length ? 'ok' : ok.length ? 'warn' : 'bad'}">${ok.length} of ${R.length}</span>`, k === 'mtr' || k === 'traceroute' ? 'probes reached the target' : 'probes got a reply');
      figs += fig(fmtMs(median(ok.map(r => r.ms))), 'median ' + (k === 'mtr' || k === 'traceroute' ? 'last-hop latency' : 'round trip'));
      if (best.length) { figs += fig(fmtMs(best[0].ms), 'fastest, ' + esc(best[0].city)); figs += fig(fmtMs(best[best.length - 1].ms), 'slowest, ' + esc(best[best.length - 1].city)); }
      if (k !== 'tcp' && k !== 'ping') figs += fig(median(done.map(r => r.nh)) ?? '–', 'median hops');
    } else if (k === 'http') {
      figs += fig(`<span class="${ok.length === R.length ? 'ok' : ok.length ? 'warn' : 'bad'}">${ok.length} of ${R.length}</span>`, 'answered below 400');
      figs += fig(fmtMs(median(done.map(r => r.ms))), 'median total time');
      figs += fig(fmtMs(median(done.map(r => r.ttfb))), 'median time to first byte');
      const tl = done.find(r => r.tlsx?.expiresAt); if (tl) { const d = Math.floor((new Date(tl.tlsx.expiresAt) - Date.now()) / 864e5); figs += fig(`<span class="${d < 14 ? 'bad' : d < 30 ? 'warn' : ''}">${d} days</span>`, 'until the certificate expires'); }
    } else if (k === 'dns') {
      const sets = new Map(); for (const r of done) { const key = r.ans.join(' ') || '(no answer)'; sets.set(key, (sets.get(key) || 0) + 1); }
      figs += fig(`<span class="${ok.length === R.length ? 'ok' : 'warn'}">${ok.length} of ${R.length}</span>`, 'resolved without error');
      figs += fig(sets.size, sets.size === 1 ? 'answer everywhere' : 'different answers seen');
      figs += fig(fmtMs(median(done.map(r => r.ms))), 'median lookup time');
    }
    if (S.remaining) figs += fig(S.remaining.rem, 'tests left this hour');
  }
  const status = !fin ? `<span class="muted">${esc(msg || `Running · ${done.length} of ${R.length || '?'} probes done`)}</span>` : `<span class="muted">Finished ${new Date(m.updatedAt || Date.now()).toLocaleString()}</span>`;
  const actions = fin && m.id ? `<div class="row"><button class="btn small" data-act="share">Copy share link</button><button class="btn small" data-act="image">${matchMedia('(pointer:coarse)').matches ? 'Share image' : 'Copy image'}</button><button class="btn small" data-act="text">Copy as text</button><button class="btn small" data-act="again">Run again, same probes</button><button class="btn small" data-act="json">Copy JSON</button></div>` : '';
  $('#tp-out').innerHTML = `
<div class="row" style="justify-content:space-between;margin-top:22px"><h2 style="margin:0;font-family:var(--mono);font-weight:500;font-size:20px;overflow-wrap:anywhere">${esc(m._label || m.target || '')}${m.measurementOptions?.protocol === 'TCP' && k === 'tcp' ? '' : ''}</h2>${status}</div>
${m._asked ? `<p class="note">Tested the home page. The free probe network no longer tests inner pages such as <span class="mono">${esc(m._asked)}</span> without an account.</p>` : ''}
<div class="figs">${figs}</div>
<div class="fig mapbox"><svg id="tp-map" role="img" aria-label="World map of probe results"></svg></div>
<div class="row" style="justify-content:space-between;margin:14px 0 6px"><span class="note">Select a row for the raw output.</span>${actions}</div>
<div class="scroll">${table(R)}</div>`;
  drawMap();
}
function drawMap() {
  const s = $('#tp-map'); if (!s) return;
  const R = rows();
  const fin = S.m.status !== 'in-progress';
  const pts = R.map(r => ({ lat: r.lat, lon: r.lon, ms: r.ms, state: !r.done ? 'wait' : r.ok || (S.m._kind === 'http' && r.hok) ? 'ok' : 'fail', title: `${r.where} · ${r.net} · ${r.ok ? fmtMs(r.ms) : 'no answer'}` }));
  const ok = R.filter(r => r.ok && r.ms != null).sort((a, b) => a.ms - b.ms);
  const labels = fin && ok.length > 1 ? [{ ...ok[0], label: ok[0].city + ' ' + fmtMs(ok[0].ms) }, { ...ok[ok.length - 1], label: ok[ok.length - 1].city + ' ' + fmtMs(ok[ok.length - 1].ms) }] : [];
  drawWorld(s, pts, { labels, empty: 'Waiting for probes…' });
}
function table(R) {
  const k = S.m._kind;
  const cols = [['where', 'Location'], ['net', 'Network']];
  if (k === 'tcp' || k === 'ping') cols.push(['ip', 'Address', 'hide-sm'], ['ms', 'Avg', 'n'], ['min', 'Min', 'n hide-sm'], ['max', 'Max', 'n hide-sm'], ['loss', 'Loss', 'n'], ['tim', 'Replies', 'hide-sm']);
  if (k === 'http') cols.push(['code', 'Status', 'n'], ['ms', 'Total', 'n'], ['ttfb', 'First byte', 'n'], ['tcp', 'TCP', 'n hide-sm'], ['tls', 'TLS', 'n hide-sm']);
  if (k === 'dns') cols.push(['ans', 'Answer'], ['ms', 'Time', 'n'], ['rcode', 'Status']);
  if (k === 'mtr' || k === 'traceroute') cols.push(['nh', 'Hops', 'n'], ['ms', 'Last hop', 'n'], ['reached', 'Reached']);
  const sorted = sortRows(R, S.sort, S.dir);
  const cell = (r, c) => {
    const v = r[c];
    if (!r.done && !['where', 'net'].includes(c)) return '<span class="muted">…</span>';
    switch (c) {
      case 'where': return `<span class="dot" style="background:${!r.done ? 'var(--faint)' : r.ok ? latColor(r.ms) : 'var(--bad)'}"></span>${esc(r.where)}`;
      case 'net': return `${esc(r.net)} <span class="muted small">AS${esc(r.asn)}</span>`;
      case 'ip': return `<span class="mono small">${esc(v)}</span>`;
      case 'ms': case 'min': case 'max': case 'ttfb': case 'tcp': case 'tls': return r.ok || k === 'http' || k === 'dns' ? fmtMs(v) : '<span class="bad">no reply</span>';
      case 'loss': return v == null ? '–' : `<span class="${v ? 'bad' : ''}">${v}%</span>`;
      case 'tim': { const mx = Math.max(1, ...(v || [])); return `<span class="spark" aria-hidden="true">${(v || []).map(t => `<i style="height:${Math.max(3, t / mx * 18)}px;background:${latColor(t)}"></i>`).join('')}</span>`; }
      case 'code': return v ? `<span class="${v < 400 ? 'ok' : 'bad'}">${v}</span>` : '<span class="bad">failed</span>';
      case 'ans': return v && v.length ? `<span class="mono small">${v.map(esc).join('<br>')}</span>` : '<span class="muted">none</span>';
      case 'rcode': return `<span class="${v === 'NOERROR' ? 'ok' : 'bad'}">${esc(v || r.status)}</span>`;
      case 'reached': return v ? '<span class="ok">yes</span>' : '<span class="bad">no</span>';
      default: return esc(v ?? '–');
    }
  };
  let h = `<table class="stack"><thead><tr>${cols.map(([c, l, cl]) => `<th class="${cl || ''}" aria-sort="${S.sort === c ? (S.dir > 0 ? 'ascending' : 'descending') : 'none'}"><button data-sort="${c}">${l}${S.sort === c ? (S.dir > 0 ? ' ↑' : ' ↓') : ''}</button></th>`).join('')}</tr></thead><tbody>`;
  for (const r of sorted) {
    h += `<tr class="click${S.open.has(r.i) ? ' sel' : ''}" data-i="${r.i}" tabindex="0" aria-expanded="${S.open.has(r.i)}">${cols.map(([c, , cl]) => `<td class="${cl || ''}">${cell(r, c)}</td>`).join('')}</tr>`;
    if (S.open.has(r.i)) h += `<tr><td colspan="${cols.length}">${detail(r)}</td></tr>`;
  }
  return h + '</tbody></table>';
}
function detail(r) {
  const k = S.m._kind; let h = '';
  if ((k === 'mtr' || k === 'traceroute') && r.hops?.length) {
    h += `<div class="scroll"><table><thead><tr><th class="n">#</th><th>Host</th><th>ASN</th><th class="n">Loss</th><th class="n">Avg</th><th class="n">Best</th><th class="n">Worst</th></tr></thead><tbody>${r.hops.map((hp, i) => { const st = hp.stats || {}; const ts = (hp.timings || []).map(t => t.rtt).filter(x => x != null); const avg = st.avg ?? (ts.length ? ts.reduce((a, b) => a + b, 0) / ts.length : null); return `<tr><td class="n">${i + 1}</td><td class="mono small">${esc(hp.resolvedHostname && hp.resolvedHostname !== hp.resolvedAddress ? hp.resolvedHostname + ' (' + hp.resolvedAddress + ')' : hp.resolvedAddress || '*')}</td><td>${(hp.asn || []).map(a => `<a href="#lookup?q=AS${a}">AS${a}</a>`).join(' ')}</td><td class="n">${st.loss != null ? st.loss + '%' : ''}</td><td class="n">${fmtMs(avg)}</td><td class="n">${fmtMs(st.min ?? (ts.length ? Math.min(...ts) : null))}</td><td class="n">${fmtMs(st.max ?? (ts.length ? Math.max(...ts) : null))}</td></tr>`; }).join('')}</tbody></table></div>`;
  }
  if (k === 'http' && r.tlsx) h += `<p class="small">TLS ${esc(r.tlsx.protocol)} · ${esc(r.tlsx.cipherName)} · issued by ${esc(r.tlsx.issuer?.O || r.tlsx.issuer?.CN)} · valid until ${esc(new Date(r.tlsx.expiresAt).toDateString())} · ${r.tlsx.authorized ? '<span class="ok">trusted</span>' : '<span class="bad">not trusted: ' + esc(r.tlsx.error || '') + '</span>'}</p>`;
  h += `<pre>${esc(r.raw || '(no output)')}</pre><p class="small muted">Probe in ${esc(r.where)} on ${esc(r.net)} (<a href="#lookup?q=AS${esc(r.asn)}">AS${esc(r.asn)}</a>)</p>`;
  return h;
}
function onOutClick(e) {
  const sb = e.target.closest('[data-sort]');
  if (sb) { const c = sb.dataset.sort; if (S.sort === c) S.dir = -S.dir; else { S.sort = c; S.dir = 1; } renderOut(); return; }
  const a = e.target.closest('[data-act]');
  if (a) {
    const m = S.m;
    if (a.dataset.act === 'share') copy(Router.link('tcping', { m: m.id }), 'Share link copied');
    if (a.dataset.act === 'image') Brand.shareCard(asCard());
    if (a.dataset.act === 'again') run(m.id);
    if (a.dataset.act === 'json') copy(JSON.stringify(m, (k, v) => k.startsWith('_') ? undefined : v, 2), 'JSON copied');
    if (a.dataset.act === 'text') copy(asText(), 'Results copied');
    return;
  }
  if (e.target.closest('a')) return;
  const tr = e.target.closest('tr.click');
  if (tr) { const i = +tr.dataset.i; S.open.has(i) ? S.open.delete(i) : S.open.add(i); renderOut(); $(`#tp-out tr[data-i="${i}"]`)?.focus(); }
}
function asText() {
  const R = sortRows(rows(), 'ms', 1), k = S.m._kind;
  const lines = [`${S.m._label} · ${TYPES.find(t => t.id === k)?.label} from ${R.length} probes · ${new Date(S.m.createdAt || Date.now()).toUTCString()}`, ''];
  const w = Math.max(10, ...R.map(r => r.where.length));
  for (const r of R) {
    let v = r.ok ? fmtMs(r.ms) : 'no reply';
    if (k === 'tcp' || k === 'ping') v += r.loss ? `  loss ${r.loss}%` : '';
    if (k === 'http') v = (r.code || 'failed') + '  ' + fmtMs(r.ms);
    if (k === 'dns') v = (r.ans.join(', ') || r.rcode) + '  ' + fmtMs(r.ms);
    lines.push(r.where.padEnd(w + 2) + ('AS' + r.asn).padEnd(10) + v);
  }
  if (S.m.id) lines.push('', 'This result: ' + Router.link('tcping', { m: S.m.id }));
  lines.push(...Brand.sign(shortFor('tcping', again())).slice(S.m.id ? 1 : 0));
  return lines.join('\n');
}
function addRecent(t, type) {
  let r = store.get('recent', []).filter(x => !(x.t === t && x.type === type));
  r.unshift({ t, type }); r = r.slice(0, 8); store.set('recent', r); renderRecent();
}
function renderRecent() {
  const r = store.get('recent', []);
  $('#tp-recent').innerHTML = r.length ? `<span class="note">Recent</span>` + r.map(x => `<button class="chip mono" data-t="${esc(x.t)}" data-type="${esc(x.type)}">${esc(x.t)}${x.type !== 'tcp' ? ' · ' + esc(x.type) : ''}</button>`).join('') : '';
}
function renderIdle() {
  if (S.m) return;
  const ex = [['tcp', 'one.one.one.one:443'], ['tcp', 'smtp.gmail.com:587'], ['http', 'https://example.com/'], ['dns', 'example.com'], ['mtr', '8.8.8.8']];
  $('#tp-out').innerHTML = `<div class="fig mapbox" style="margin-top:22px"><svg id="tp-map0" role="img" aria-label="World map"></svg></div>
<div class="row" style="margin-top:12px"><span class="note">Try</span>${ex.map(([t, v]) => `<button class="chip mono" data-t="${v}" data-type="${t}">${v}${t !== 'tcp' ? ' · ' + t : ''}</button>`).join('')}</div>
<p class="note" style="margin-top:14px">Tip: put the target in the address, like <code>${esc(location.protocol.startsWith('http') ? location.host : 'tcping.example')}/example.com:443</code>, and the test starts on load. Tests run on <a href="https://globalping.io" rel="noopener">Globalping</a>, a free community network of probes in homes and data centres.</p>`;
  $('#tp-out').querySelector('.row').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); $('#tp-t').value = b.dataset.t; S.type = b.dataset.type; sync(); run(); });
  const s = $('#tp-map0'); const ro = new ResizeObserver(() => drawWorld(s, [])); ro.observe(s);
}
}
