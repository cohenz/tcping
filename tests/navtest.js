// Navigation, search, drawer, theme and link checks for the compact toolbox.
const { chromium } = require('playwright');
const { install } = require('./mocks');
const fs = require('fs'), path = require('path');
const B = process.argv[2] || 'http://localhost:8790', DIST = process.argv[3];
let fails = 0;
const check = (name, ok, extra = '') => { if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' :: ' + extra : '')); };
(async () => {
  const b = await chromium.launch();
  const newPage = async (vp = { width: 1280, height: 720 }) => {
    const ctx = await b.newContext({ viewport: vp }); await install(ctx);
    const p = await ctx.newPage(); p.errs = [];
    p.on('pageerror', e => p.errs.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !/goatcounter|gc\.zgo\.at|ERR_FAILED/.test(m.text())) p.errs.push(m.text()); });
    return p;
  };
  const state = p => p.evaluate(() => ({ path: location.pathname, page: document.documentElement.dataset.page, tool: document.querySelector('section.tool:not([hidden])')?.id, title: document.title, cur: document.querySelector('#side a[aria-current]')?.dataset.slug, side: getComputedStyle(document.querySelector('#side')).display, theme: document.documentElement.dataset.theme || 'light', seo: !document.querySelector('#seo')?.hidden }));

  // 1. home: every tile opens its own page, one click; Back returns home
  let p = await newPage();
  await p.goto(B + '/');
  const tiles = await p.$$eval('#hm-cats .tile', a => a.map(x => x.dataset.slug));
  check('home shows 30 tiles', tiles.length === 30, String(tiles.length));
  check('home board fits 1280x720 without scrolling', await p.evaluate(() => document.querySelector('.board').getBoundingClientRect().bottom <= innerHeight));
  check('drawer hidden on home', (await state(p)).side === 'none');
  let bad = [];
  for (const s of tiles) {
    await p.click(`#hm-cats .tile[data-slug="${s}"]`);
    const st = await state(p);
    if (st.path !== `/${s}/` || st.page !== 'tool' || st.cur !== s || st.side !== 'block' || !st.seo) bad.push(s + ' ' + JSON.stringify(st));
    await p.goBack(); await p.waitForTimeout(50);
    const h = await state(p); if (h.path !== '/' || h.page !== 'home' || h.side !== 'none') bad.push('back from ' + s + ' ' + JSON.stringify(h));
  }
  check('each home tile opens its tool page, Back returns home', !bad.length, bad.slice(0, 3).join(' | '));

  // 2. drawer: every link opens the right page from a tool page
  await p.goto(B + '/dns-lookup/');
  const side = await p.$$eval('#side li a', a => a.map(x => x.dataset.slug));
  check('drawer lists 30 tools', side.length === 30);
  bad = [];
  for (const s of side) {
    await p.click(`#side a[data-slug="${s}"]`);
    const st = await state(p);
    if (st.path !== `/${s}/` || st.cur !== s) bad.push(s + ' ' + JSON.stringify(st));
  }
  check('every drawer link opens its page and is marked current', !bad.length, bad.slice(0, 3).join(' | '));
  const fit = await p.evaluate(() => { const n = document.querySelector('#side'); return [n.scrollHeight, n.clientHeight]; });
  check('drawer fits 720px tall screen without scrolling', fit[0] <= fit[1] + 1, fit.join('/'));
  await p.click('.logo'); check('logo returns home', (await state(p)).page === 'home');

  // 3. find a tool: "/" opens the search, typing filters, Enter opens the first match
  await p.goto(B + '/subnet-calculator/');
  await p.keyboard.press('/');
  check('"/" opens Find a tool', await p.isVisible('#menu-q'));
  await p.keyboard.type('dmarc');
  const vis = await p.$$eval('#menu .dir li:not([hidden]) a', a => a.map(x => x.dataset.slug));
  check('search "dmarc" finds the DMARC tools', vis.join() === 'dmarc-checker,dmarc-generator', vis.join());
  await p.keyboard.press('Enter'); await p.waitForTimeout(100);
  check('Enter opens the first match', (await state(p)).path === '/dmarc-checker/' && !(await p.isVisible('#menu')));
  await p.click('#menu-b'); check('Find a tool button opens', await p.isVisible('#menu-q'));
  await p.keyboard.press('Escape'); check('Escape closes it', !(await p.isVisible('#menu')));

  // 4. home command box: suggestions and tile highlight
  await p.goto(B + '/');
  await p.fill('#hm-q', 'example.com');
  const hits = await p.$$eval('#hm-cats .tile.hit', a => a.map(x => x.dataset.slug));
  check('typing a domain highlights matching tools', hits.includes('dns-lookup') && hits.includes('mx-lookup') && hits.length < 30, hits.join());
  await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  check('Enter runs the first suggestion', (await state(p)).path === '/is-it-down/', (await state(p)).path);
  await p.goto(B + '/'); await p.fill('#hm-q', 'AS13335'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  check('AS number goes to ASN lookup', (await state(p)).path === '/asn-lookup/');
  await p.goto(B + '/'); await p.fill('#hm-q', '10.0.0.0/22'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  check('subnet goes to the subnet calculator', (await state(p)).path === '/subnet-calculator/');
  await p.goto(B + '/'); await p.fill('#hm-q', '00:1a:2b:3c:4d:5e'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  check('MAC goes to MAC lookup', (await state(p)).path === '/mac-address-lookup/');
  await p.goto(B + '/8.8.8.8'); await p.waitForTimeout(300);
  check('command URL /8.8.8.8 opens the IP lookup page', (await state(p)).path === '/ip-lookup/', (await state(p)).path);

  // 5. theme switch: toggles, persists across pages, and back
  await p.goto(B + '/');
  await p.click('#theme-b'); let st = await state(p);
  check('dark mode toggles on', st.theme === 'dark');
  await p.goto(B + '/pcap-viewer/'); check('dark mode persists on another page', (await state(p)).theme === 'dark');
  check('theme-color meta follows', await p.$eval('meta[name=theme-color]', m => m.content) === '#120a21');
  await p.click('#theme-b'); await p.goto(B + '/'); check('light mode persists after switching back', (await state(p)).theme === 'light');

  // 6. share button copies the current link
  const ctx = p.context(); await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: B });
  await p.goto(B + '/subnet-calculator/#subnet?q=192.168.1.0%2F26'); await p.waitForTimeout(200);
  await p.click('.head .share'); await p.waitForTimeout(200);
  const clip = await p.evaluate(() => navigator.clipboard.readText());
  check('Share copies a link that reopens the tool', clip.includes('/subnet-calculator/') && clip.includes('192.168.1.0'), clip);
  check('no JS errors during navigation', !p.errs.length, p.errs.slice(0, 3).join(' | '));

  // 6b. the name where people need it: shortcuts, tab names, signed copies, result image
  for (const [u, path, title] of [['/ip', '/what-is-my-ip/', 'tcping'], ['/ping/example.com', '/ping/', 'tcping ping example.com'], ['/trace/example.com', '/traceroute/', 'tcping trace example.com'], ['/mtr/example.com', '/mtr/', 'tcping mtr example.com'],
    ['/speed/example.com', '/website-speed-test/', 'tcping speed example.com'], ['/ready/example.com', '/ai-readiness-checker/', 'tcping ready example.com'],
    ['/up/example.com', '/is-it-down/', 'tcping up example.com'], ['/ssl/example.com', '/ssl-checker/', 'tcping ssl example.com'], ['/port/example.com:443', '/port-checker/', 'tcping port example.com:443'], ['/dns/example.com', '/dns-lookup/', 'tcping dns example.com'],
    ['/propagation/example.com', '/dns-propagation-checker/', 'tcping propagation example.com'], ['/mx/example.com', '/mx-lookup/', 'tcping mx example.com'], ['/spf/example.com', '/spf-checker/', 'tcping spf example.com'], ['/dmarc/example.com', '/dmarc-checker/', 'tcping dmarc example.com'],
    ['/example.com:443', '/tcp-ping/', 'tcping example.com:443'], ['/AS13335', '/asn-lookup/', 'tcping AS13335'], ['/10.0.0.0/22', '/subnet-calculator/', 'tcping']]) {
    await p.goto(B + u); await p.waitForTimeout(500);
    const r = await p.evaluate(() => ({ path: location.pathname, title: document.title, again: document.querySelector('section.tool:not([hidden]) .again a')?.getAttribute('href') }));
    check(`shortcut ${u}`, r.path === path && r.title.includes(title) && (title === 'tcping' || r.again === u), JSON.stringify(r));
  }
  await p.goto(B + '/https://example.com/a'); await p.waitForTimeout(500);
  check('tcping.com/ in front of a web address checks that address', (await state(p)).path === '/is-it-down/' && await p.inputValue('#tp-t') === 'https://example.com/a');
  const noLine = [];
  for (const s of tiles) { await p.goto(B + '/' + s + '/'); if (!/^tcping\.com\/./.test(await p.locator('section.tool:not([hidden]) .again a').textContent().catch(() => ''))) noLine.push(s); }
  check('every tool names the address that leads back to it', !noLine.length, noLine.join());
  await p.goto(B + '/tcp-ping/'); await p.fill('#tp-t', '//evil.example'); await p.click('#tp-go'); await p.waitForTimeout(300);
  check('the shortcut never links to another site', await p.$eval('.again a', a => a.host === location.host));
  await p.goto(B + '/example.com:443'); await p.waitForSelector('[data-act=image]');
  await p.click('[data-act=text]'); await p.waitForTimeout(200);
  const txt = await p.evaluate(() => navigator.clipboard.readText());
  check('text copy says how to run it again', txt.endsWith('Run it yourself: https://tcping.com/example.com:443'), txt.slice(-120));
  await p.click('[data-act=image]'); await p.waitForFunction(() => /^Image/.test(document.querySelector('#toast').textContent), null, { timeout: 15000 });
  const img = await p.evaluate(async () => { const [i] = await navigator.clipboard.read(); if (!i.types.includes('image/png')) return i.types; const b = await createImageBitmap(await i.getType('image/png')); return [b.width, b.height]; });
  check('Copy image puts a 2400x1350 picture on the clipboard', String(img) === '2400,1350', String(img));

  // 7. phones: no drawer, no sideways scroll, menu works
  const m = await newPage({ width: 390, height: 844 });
  for (const u of ['/', '/tcp-ping/', '/subnet-calculator/', '/pcap-viewer/', '/dns-lookup/', '/mx-lookup/', '/speed/example.com', '/ready/example.com']) {
    await m.goto(B + u); await m.waitForTimeout(150);
    const r = await m.evaluate(() => ({ w: document.documentElement.scrollWidth, side: getComputedStyle(document.querySelector('#side')).display }));
    check(`phone ${u}: no sideways scroll, drawer hidden`, r.w <= 390 && r.side === 'none', JSON.stringify(r));
  }
  await m.goto(B + '/'); await m.click('#hm-cats .tile[data-slug="traceroute"]');
  check('phone: tile opens tool', (await state(m)).path === '/traceroute/');
  await m.click('#menu-b'); check('phone: Find a tool opens', await m.isVisible('#menu-q'));

  // 8. internal links in the built pages all resolve to real files (not the index.html fallback)
  const files = [];
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (f.endsWith('.html')) files.push(f); });
  walk(DIST);
  const hrefs = new Set();
  for (const f of files) for (const mm of fs.readFileSync(f, 'utf8').matchAll(/(?:href|src)="([^"#]*)"/g)) {
    let h = mm[1]; if (!h || /^(https?:|mailto:|data:)/.test(h)) continue;
    const base = '/' + path.relative(DIST, path.dirname(f)).replace(/\\/g, '/');
    hrefs.add(path.posix.normalize(h.startsWith('/') ? h : path.posix.join(base, h)));
  }
  hrefs.delete('/example.com:443'); /* the address-bar example on the home page: a command, not a file */
  const missing = [...hrefs].filter(h => { const f = path.join(DIST, h); return !(fs.existsSync(f) && (fs.statSync(f).isFile() || fs.existsSync(path.join(f, 'index.html')))); });
  check(`all ${hrefs.size} internal links and assets in ${files.length} pages exist`, !missing.length, missing.join(', '));
  const sm = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8').match(/<loc>[^<]+<\/loc>/g).length;
  check('sitemap lists 31 pages + about, contact and 2 legal pages', sm === 35, String(sm));

  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close();
})();
