/* ---------- Google & AI readiness: can search engines, AI answers and AI agents get in, and is the site quick enough? ---------- */
{
/* who asks, and what for. "answer" bots bring visitors; "train" bots collect text for models, which is the owner's choice */
const BOTS = [
  ['Googlebot', 'Google Search and AI Overviews', 'answer'], ['Bingbot', 'Bing and Copilot', 'answer'], ['OAI-SearchBot', 'ChatGPT search', 'answer'],
  ['Claude-SearchBot', 'Claude search', 'answer'], ['PerplexityBot', 'Perplexity', 'answer'], ['Applebot', 'Siri and Spotlight', 'answer'],
  ['GPTBot', 'OpenAI models', 'train'], ['ClaudeBot', 'Claude models', 'train'], ['Google-Extended', 'Gemini models', 'train'],
  ['Applebot-Extended', 'Apple models', 'train'], ['meta-externalagent', 'Meta models', 'train'], ['CCBot', 'Common Crawl, used by many models', 'train']
];
/* Lighthouse audit: [when it passes, when it fails, what to do] */
const SEO = {
  'is-crawlable': ['The page may appear in search results', 'The page tells search engines to stay away', 'Remove the “noindex” setting. In WordPress: Settings, Reading, “Discourage search engines”.'],
  'http-status-code': ['The page loads without an error', 'The page answers with an error code', 'Make it return status 200.'],
  'document-title': ['It has a title', 'It has no title', 'Add a short title that says what the page is about. Google shows it as the headline.'],
  'meta-description': ['It has a description', 'It has no description', 'Add one or two sentences. Google often shows them under the headline.'],
  'canonical': ['Its main address is clear', 'Its main address is unclear', 'Fix the rel="canonical" link so it points to the one address you want in search.'],
  'robots-txt': ['robots.txt has no mistakes', 'robots.txt has mistakes', 'Fix the lines crawlers can’t understand.'],
  'crawlable-anchors': ['Links can be followed', 'Some links can’t be followed', 'Use normal links with a real address, not only scripts.'],
  'link-text': ['Links say where they go', 'Some links say only “click here” or similar', 'Name the thing the link opens.'],
  'image-alt': ['Images are described', 'Some images have no description', 'Add alt text, so search engines and assistants know what they show.'],
  'hreflang': ['Language versions are marked correctly', 'Language versions are marked wrongly', 'Fix the hreflang codes.']
};
const AGENT = {
  'agent-accessibility-tree': ['Buttons, links and forms have names an agent can read', 'Some buttons, links or forms have no readable name', 'Give every button, link and form field a label. It helps people with screen readers too.'],
  'cumulative-layout-shift': ['The page holds still while it loads', 'The page moves while it loads', 'Give images, ads and embeds a fixed size, so an agent doesn’t click the wrong thing.'],
  'webmcp-schema-validity': ['Its tools for agents (WebMCP) are valid', 'Its tools for agents (WebMCP) have mistakes', 'Fix the tool descriptions.'],
  'ard-schema': ['Its agent manifest is valid', 'Its agent manifest has mistakes', 'Fix the manifest file.']
};
const S = { url: null, seq: 0 };
tool({
  id: 'ready', title: 'Google & AI readiness check',
  html: `
<div class="head"><div><h1 id="h-ready">Is your website ready for Google and AI?</h1><p></p></div></div>
<form class="cmd" id="rd-form" autocomplete="off"><input type="text" id="rd-q" aria-label="Web address" placeholder="example.com" spellcheck="false" autocapitalize="off" inputmode="url" enterkeyhint="go"><button class="btn go" id="rd-go" type="submit">Check my site</button></form>
<div id="rd-out"></div>`,
  init(root) {
    $('#rd-form', root).addEventListener('submit', e => { e.preventDefault(); run(true); });
    $('#rd-out', root).addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) act(b.dataset.act); });
    $('#rd-out', root).innerHTML = `<div class="where4 idle">${CARDS.map(([, n, t]) => `<div class="stage"><h3>${n}</h3><p>${t}</p></div>`).join('')}</div>`;
  },
  open(q) { if (q.q) $('#rd-q').value = q.q; if (q.run && q.q) run(); }
});
const CARDS = [['google', 'Google', 'Can it find and show the page?'], ['ai', 'AI answers', 'May ChatGPT, Claude and others read it?'], ['agent', 'AI agents', 'Can an assistant use the page?'], ['speed', 'Speed & network', 'Does it load fast, from everywhere?']];
const short = u => (u.protocol === 'https:' ? '' : 'http://') + u.host + (u.pathname === '/' && !u.search ? '' : u.pathname + u.search);

async function run(fresh) {
  const p = Web.parse($('#rd-q').value), my = ++S.seq;
  if (p.err) { S.url = null; $('#rd-out').innerHTML = `<div class="err" role="alert">${esc(p.err)}</div>`; return; }
  if (fresh && S.url?.href === p.url.href) Web.forget(p.url.href);
  Object.assign(S, { url: p.url, pg: null, w: null, rb: null, perr: '', werr: '', rerr: '' });
  Router.set('ready', { q: short(p.url), run: '1' }); render();
  const part = (key, err, job) => job.then(v => { if (my === S.seq) { S[key] = v; render(); } }, e => { if (my === S.seq) { S[err] = netError(e); render(); } });
  part('pg', 'perr', Web.page(p.url)); part('w', 'werr', Web.world(p.url)); part('rb', 'rerr', Web.robots(p.url));
}
const at = () => S.url.pathname + S.url.search;
const may = bot => S.rb && S.rb.state !== 'unknown' ? Web.allowed(S.rb, bot, at()) : null;
/* every finding, as { card, level: ok | warn | bad | info, text, fix } */
function checks() {
  const out = [], add = (card, level, text, fix = '') => out.push({ card, level, text, fix }), rb = S.rb, A = S.pg?.audits;
  if (rb) {
    if (rb.state === 'error') add('google', 'bad', `robots.txt answers with error ${rb.code}, so Google may stop visiting the whole site`, 'Make /robots.txt load, or remove it.');
    else if (rb.state === 'unknown') add('google', 'info', 'robots.txt could not be read, so the crawler rules are unknown');
    else if (!may('Googlebot')) add('google', 'bad', 'robots.txt keeps Google out of this page', 'Remove the Disallow rule that covers it.');
    else add('google', 'ok', 'robots.txt lets Google in');
    if (rb.state === 'html') add('google', 'warn', '/robots.txt shows a web page instead of rules', 'Serve a plain text file there, or let it return “not found”.');
    if (rb.state !== 'unknown' && rb.state !== 'error') {
      if (rb.sitemaps?.length) add('google', 'ok', 'A sitemap is listed in robots.txt');
      else add('google', 'info', 'No sitemap is listed in robots.txt. It helps Google find new pages on larger sites.');
      const shut = BOTS.filter(b => b[2] === 'answer' && b[0] !== 'Googlebot' && !may(b[0])), open = BOTS.filter(b => b[2] === 'answer' && may(b[0]));
      if (shut.length) add('ai', open.length ? 'warn' : 'bad', `robots.txt keeps out ${list(shut.map(b => b[1]))}`, 'If you want to show up in their answers, allow them in robots.txt.');
      if (open.length) add('ai', 'ok', `robots.txt lets in ${list(open.map(b => b[1]))}`);
      const no = BOTS.filter(b => b[2] === 'train' && !may(b[0])).length, all = BOTS.filter(b => b[2] === 'train').length;
      add('ai', 'info', `${no === 0 ? 'Collecting your text to train AI models is allowed' : no === all ? 'Collecting your text to train AI models is not allowed' : `${no} of ${all} AI training collectors are kept out`}. That is your choice and doesn’t affect whether you appear in answers.`);
    }
  }
  if (A) {
    for (const [set, card] of [[SEO, 'google'], [AGENT, 'agent']]) for (const [id, [yes, no, fix]] of Object.entries(set)) {
      const a = A[id]; if (!a || a.score == null || a.scoreDisplayMode === 'notApplicable') continue;
      const good = a.score >= .9; if (good && id === 'hreflang') continue; /* also passes on sites in one language */
      add(card, good ? 'ok' : id === 'is-crawlable' || id === 'http-status-code' ? 'bad' : 'warn', good ? yes : no, good ? '' : fix);
    }
    if (A['is-crawlable']?.score === 0) add('ai', 'warn', 'A page kept out of search is usually left out of AI answers too', 'Let search engines show the page.');
    const l = A['llms-txt'];
    if (l) add('agent', 'info', (l.scoreDisplayMode === 'notApplicable' || l.score == null ? 'There is no llms.txt file.' : l.score >= .9 ? 'There is an llms.txt file.' : 'There is an llms.txt file, but it isn’t in the usual format.') + ' It is optional, and Google Search ignores it.');
  }
  if (S.w) {
    const R = S.w.rows, ok = R.filter(r => r.ok), tls = ok.find(r => r.tls)?.tls, d = Web.diagnose(S.w, S.pg);
    if (R.length) add('speed', ok.length === R.length ? 'ok' : ok.length ? 'warn' : 'bad', `It answers in ${ok.length} of ${R.length} cities around the world`, ok.length === R.length ? '' : 'Check for blocked countries, DNS problems or an overloaded server.');
    const codes = ok.filter(r => r.code >= 400).length; if (codes) add('speed', 'warn', `${codes} cities got an error page`, 'A firewall may be turning automated visitors away, and that can include search and AI crawlers.');
    if (S.url.protocol === 'http:' && S.w.final.protocol === 'http:') add('speed', 'warn', 'It isn’t secure (no HTTPS)', 'Turn on a free certificate at your host.');
    if (tls) { const days = Math.floor((new Date(tls.expiresAt) - Date.now()) / 864e5); add('speed', !tls.authorized ? 'bad' : days < 14 ? 'warn' : 'ok', !tls.authorized ? 'Its security certificate isn’t trusted' : `Its security certificate is valid for ${days} more days`, !tls.authorized ? 'Install a valid certificate.' : days < 14 ? 'Renew the certificate now.' : ''); }
    for (const s of d.stages) add('speed', ['ok', 'warn', 'bad'][s.grade], `${s.name}: ${s.value} ${s.what}`, s.grade ? s.fix : '');
  }
  return out;
}
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const rank = { ok: 0, info: 0, warn: 1, bad: 2 };
const LABEL = { google: ['Ready', 'Almost ready', 'Not ready'], ai: ['Open', 'Partly open', 'Closed'], agent: ['Ready', 'Almost ready', 'Not ready'], speed: ['Good', 'Could be better', 'Needs work'] };
/* a card is graded only when everything it needs has arrived */
function cards(C) {
  const rbKnown = S.rb && S.rb.state !== 'unknown';
  const need = { google: [S.pg || S.perr, S.rb || S.rerr], ai: [S.rb || S.rerr, S.pg || S.perr], agent: [S.pg || S.perr], speed: [S.w || S.werr, S.pg || S.perr] };
  const has = { google: !!S.pg, ai: !!rbKnown, agent: !!S.pg, speed: !!S.w?.rows.some(r => r.ok) || C.some(c => c.card === 'speed' && c.level === 'bad') };
  return CARDS.map(([id, name, ask]) => {
    const mine = C.filter(c => c.card === id), g = Math.max(0, ...mine.map(c => rank[c.level])), wait = !need[id].every(Boolean);
    return { id, name, ask, wait, known: !wait && has[id], g, cls: ['ok', 'warn', 'bad'][g], label: LABEL[id][g], fixes: mine.filter(c => rank[c.level]) };
  });
}
function render() {
  const C = checks(), K = cards(C), done = K.every(k => !k.wait), todo = C.filter(c => c.fix).sort((a, b) => rank[b.level] - rank[a.level]), open = $('#rd-out details')?.open;
  const known = K.filter(k => k.known), good = known.filter(k => !k.g).length;
  const errs = [S.perr, S.werr && 'Worldwide test: ' + S.werr, S.rerr && !S.werr && 'robots.txt: ' + S.rerr].filter(Boolean);
  $('#rd-out').innerHTML = `
<div class="row between" style="margin-top:22px"><h2 class="target">${esc(short(S.url))}</h2>${done && known.length ? '<div class="row"><button class="btn small" data-act="share">Copy share link</button><button class="btn small" data-act="text">Copy as text</button></div>' : ''}</div>
<div class="where${done ? ' done' : ''}" role="status">${done ? known.length ? `<h3>Is it ready?</h3><b class="big">${good === 4 ? 'Yes, on all four counts' : `${good} of ${known.length} in good shape`}</b><p>${todo.length ? `${todo.length} ${todo.length === 1 ? 'thing' : 'things'} to fix, most important first.` : 'Nothing to fix.'}${known.length < 4 ? ` ${esc(list(K.filter(k => !k.known).map(k => k.name)))} could not be checked.` : ''}</p>` : '<b class="big">This site could not be checked</b>' : '<h3>Checking…</h3><p>Crawler rules and 12 cities take a few seconds. Google’s own test of the page usually takes 15 to 40.</p>'}</div>
<div class="where4">${K.map(k => `<div class="stage"><h3>${k.name}</h3>${k.known ? `<b class="${k.cls}">${k.label}</b>` : ''}<p>${k.wait ? 'Checking…' : k.known ? k.ask : 'Could not be checked'}</p></div>`).join('')}</div>
${errs.map(e => `<div class="err" role="alert">${esc(e)}</div>`).join('')}
${done && todo.length ? `<section class="sec"><h2>Fix these first</h2><ol class="fixes">${todo.map(c => `<li><b>${esc(c.text)}</b><p>${esc(c.fix)}</p></li>`).join('')}</ol></section>` : ''}
${done && known.length ? `<section class="sec"><h2>Everything we checked</h2><div class="grid2">${K.map(k => { const mine = C.filter(c => c.card === k.id); return mine.length ? `<div><h3>${k.name}</h3><ul class="checks">${mine.map(c => `<li class="${c.level}">${esc(c.text)}</li>`).join('')}</ul></div>` : ''; }).join('')}</div>
${S.rb && S.rb.state !== 'unknown' ? `<details><summary>Crawler by crawler</summary><div class="scroll"><table><thead><tr><th>Crawler</th><th>Works for</th><th>robots.txt</th></tr></thead><tbody>${BOTS.map(([b, n]) => `<tr><td class="mono small">${b}</td><td>${n}</td><td>${may(b) ? 'allowed' : 'kept out'}</td></tr>`).join('')}</tbody></table></div>${S.rb.cut ? '<p class="note">This robots.txt is very long. Only the first 10,000 characters were read.</p>' : ''}</details>` : ''}
<p class="note">robots.txt is a request, not a lock, and a firewall can still turn a crawler away even when robots.txt allows it. Being ready makes it possible to appear in Google and AI answers; it doesn’t guarantee it.</p></section>
<p class="next"><a href="/website-speed-test/#speed?q=${encodeURIComponent(short(S.url))}&run=1" data-go="speed" data-q="q=${encodeURIComponent(short(S.url))}&run=1">See exactly what slows this page down</a></p>` : ''}`;
  if (open) $('#rd-out details').open = true;
}
function act(a) {
  if (a === 'share') return copy(location.href, 'Share link copied');
  const C = checks(), K = cards(C);
  copy([`${short(S.url)} · Google and AI readiness · ${new Date().toUTCString()}`, '', ...K.map(k => k.name.padEnd(17) + (k.known ? k.label : 'not checked')),
    ...(C.some(c => c.fix) ? ['', 'To fix:', ...C.filter(c => c.fix).sort((x, y) => rank[y.level] - rank[x.level]).map(c => `- ${c.text}. ${c.fix}`)] : []), ...Brand.sign(shortFor('ready', { q: short(S.url) }))].join('\n'), 'Results copied');
}
}
