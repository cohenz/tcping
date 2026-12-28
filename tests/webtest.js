// The website checks in depth: what the speed test blames, redirects, Globalping's sign-in rule, Google being
// unavailable, robots.txt rules, and the text people copy.
const { chromium } = require('playwright');
const { install } = require('./mocks');
const fs = require('fs'), path = require('path');
const B = process.argv[2] || 'http://localhost:8790';
let fails = 0;
const check = (name, ok, extra = '') => { if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || !extra ? '' : ' :: ' + extra)); };

// ---- the shared code on its own
const core = fs.readFileSync(path.join(__dirname, '../src/js/08-web.js'), 'utf8');
const Web = new Function('sleep', 'getJSON', 'withTimeout', 'netError', core + ';return Web')();
const may = (txt, bot, p) => Web.allowed({ state: 'ok', ...Web.parseRobots(txt) }, bot, p);
check('robots: no rules means allowed', may('', 'GPTBot', '/'));
check('robots: * applies to everyone', !may('User-agent: *\nDisallow: /', 'Googlebot', '/'));
check('robots: own group beats *', may('User-agent: *\nDisallow: /\n\nUser-agent: googlebot\nAllow: /', 'Googlebot', '/a'));
check('robots: shared group, comments, CRLF', !may('User-agent: GPTBot # one\r\nUser-agent: CCBot\r\nDisallow: / # all\r\n', 'CCBot', '/x'));
check('robots: longest rule wins', may('User-agent: *\nDisallow: /shop\nAllow: /shop/public', 'Bingbot', '/shop/public/1'));
check('robots: Allow wins a tie', may('User-agent: *\nDisallow: /a\nAllow: /a', 'Bingbot', '/a'));
check('robots: empty Disallow allows', may('User-agent: *\nDisallow:', 'Bingbot', '/'));
check('robots: wildcard and $', !may('User-agent: *\nDisallow: /*.pdf$', 'Bingbot', '/x/a.pdf') && may('User-agent: *\nDisallow: /*.pdf$', 'Bingbot', '/x/a.pdf?x=1'));
check('robots: Google-Extended does not affect Googlebot', may('User-agent: Google-Extended\nDisallow: /', 'Googlebot', '/'));
check('robots: ClaudeBot does not affect Claude-SearchBot', may('User-agent: ClaudeBot\nDisallow: /', 'Claude-SearchBot', '/'));
{ const t = Date.now(); may('User-agent: *\nDisallow: /' + '*a'.repeat(3000) + '$', 'Bingbot', '/' + 'a'.repeat(5000)); check('robots: a hostile rule is quick', Date.now() - t < 200); }
check('robots: server error counts as blocked', !Web.allowed({ state: 'error' }, 'Googlebot', '/'));
for (const bad of ['', 'localhost', 'http://10.0.0.1/', 'ftp://example.com', 'intranet', 'printer.local', 'a b.com', 'javascript:alert(1)']) check(`address refused: "${bad}"`, !!Web.parse(bad).err);
check('address: bare domain, path and query', Web.parse(' Example.com/a?b=1#c ').url?.href === 'https://example.com/a?b=1');
check('"/" is never sent as a path', !Web.isCustom(Web.httpOptions(new URL('https://example.com/'))) && Web.isCustom(Web.httpOptions(new URL('https://example.com/a'))));
const row = (dns, rtt, server) => ({ ok: true, city: 'X', rtt, dns, network: rtt * 3, server, first: dns + rtt * 3 + server });
const w = (...a) => ({ rows: Array.from({ length: 12 }, () => row(...a)) }), pg = (score, lcp) => ({ cats: { performance: { score } }, audits: { 'largest-contentful-paint': { numericValue: lcp } } });
for (const [n, a, b, want] of [['page', w(20, 20, 80), pg(.3, 7000), 'page'], ['server', w(20, 20, 1900), pg(.95, 1500), 'server'], ['network', w(20, 260, 90), pg(.95, 1500), 'network'], ['DNS', w(700, 20, 90), pg(.95, 1500), 'dns'], ['nothing', w(20, 20, 90), pg(.98, 900), undefined], ['server without a page test', w(20, 20, 1900), null, 'server']])
  check(`verdict blames ${n}`, Web.diagnose(a, b).top?.id === want, JSON.stringify(Web.diagnose(a, b)));
const split = Web.rows({ results: [{ probe: {}, result: { status: 'finished', statusCode: 200, timings: { dns: 10, tcp: 50, tls: 60, firstByte: 250, download: 5, total: 375 } } }] })[0];
check('time split adds up to the first byte', split.server === 200 && split.network === 160 && split.first === 370 && split.dns + split.network + split.server === split.first, JSON.stringify(split));

// ---- in the page
(async () => {
  const b = await chromium.launch();
  const open = async u => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); await install(ctx); await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: B });
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.calls = [];
    p.on('request', r => { if (r.method() === 'POST' && /globalping/.test(r.url())) p.calls.push(JSON.parse(r.postData())); if (/pagespeedonline/.test(r.url())) p.calls.push('psi'); });
    await p.goto(B + u); return p;
  };
  const text = (p, s) => p.locator(s).innerText();
  let p = await open('/speed/example.com'); await p.waitForSelector('#sp-out .trend svg');
  check('speed: names the page as the slow part', /page itself/i.test(await text(p, '.where .big')), await text(p, '.where'));
  check('speed: four parts, one marked', await p.locator('.stage').count() === 4 && await p.locator('.stage.culprit.s-page').count() === 1);
  check('speed: a bar per city, a fix list and real visitors', await p.locator('.bar').count() === 5 && await p.locator('.fixes li').count() === 5 && await p.locator('.real').count() === 3);
  await p.click('[data-act=text]'); let t = await p.evaluate(() => navigator.clipboard.readText());
  check('speed: text copy is signed', /Fix first:/.test(t) && t.endsWith('https://tcping.com/speed/example.com'), t);
  await p.click('[data-act=image]'); await p.waitForFunction(() => /^Image/.test(document.querySelector('#toast').textContent)); check('speed: image copy works', true);
  await p.click('#sp-how [data-v=desktop]'); await p.waitForFunction(() => /on a computer/.test(document.querySelector('#sp-out').innerText) && document.querySelector('.where.done'));
  check('speed: Computer keeps the worldwide test', p.calls.filter(c => c !== 'psi').length === 1 && p.calls.filter(c => c === 'psi').length === 2 && /how=desktop/.test(p.url()));
  await p.click('.next a'); await p.waitForSelector('#rd-out .where.done');
  check('speed to readiness reuses both results', p.calls.filter(c => c === 'psi').length === 2 && p.calls.filter(c => c !== 'psi' && c.measurementOptions.request.path !== '/robots.txt').length === 1, JSON.stringify(p.calls));
  t = await text(p, '#rd-out');
  check('ready: reports the blocked answer crawler', /keeps out Perplexity/.test(t), t.slice(0, 600));
  check('ready: blocking training is not a fault', !/train/.test(await text(p, '#rd-out .fixes')));
  await p.click('#rd-out summary'); check('ready: crawler table', /GPTBot[^\n]*\n?.*kept out/.test(await text(p, '#rd-out table')), await text(p, '#rd-out table'));
  check('no script errors', !p.errs.length, p.errs.join());

  p = await open('/website-speed-test/#speed?q=moved.example.com&run=1'); await p.waitForSelector('.where.done');
  check('redirect: follows it and says what it costs', /first sent from/.test(await text(p, '#sp-out')) && p.calls.some(c => c.target === 'www.example.com' && typeof c.locations === 'string'));
  p = await open('/website-speed-test/#speed?q=signin.example.com%2Fshop%3Fa%3D1&run=1'); await p.waitForSelector('.where.done');
  check('sign-in rule: falls back to the home page and says so', /timed the home page/.test(await text(p, '#sp-out')) && await p.locator('.bar').count() === 5);
  p = await open('/website-speed-test/#speed?q=quota.example.com&run=1'); await p.waitForSelector('.where.done');
  check('Google limit: the worldwide verdict still stands', /free limit/.test(await text(p, '#sp-out')) && /worldwide test only/.test(await text(p, '.where')) && !/Nothing is slowing/.test(await text(p, '.where')));
  p = await open('/website-speed-test/#speed?q=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E&run=1'); check('markup in the address is refused', await p.locator('#sp-out .err').count() === 1 && await p.locator('#sp-out img').count() === 0);
  p = await open('/is-it-down/#tcping?t=https%3A%2F%2Fsignin.example.com%2Fshop&type=http&run=1'); await p.waitForSelector('#tp-out table tbody tr');
  check('Is it down?: inner page falls back to the home page and says so', /Tested the home page/.test(await text(p, '#tp-out')));
  p = await open('/up/example.com'); await p.waitForSelector('#tp-out table tbody tr'); check('Is it down?: a domain sends no path', p.calls[0].measurementOptions.request.path === undefined);
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exitCode = fails ? 1 : 0;
})();
