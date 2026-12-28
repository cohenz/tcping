/* ---------- shared by the website checks (speed test, readiness check): worldwide probes, Google's page test, robots.txt ---------- */
const Web = (() => {
  const GP = 'https://api.globalping.io/v1/measurements';
  const PSI = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';
  const CRUX = 'https://chromeuxreport.googleapis.com/v1/records:queryHistoryRecord';
  /* public by design: limited in Google Cloud to tcping.com and to these two free APIs (GOOGLE_KEY in src/catalog.py) */
  const KEY = '{{GOOGLE_KEY}}';
  /* the same mix of places every time, so two runs can be compared */
  const FROM = [['EU', 3], ['NA', 3], ['AS', 3], ['SA', 1], ['OC', 1], ['AF', 1]].map(([continent, limit]) => ({ continent, limit }));
  const KEEP = 5 * 60e3, cache = new Map();
  /* one run per address for a few minutes: the speed test and the readiness check share their results */
  function once(key, make) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < KEEP) return hit.p;
    const p = make(); cache.set(key, { at: Date.now(), p }); p.catch(() => { if (cache.get(key)?.p === p) cache.delete(key); });
    return p;
  }
  const forget = url => { for (const k of cache.keys()) if (k.endsWith(' ' + url)) cache.delete(k); };
  const median = a => { const s = a.filter(x => x != null && !isNaN(x)).sort((x, y) => x - y), h = s.length >> 1; return !s.length ? null : s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

  function parse(raw) {
    raw = String(raw || '').trim(); if (!raw) return { err: 'Type a web address, like example.com.' };
    let u; try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : 'https://' + raw); } catch { return { err: 'That doesn’t look like a web address.' }; }
    if (!/^https?:$/.test(u.protocol)) return { err: 'Only http and https addresses can be tested.' };
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.([a-z]{2,}|xn--[a-z0-9-]+)$/i.test(u.hostname) || /\.(local|localhost|internal|lan|test)$/i.test(u.hostname)) return { err: 'That site isn’t on the public internet. Type a public web address, like example.com.' };
    u.hash = ''; u.username = ''; u.password = '';
    return { url: u };
  }

  /* ---------- Globalping ----------
     From February 22, 2027, HTTP tests with a path other than "/" or with a query need a Globalping sign-in (error 401);
     /robots.txt stays open. https://blog.globalping.io/http-measurements-authentication/ */
  function httpOptions(u, method = 'GET') {
    const request = { method }, q = u.search.replace(/^\?/, '');
    if (u.pathname !== '/') request.path = u.pathname;
    if (q) request.query = q;
    const o = { protocol: u.protocol === 'http:' ? 'HTTP' : 'HTTPS', request };
    if (u.port) o.port = +u.port;
    return o;
  }
  const isCustom = o => !!(o && o.request && (o.request.path || o.request.query));
  async function measure(body, onUpdate) {
    const r = await fetch(GP, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const wait = Math.ceil((+r.headers.get('x-ratelimit-reset') || 3600) / 60);
      const e = new Error(r.status === 429 ? `You have used this hour’s free worldwide tests from this network. They refill in about ${wait} minutes.` : (j?.error?.message || 'The worldwide test was refused') + (j?.error?.params ? ': ' + Object.values(j.error.params).join(' ') : ''));
      e.status = r.status; throw e;
    }
    const t0 = Date.now(); let m;
    do { await sleep(Date.now() - t0 < 4000 ? 500 : 1000); m = await getJSON(GP + '/' + j.id); onUpdate?.(m); } while (m.status === 'in-progress' && Date.now() - t0 < 45000);
    return m;
  }
  const head = (x, k) => { const v = x?.headers?.[k]; return Array.isArray(v) ? v[0] : v; };
  /* where most probes were sent on to, if they were */
  function redirectOf(m, from) {
    const R = (m.results || []).map(r => r.result).filter(x => x?.statusCode), to = R.filter(x => x.statusCode >= 300 && x.statusCode < 400 && head(x, 'location'));
    if (!to.length || to.length * 2 <= R.length) return null;
    try { const u = new URL(head(to[0], 'location'), from); return /^https?:$/.test(u.protocol) && u.href !== from.href ? u : null; } catch { return null; }
  }
  /* load a page from the same 12 places, following redirects the way a visitor would */
  const world = (url, onUpdate) => once('world ' + url.href, async () => {
    let u = url, locations = FROM, m = null, homeOnly = false; const hops = [];
    for (let i = 0; i < 4; i++) {
      let next, o = httpOptions(u);
      try { next = await measure({ type: 'http', target: u.hostname, locations, measurementOptions: o, inProgressUpdates: true }, i ? null : onUpdate); }
      catch (e) {
        if (e.status !== 401 || !isCustom(o)) throw e;
        homeOnly = true;
        if (m) break; /* only the redirect to an inner page could be timed: keep that */
        u = new URL('/', u); o = httpOptions(u);
        next = await measure({ type: 'http', target: u.hostname, locations, measurementOptions: o, inProgressUpdates: true }, onUpdate);
      }
      m = next;
      const to = redirectOf(m, u); if (!to || i === 3) break;
      hops.push({ from: u.href, to: to.href, ms: median((m.results || []).map(r => r.result?.timings?.total)) });
      locations = m.id; u = to;
    }
    return { rows: rows(m), final: u, hops, homeOnly, id: m.id };
  });
  /* each place's time split into the parts a site owner can act on. Globalping's firstByte runs from "connected" to the
     first byte, so one round trip of it is travel and the rest is the server (and, behind a CDN, its trip to the origin). */
  function rows(m) {
    return (m?.results || []).map(r => {
      const p = r.probe || {}, x = r.result || {}, t = x.timings || {}, ok = x.status !== 'in-progress' && x.statusCode > 0 && t.firstByte != null;
      const rtt = t.tcp ?? 0, back = Math.min(rtt, t.firstByte ?? 0);
      return {
        city: p.city || '', where: [p.city, p.country].filter(Boolean).join(', '), continent: p.continent, lat: p.latitude, lon: p.longitude, net: p.network || '',
        done: x.status !== 'in-progress', ok, code: x.statusCode, tls: x.tls,
        ...(ok ? { rtt, dns: t.dns ?? 0, network: rtt + (t.tls ?? 0) + back, server: t.firstByte - back, first: (t.dns ?? 0) + rtt + (t.tls ?? 0) + t.firstByte } : {})
      };
    });
  }

  /* ---------- Google PageSpeed Insights (Lighthouse), one call for speed, SEO and agent checks ---------- */
  const page = (url, strategy = 'mobile') => once(`page ${strategy} ${url.href}`, async () => {
    if (!KEY) throw new Error('Google’s page test isn’t available right now.');
    const q = new URLSearchParams({ url: url.href, strategy: strategy.toUpperCase(), key: KEY });
    for (const c of ['PERFORMANCE', 'SEO', 'AGENTIC_BROWSING']) q.append('category', c);
    let j;
    try { j = await withTimeout(getJSON(PSI + '?' + q), 120e3); }
    catch (e) {
      const m = String(e.message);
      if (m === 'timeout') throw new Error('Google’s page test took longer than two minutes. The page may be very heavy; try again.');
      if (e.status === 429) throw new Error('Google’s page test has reached its free limit for now. Try again later.');
      if (e.status === 403) throw new Error('Google’s page test isn’t available right now.');
      if (/NO_FCP|FAILED_DOCUMENT_REQUEST|ERRORED_DOCUMENT_REQUEST|DNS_FAILURE|NOT_HTML|PAGE_HUNG|unable to|could not/i.test(m)) throw new Error('Google could not load this page. Check that it opens for everyone, without a login or a bot check.');
      throw new Error(e.status >= 400 ? 'Google’s page test failed for this page. Try again in a minute.' : netError(e));
    }
    const l = j.lighthouseResult;
    if (!l || l.runtimeError?.code && l.runtimeError.code !== 'NO_ERROR') throw new Error('Google could not load this page. Check that it opens for everyone, without a login or a bot check.');
    return { audits: l.audits || {}, cats: l.categories || {}, final: l.finalDisplayedUrl || l.finalUrl || url.href, field: j.loadingExperience };
  });
  /* up to 40 weeks of real Chrome visits; null when Google has too few visits to publish */
  const history = (href, strategy, whole) => once(`history ${strategy} ${href}`, async () => {
    const ask = who => getJSON(CRUX + '?key=' + encodeURIComponent(KEY), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...who, formFactor: strategy === 'desktop' ? 'DESKTOP' : 'PHONE', metrics: ['largest_contentful_paint', 'interaction_to_next_paint', 'cumulative_layout_shift'], collectionPeriodCount: 40 }) }).catch(e => { if (e.status === 404) return null; throw e; });
    /* the weeks must match the numbers above them: whole site when Google had too little for this page */
    const j = (!whole && await ask({ url: href })) || await ask({ origin: new URL(href).origin }), r = j?.record;
    if (!r) return null;
    const s = k => (r.metrics?.[k]?.percentilesTimeseries?.p75s || []).map(v => v == null || isNaN(v) ? null : +v), d = x => new Date(Date.UTC(x.year, x.month - 1, x.day));
    return { whole: !r.key?.url, dates: (r.collectionPeriods || []).map(c => d(c.lastDate)), lcp: s('largest_contentful_paint'), inp: s('interaction_to_next_paint'), cls: s('cumulative_layout_shift') };
  });

  /* ---------- robots.txt ---------- */
  const robots = url => once('robots ' + url.href, async () => {
    let u = new URL('/robots.txt', url), x = null;
    for (let i = 0; i < 4; i++) {
      for (const continent of ['NA', 'EU']) {
        const m = await measure({ type: 'http', target: u.hostname, locations: [{ continent, limit: 1 }], measurementOptions: httpOptions(u) });
        x = m.results?.[0]?.result; if (x?.statusCode) break;
      }
      if (!x?.statusCode) return { state: 'unknown' };
      const loc = x.statusCode >= 300 && x.statusCode < 400 && head(x, 'location'); if (!loc) break;
      try { u = new URL(loc, u); } catch { return { state: 'unknown' }; }
      if (u.pathname !== '/robots.txt' || !/^https?:$/.test(u.protocol)) return { state: 'unknown' };
    }
    const c = x.statusCode;
    if (c >= 500 || c === 429) return { state: 'error', code: c };
    if (c >= 400) return { state: 'none', code: c };
    if (c >= 300) return { state: 'unknown' };
    let body = String(x.rawBody || '');
    if (/^\s*<(!doctype|html|head|body)/i.test(body)) return { state: 'html' };
    if (x.truncated) body = body.slice(0, body.lastIndexOf('\n') + 1);
    return { state: 'ok', cut: !!x.truncated, ...parseRobots(body) };
  });
  /* RFC 9309: groups by user agent, longest matching rule wins, Allow wins a tie */
  function parseRobots(text) {
    const groups = [], sitemaps = []; let g = null, open = false;
    for (const raw of text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)) {
      const m = /^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i.exec(raw.replace(/#.*$/, '')); if (!m) continue;
      const k = m[1].toLowerCase(), v = m[2];
      if (k === 'user-agent') { if (!open) { g = { agents: [], rules: [] }; groups.push(g); open = true; } g.agents.push(v.toLowerCase()); }
      else if (k === 'allow' || k === 'disallow') { open = false; if (g && v) g.rules.push({ allow: k === 'allow', path: v }); }
      else if (k === 'sitemap' && v) sitemaps.push(v);
    }
    return { groups, sitemaps };
  }
  const norm = s => { try { return encodeURI(decodeURI(s)); } catch { return s; } };
  /* "*" and a final "$" without a regular expression, so a hostile file can't make the page hang */
  function pathMatch(rule, path) {
    const end = rule.endsWith('$'), parts = norm(end ? rule.slice(0, -1) : rule).split('*');
    if (!path.startsWith(parts[0])) return false;
    let at = parts[0].length;
    for (let i = 1; i < parts.length; i++) {
      const last = end && i === parts.length - 1, f = last ? path.length - parts[i].length : path.indexOf(parts[i], at);
      if (f < at || (last && !path.endsWith(parts[i]))) return false;
      at = f + parts[i].length;
    }
    return !end || at === path.length;
  }
  function allowed(rb, bot, path) {
    if (rb.state === 'error') return false;
    if (rb.state !== 'ok') return true;
    const of = n => rb.groups.filter(g => g.agents.includes(n)), own = of(bot.toLowerCase()), rules = (own.length ? own : of('*')).flatMap(g => g.rules);
    let best = null; path = norm(path);
    for (const r of rules) if (pathMatch(r.path, path) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
    return !best || best.allow;
  }

  /* ---------- the verdict: DNS, network, server or the page ----------
     Each part is graded on its own scale (0 good, 1 could be better, 2 slow), then the worst one is named. */
  const secs = ms => ms == null ? '–' : ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toFixed(1) + ' s';
  const GRADE = [['ok', 'Good'], ['warn', 'Fair'], ['bad', 'Slow']];
  const LIMITS = { dns: [100, 300], network: [100, 200], server: [200, 600] };
  function diagnose(w, pg, strategy = 'mobile') {
    const R = (w?.rows || []).filter(r => r.ok), stages = [];
    if (R.length) {
      const v = { dns: median(R.map(r => r.dns)), network: median(R.map(r => r.rtt)), server: median(R.map(r => r.server)) };
      const by = [...R].sort((a, b) => a.rtt - b.rtt), near = by[0], far = by[by.length - 1], single = R.length > 5 && near.rtt < 40 && far.rtt > 150;
      const g = k => v[k] <= LIMITS[k][0] ? 0 : v[k] <= LIMITS[k][1] ? 1 : 2, over = k => v[k] / LIMITS[k][0];
      stages.push({ id: 'dns', name: 'DNS', grade: g('dns'), over: over('dns'), value: secs(v.dns), what: 'to look up the name', say: 'Finding the site’s address.', fix: 'Move the domain to a faster DNS provider with servers around the world, and use longer TTLs.' });
      stages.push({ id: 'network', name: 'Network', grade: g('network'), over: over('network'), value: secs(v.network), what: 'per round trip', say: single ? `Quick near ${near.city} (${secs(near.rtt)}), slow from ${far.city} (${secs(far.rtt)}).` : 'The distance between visitors and the site.', fix: 'Put a CDN in front of the site, so visitors connect to a server near them.' });
      stages.push({ id: 'server', name: 'Server', grade: g('server'), over: over('server'), value: secs(v.server), what: 'to start answering', say: 'Building the page before anything is sent.', fix: 'Turn on page caching, then look at slow plugins, database queries or an overloaded hosting plan.' });
    }
    if (pg) {
      const s = pg.cats.performance?.score, lcp = pg.audits['largest-contentful-paint']?.numericValue;
      if (s != null) stages.push({ id: 'page', name: 'Page', grade: s >= .9 ? 0 : s >= .5 ? 1 : 2, over: Math.max(lcp / 2500 || 0, .9 / Math.max(s, .01)), value: secs(lcp), what: `until the main content shows on a ${strategy === 'desktop' ? 'computer' : 'phone'}`, say: 'Images, scripts and styles in the browser.', fix: 'Run the speed test to see what to fix first.' });
    }
    const slow = [...stages].filter(s => s.grade).sort((a, b) => b.grade - a.grade || b.over - a.over), top = slow[0] || null;
    const NAME = { dns: 'DNS', network: 'the network', server: 'the server', page: 'the page itself' };
    const cap = s => s[0].toUpperCase() + s.slice(1);
    const fine = stages.filter(s => !s.grade).map(s => NAME[s.id]), and = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
    const title = !stages.length ? '' : !top ? (stages.length === 4 ? 'Nothing is slowing this site down' : pg ? 'The page itself is fast' : 'The connection to the site is fast') : top.grade === 2 ? `It’s ${NAME[top.id]}` : `Mostly healthy: ${NAME[top.id]} could be faster`;
    const others = slow.slice(1).map(s => NAME[s.id]);
    const text = !stages.length ? '' : !top ? `${cap(and(stages.map(s => NAME[s.id])))} ${stages.length > 1 ? 'are all' : 'is'} in good shape.`
      : [`${top.value} ${top.what}.`, others.length ? `${cap(and(others))} could also be faster.` : '', fine.length ? `${cap(and(fine))} ${fine.length > 1 ? 'are' : 'is'} fine.` : ''].filter(Boolean).join(' ');
    return { stages, top, title, text, first: median(R.map(r => r.first)), reached: R.length, asked: (w?.rows || []).length };
  }
  return { parse, httpOptions, isCustom, world, rows, page, history, robots, parseRobots, allowed, diagnose, forget, median, secs, GRADE, hasKey: !!KEY };
})();
