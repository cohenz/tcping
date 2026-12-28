/* ---------- website speed test: Google's page test plus 12 probes worldwide, to say which part is slow ---------- */
{
const PARTS = [['dns', 'DNS'], ['network', 'Network'], ['server', 'Server']];
/* plain words for the Lighthouse findings people meet most; anything else keeps Google's own title */
const PLAIN = {
  'render-blocking-insight': ['Stop files from blocking the first view', 'Load scripts with “defer” and put only the styles needed for the first screen in the page.'],
  'image-delivery-insight': ['Make images smaller', 'Save them as WebP or AVIF, at the size they are shown.'],
  'cache-insight': ['Let browsers keep files longer', 'Send a long Cache-Control time for images, styles and scripts, so return visits are faster.'],
  'document-latency-insight': ['Send the page itself faster', 'Remove redirects, speed up the server and turn on compression.'],
  'server-response-time': ['Make the server answer sooner', 'Turn on page caching, or move to faster hosting.'],
  'redirects': ['Remove redirects', 'Link straight to the final address.'],
  'unused-javascript': ['Remove JavaScript nobody uses', 'Drop plugins and tags you no longer need, and load the rest only where it is used.'],
  'unused-css-rules': ['Remove styles nobody uses', 'Themes and page builders often load styles for features you don’t have.'],
  'unminified-javascript': ['Minify JavaScript', 'A caching plugin or build step can do this.'],
  'unminified-css': ['Minify CSS', 'A caching plugin or build step can do this.'],
  'legacy-javascript-insight': ['Skip code for old browsers', 'Ship modern JavaScript without extra polyfills.'],
  'duplicated-javascript-insight': ['Load each library once', 'The same JavaScript library is included more than once.'],
  'lcp-discovery-insight': ['Load the main image first', 'Don’t lazy-load it, and give it fetchpriority="high".'],
  'cls-culprits-insight': ['Stop the page from jumping', 'Give images, ads and embeds a fixed size before they load.'],
  'unsized-images': ['Give images a width and height', 'It keeps the text from jumping while they load.'],
  'font-display-insight': ['Show text while fonts load', 'Add font-display: swap to your web fonts.'],
  'third-parties-insight': ['Cut down on outside scripts', 'Chat boxes, ads and trackers all take time.'],
  'dom-size-insight': ['Simplify the page', 'It has a very large number of elements.'],
  'mainthread-work-breakdown': ['Give the browser less work', 'Long scripts and complex layouts keep the page from responding.'],
  'bootup-time': ['Run less JavaScript', 'The browser spends too long running scripts.'],
  'long-tasks': ['Break up long scripts', 'While a long script runs, taps and clicks do nothing.'],
  'total-byte-weight': ['Send less data', 'The page is heavy, which hurts most on phones.'],
  'modern-http-insight': ['Use HTTP/2 or HTTP/3', 'Most hosts and CDNs offer it as a setting.'],
  'viewport-insight': ['Set a mobile viewport', 'Without it, taps on phones respond late.']
};
const S = { url: null, how: 'mobile', w: null, werr: '', pg: {}, perr: {}, hist: {}, seq: 0 };

tool({
  id: 'speed', title: 'Website speed test',
  html: `
<div class="head"><div><h1 id="h-speed">Website speed test</h1><p></p></div></div>
<form class="cmd" id="sp-form" autocomplete="off"><input type="text" id="sp-q" aria-label="Web address" placeholder="example.com" spellcheck="false" autocapitalize="off" inputmode="url" enterkeyhint="go"><button class="btn go" id="sp-go" type="submit">Test speed</button></form>
<div class="opts"><div><label id="sp-how-l">Test the page as</label><div class="seg" id="sp-how" role="group" aria-labelledby="sp-how-l"><button type="button" data-v="mobile">Phone</button><button type="button" data-v="desktop">Computer</button></div></div></div>
<div id="sp-out"></div>`,
  init(root) {
    $('#sp-form', root).addEventListener('submit', e => { e.preventDefault(); run(true); });
    $('#sp-how', root).addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.dataset.v === S.how) return; S.how = b.dataset.v; sync(); if (S.url) { state(); testPage(S.seq); render(); } });
    $('#sp-out', root).addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) act(b.dataset.act); });
    sync(); idle();
  },
  open(q) {
    if (q.how === 'desktop' || q.how === 'mobile') { S.how = q.how; sync(); }
    if (q.q) $('#sp-q').value = q.q;
    if (q.run && q.q) run();
  }
});
const sync = () => $$('#sp-how button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === S.how));
const state = () => Router.set('speed', { q: short(S.url), how: S.how === 'desktop' ? 'desktop' : '', run: '1' });
/* https://example.com/ reads as example.com */
const short = u => (u.protocol === 'https:' ? '' : 'http://') + u.host + (u.pathname === '/' && !u.search ? '' : u.pathname + u.search);
function idle() {
  $('#sp-out').innerHTML = `<div class="where4 idle">${[['dns', 'DNS', 'Is the name slow to look up?'], ['network', 'Network', 'Are visitors too far away?'], ['server', 'Server', 'Is the hosting slow to answer?'], ['page', 'Page', 'Is the page itself too heavy?']].map(([id, n, t]) => `<div class="stage s-${id}"><h3><i></i>${n}</h3><p>${t}</p></div>`).join('')}</div>`;
}
async function run(fresh) {
  const p = Web.parse($('#sp-q').value);
  if (p.err) { S.url = null; S.seq++; $('#sp-out').innerHTML = `<div class="err" role="alert">${esc(p.err)}</div>`; return; }
  /* pressing the button again on the same address means "test again" */
  if (fresh && S.url?.href === p.url.href) Web.forget(p.url.href);
  Object.assign(S, { url: p.url, w: null, werr: '', pg: {}, perr: {}, hist: {} }); const my = ++S.seq;
  state(); render();
  testPage(my);
  try { const w = await Web.world(p.url, m => { if (my === S.seq) { S.w = { rows: Web.rows(m), partial: true }; render(); } }); if (my === S.seq) S.w = w; }
  catch (e) { if (my === S.seq) S.werr = netError(e); }
  if (my === S.seq) render();
}
async function testPage(my) {
  const how = S.how, url = S.url; if (S.pg[how]) return;
  delete S.perr[how];
  try {
    const pg = await Web.page(url, how); if (my !== S.seq) return;
    S.pg[how] = pg; render();
    if (pg.field?.metrics) { const h = await Web.history(pg.field.id || pg.final, how, !!pg.field.origin_fallback).catch(() => null); if (my === S.seq && h) { S.hist[how] = h; render(); } }
  } catch (e) { if (my === S.seq) { S.perr[how] = netError(e); render(); } }
}

/* ---------- drawing ---------- */
const wReady = () => S.w && !S.w.partial;
function render() {
  const pg = S.pg[S.how], perr = S.perr[S.how], wd = wReady() || !!S.werr, pd = !!(pg || perr), d = Web.diagnose(wReady() ? S.w : null, pg, S.how);
  const open = $('#sp-out details[data-k=table]')?.open;
  $('#sp-out').innerHTML = `
<div class="row between" style="margin-top:22px"><h2 class="target">${esc(short(S.url))}</h2>${wd && pd ? actions() : ''}</div>
${verdict(d, wd, pd)}
${stages(d, wd, pd)}
${S.werr ? `<div class="err" role="alert">Worldwide test: ${esc(S.werr)}</div>` : ''}${perr ? `<div class="err" role="alert">${esc(perr)}${wReady() ? ' The worldwide results on this page are complete without it.' : ''}</div>` : ''}
${S.w ? cities() : ''}
${pg ? pageReport(pg) + field(pg) : ''}
${wd && pd ? `<p class="next">Fast is half of it. <a href="/ai-readiness-checker/#ready?q=${encodeURIComponent(short(S.url))}&run=1" data-go="ready" data-q="q=${encodeURIComponent(short(S.url))}&run=1">Can Google and AI assistants read this page?</a></p>` : ''}`;
  if (open) $('#sp-out details[data-k=table]').open = true;
  if (pg && S.hist[S.how]) trends(S.hist[S.how]);
}
const actions = () => `<div class="row"><button class="btn small" data-act="share">Copy share link</button><button class="btn small" data-act="image">${matchMedia('(pointer:coarse)').matches ? 'Share image' : 'Copy image'}</button><button class="btn small" data-act="text">Copy as text</button></div>`;
function verdict(d, wd, pd) {
  const wait = !wd && !pd ? 'Testing from 12 cities, while Google loads the page…' : !pd ? `The worldwide part is done. Google is still loading the page on a test ${S.how === 'desktop' ? 'computer' : 'phone'}, which usually takes 15 to 40 seconds.` : !wd ? 'The page test is done. Still timing it from 12 cities…' : '';
  if (!wd || !pd) return `<div class="where" role="status"><h3>Where is the time going?</h3><p>${wait}</p></div>`;
  if (!d.stages.length) return '';
  const cut = d.stages.length < 4 ? `<p class="note">Based on ${d.stages.length === 1 ? 'the page test' : 'the worldwide test'} only.</p>` : '';
  return `<div class="where done" role="status"><h3>${d.top ? 'What’s slowing it down?' : 'Where is the time going?'}</h3><b class="big">${esc(d.title)}</b><p>${esc(d.text)}</p>${d.top ? `<p><b>What to do:</b> ${esc(d.top.id === 'page' && S.pg[S.how] && findings(S.pg[S.how])[0]?.title.replace(/\.?$/, '. The full list is below.') || d.top.fix)}</p>` : ''}${cut}</div>`;
}
function stages(d, wd, pd) {
  const by = Object.fromEntries(d.stages.map(s => [s.id, s]));
  return `<div class="where4">${[...PARTS, ['page', 'Page']].map(([id, n]) => {
    const s = by[id], done = id === 'page' ? pd : wd;
    if (!s) return `<div class="stage s-${id}"><h3><i></i>${n}</h3><p>${done ? 'No result' : 'Testing…'}</p></div>`;
    const [cls, label] = Web.GRADE[s.grade];
    return `<div class="stage s-${id}${wd && pd && d.top === s ? ' culprit' : ''}"><h3><i></i>${n}<span class="pill ${cls}">${label}</span></h3><b>${esc(s.value)}</b><p>${esc(s.what)}</p><p class="small">${esc(s.say)}</p></div>`;
  }).join('')}</div>`;
}
/* one stacked bar per city: the wait before the page starts to arrive */
function cities() {
  const all = S.w.rows, R = all.filter(r => r.ok).sort((a, b) => a.first - b.first), max = Math.max(...R.map(r => r.first), 1), bad = all.filter(r => r.done && !r.ok), left = all.filter(r => !r.done).length;
  const codes = R.filter(r => r.code >= 400), notes = [];
  if (bad.length && wReady()) notes.push(`<span class="bad">No answer from ${esc(bad.map(r => r.where).join('; '))}.</span>`);
  if (codes.length && wReady()) notes.push(`${codes.length} of ${R.length} cities got an error page (${esc([...new Set(codes.map(r => r.code))].join(', '))}). The site may be blocking automated visits, so real visitors can see something else.`);
  if (S.w.homeOnly) notes.push(`The worldwide test timed ${S.w.hops.length ? 'the redirect' : 'the home page'}, because the free probe network limits tests of inner pages. The page test covers the exact address.`);
  if (S.w.hops?.length) notes.push(`Visitors are first sent from <span class="mono">${esc(S.w.hops[0].from)}</span> to <span class="mono">${esc(S.w.hops[S.w.hops.length - 1].to)}</span>. That detour costs about ${Web.secs(S.w.hops.reduce((a, h) => a + (h.ms || 0), 0))}${S.w.homeOnly ? '' : ' and is not in the bars'}.`);
  return `<section class="sec"><div class="row between"><h2>The wait before anything arrives, city by city</h2>
<div class="keys">${PARTS.map(([id, n]) => `<span class="s-${id}"><i></i>${n}</span>`).join('')}</div></div>
${R.length ? `<div class="bars">${R.map(r => `<div class="bar" title="${esc(r.where)}: DNS ${Web.secs(r.dns)}, network ${Web.secs(r.network)}, server ${Web.secs(r.server)}"><span>${esc(r.where)}</span><div>${PARTS.map(([id]) => `<i class="s-${id}" style="width:${(r[id] / max * 100).toFixed(2)}%"></i>`).join('')}</div><b>${Web.secs(r.first)}</b></div>`).join('')}</div>` : `<p class="muted">${left ? 'Waiting for the first city…' : 'No city could load this site.'}</p>`}
${notes.map(n => `<p class="note">${n}</p>`).join('')}
${wReady() && R.length ? `<details data-k="table"><summary>Show the numbers</summary><div class="scroll"><table><thead><tr><th>City</th><th class="n">Status</th><th class="n">DNS</th><th class="n">Network</th><th class="n">Server</th><th class="n">First byte</th></tr></thead><tbody>${R.map(r => `<tr><td>${esc(r.where)}</td><td class="n">${r.code}</td><td class="n">${Web.secs(r.dns)}</td><td class="n">${Web.secs(r.network)}</td><td class="n">${Web.secs(r.server)}</td><td class="n">${Web.secs(r.first)}</td></tr>`).join('')}</tbody></table></div><p class="note">Network here is every round trip needed to connect, secure the connection and ask for the page. Measured by <a href="https://globalping.io" rel="noopener">Globalping</a> probes.</p></details>` : ''}</section>`;
}
const cls = s => s == null ? '' : s >= .9 ? 'ok' : s >= .5 ? 'warn' : 'bad';
function findings(pg) {
  /* byte savings only make sense next to findings that are about size; total-byte-weight reports the whole page */
  const refs = (pg.cats.performance?.auditRefs || []).filter(r => r.group === 'insights' || r.group === 'diagnostics');
  return refs.map(({ id }) => {
    const a = pg.audits[id]; if (!a || a.score == null || a.score >= .9 || a.scoreDisplayMode === 'informative') return null;
    const m = a.metricSavings || {}, ms = Math.max(0, m.LCP || 0, m.FCP || 0, m.TBT || 0, m.INP || 0);
    return { id, ms, cls: m.CLS || 0, title: PLAIN[id]?.[0] || a.title, how: PLAIN[id]?.[1] || '', got: id === 'total-byte-weight' || id === 'cache-insight' ? '' : (/([\d.,]+)\s*KiB/.exec(a.displayValue || '') || [])[1] || '' };
  }).filter(f => f && (f.ms || f.cls || f.got || f.id === 'total-byte-weight')).sort((a, b) => b.ms - a.ms || b.cls - a.cls);
}
function pageReport(pg) {
  const A = pg.audits, s = pg.cats.performance?.score, F = findings(pg), top = F.slice(0, 5);
  const fig = (id, label) => A[id]?.numericValue == null ? '' : `<div><b><span class="${cls(A[id].score)}">${id === 'cumulative-layout-shift' ? A[id].numericValue.toFixed(2) : Web.secs(A[id].numericValue)}</span></b><span>${label}</span></div>`;
  const sum = (A['resource-summary']?.details?.items || []), tot = sum.find(x => x.resourceType === 'total'), big = sum.filter(x => x.resourceType !== 'total' && x.resourceType !== 'third-party' && x.transferSize).sort((a, b) => b.transferSize - a.transferSize).slice(0, 3);
  return `<section class="sec"><h2>The page on a ${S.how === 'desktop' ? 'computer' : 'mid-range phone'}</h2>
<div class="figs">${s == null ? '' : `<div><b><span class="${cls(s)}">${Math.round(s * 100)}</span></b><span>speed score out of 100</span></div>`}${fig('first-contentful-paint', 'until something shows')}${fig('largest-contentful-paint', 'until the main content shows')}${fig('total-blocking-time', 'too busy to respond')}${fig('cumulative-layout-shift', 'layout jumping (under 0.1 is good)')}</div>
${tot ? `<p class="muted">The page loads ${fmtBytes(tot.transferSize)} in ${tot.requestCount} files${big.length ? `, mostly ${big.map(x => `${esc(({ script: 'scripts', image: 'images', font: 'fonts', stylesheet: 'styles', document: 'the page itself', media: 'video and audio', other: 'other files' })[x.resourceType] || x.resourceType)} (${fmtBytes(x.transferSize)})`).join(', ')}` : ''}.</p>` : ''}
${top.length ? `<h3 class="fixh">${s >= .9 ? 'Small things left to improve' : 'Fix these first'}</h3><ol class="fixes">${top.map(f => `<li><b>${esc(f.title)}</b>${f.ms ? ` <span class="pill warn">could save ${Web.secs(f.ms)}</span>` : ''}<p>${esc(f.how)}${f.got ? ` That is about ${esc(f.got)} KB less to download.` : ''}</p></li>`).join('')}</ol>` : '<p class="ok">Google found nothing important to fix.</p>'}
<p class="note">Measured by Google Lighthouse on a simulated ${S.how === 'desktop' ? 'computer' : 'phone with a slow 4G connection'}. Scores move a few points between runs. <a href="https://pagespeed.web.dev/analysis?url=${encodeURIComponent(S.url.href)}&form_factor=${S.how}" rel="noopener">Google’s full report</a></p></section>`;
}
/* ---------- real visitors ---------- */
const REAL = [['lcp', 'LARGEST_CONTENTFUL_PAINT_MS', 'Main content shows', 2500, 4000, Web.secs], ['inp', 'INTERACTION_TO_NEXT_PAINT', 'Responds to a tap', 200, 500, Web.secs], ['cls', 'CUMULATIVE_LAYOUT_SHIFT_SCORE', 'Layout jumping', .1, .25, v => v == null ? '–' : (+v).toFixed(2)]];
function field(pg) {
  const m = pg.field?.metrics, have = m && REAL.filter(([, k]) => m[k]?.percentile != null);
  if (!have?.length) return `<section class="sec"><h2>Real visitors</h2><p class="muted">Google has too few Chrome visits to this site to publish real-visitor numbers. That is normal for smaller sites.</p></section>`;
  return `<section class="sec"><h2>Real visitors</h2><p class="muted">What Chrome users on ${S.how === 'desktop' ? 'computers' : 'phones'} got over the last 28 days${pg.field.origin_fallback ? ', across the whole site' : ''}. Three out of four visits were at least this good.</p>
<div class="reals">${have.map(([id, k, n, good, poor, f]) => { const v = id === 'cls' ? m[k].percentile / 100 : m[k].percentile, g = v <= good ? 0 : v <= poor ? 1 : 2; return `<div class="real" data-m="${id}"><h3>${n}<span class="pill ${Web.GRADE[g][0]}">${Web.GRADE[g][1]}</span></h3><b>${f(v)}</b><p class="small muted">good is ${f(good)} or less</p><div class="trend"></div></div>`; }).join('')}</div></section>`;
}
function trends(h) {
  for (const [id, , name, good, , f] of REAL) {
    const el = $(`#sp-out .real[data-m=${id}] .trend`), v = h[id]; if (!el || v.filter(x => x != null).length < 3) continue;
    const W = 300, H = 84, n = v.length, top = Math.max(good * 1.15, ...v.map(x => x || 0)) * 1.05, X = i => 6 + i / (n - 1) * (W - 12), Y = x => H - 6 - x / top * (H - 12), day = i => h.dates[i]?.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) || '';
    let path = '', pen = false; v.forEach((x, i) => { if (x == null) { pen = false; return; } path += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(x).toFixed(1); pen = true; });
    const first = v.findIndex(x => x != null), last = n - 1 - [...v].reverse().findIndex(x => x != null), rest = `${day(first)} to ${day(last)}${h.whole ? ', whole site' : ''}`;
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" tabindex="0" aria-label="${esc(name)}, weekly: ${esc(f(v[first]))} on ${esc(day(first))}, ${esc(f(v[last]))} on ${esc(day(last))}"><line class="good" x1="0" x2="${W}" y1="${Y(good)}" y2="${Y(good)}"/><path d="${path}"/><circle r="4" cx="${X(last)}" cy="${Y(v[last])}"/></svg><p class="note">${esc(rest)}</p>`;
    const svg = $('svg', el), dot = $('circle', el), cap = $('p', el); let at = last;
    const go = i => { i = Math.max(0, Math.min(n - 1, i)); if (v[i] == null) return; at = i; dot.setAttribute('cx', X(i)); dot.setAttribute('cy', Y(v[i])); cap.textContent = `${f(v[i])}, ${day(i)}`; };
    const back = () => { go(last); cap.textContent = rest; };
    svg.addEventListener('pointermove', e => { const r = svg.getBoundingClientRect(); go(Math.round(((e.clientX - r.left) / r.width * W - 6) / (W - 12) * (n - 1))); });
    svg.addEventListener('pointerleave', back); svg.addEventListener('blur', back);
    svg.addEventListener('keydown', e => { const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (s) { e.preventDefault(); go(at + s); } });
  }
}
/* ---------- taking the result along ---------- */
function act(a) {
  const pg = S.pg[S.how], d = Web.diagnose(S.w, pg, S.how), s = pg?.cats.performance?.score, sh = shortFor('speed', { q: short(S.url) });
  if (a === 'share') return copy(location.href, 'Share link copied');
  if (a === 'text') {
    const L = [`${short(S.url)} · website speed test · ${new Date().toUTCString()}`, '', d.title + '. ' + d.text, '', ...d.stages.map(x => x.name.padEnd(9) + Web.GRADE[x.grade][1].padEnd(17) + x.value + ' ' + x.what)];
    if (s != null) L.push('', `Google speed score (${S.how === 'desktop' ? 'computer' : 'phone'}): ${Math.round(s * 100)} of 100`);
    const f = pg ? findings(pg).slice(0, 5) : []; if (f.length) L.push('', 'Fix first:', ...f.map((x, i) => `${i + 1}. ${x.title}${x.ms ? ` (could save ${Web.secs(x.ms)})` : ''}`));
    return copy([...L, ...Brand.sign(sh)].join('\n'), 'Results copied');
  }
  if (a === 'image') {
    const col = ['#4FD08F', '#FFB55C', '#FF7062'], g = id => d.stages.find(x => x.id === id), figs = [];
    figs.push([d.top ? d.top.name : 'All good', d.top ? 'is the slowest part' : 'DNS, network, server, page', col[d.top?.grade || 0]]);
    if (s != null) figs.push([Math.round(s * 100) + ' / 100', `speed score, ${S.how === 'desktop' ? 'computer' : 'phone'}`, col[g('page')?.grade || 0]]);
    if (g('page')) figs.push([g('page').value, 'until the main content shows']);
    if (d.first != null) figs.push([Web.secs(d.first), 'typical first byte worldwide']);
    Brand.shareCard({ title: short(S.url), sub: `Website speed test${d.reached ? `. The map shows connection time from ${d.asked} cities` : ''}`, when: new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC', figs, points: (S.w?.rows || []).map(r => ({ lat: r.lat, lon: r.lon, ms: r.rtt, state: r.ok ? 'ok' : 'fail' })), short: sh });
  }
}
}
