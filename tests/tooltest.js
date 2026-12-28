// Loads every tool page from a CSP-enforcing local server, runs each tool's main flow against mocked
// outside services, and reports page errors, console errors (incl. CSP) and missing results.
const { chromium } = require('playwright');
const { install } = require('./mocks');
const B = process.argv[2] || 'http://localhost:8790';
const theme = process.argv[3] || 'light';

const fill = (sel, v) => async p => { await p.fill(sel, v); };
const submit = sel => async p => { await p.locator(sel).evaluate(f => f.requestSubmit()); };
const click = sel => async p => { await p.click(sel); };
const tp = t => [fill('#tp-t', t), click('#tp-go')];
const FLOWS = {
  'tcp-ping': [tp('example.com:443'), '#tp-out table tbody tr'],
  'ping': [tp('example.com'), '#tp-out table tbody tr'],
  'traceroute': [tp('example.com'), '#tp-out table tbody tr'],
  'mtr': [tp('example.com'), '#tp-out table tbody tr'],
  'website-speed-test': [[fill('#sp-q', 'example.com'), submit('#sp-form')], '#sp-out .where.done .big'],
  'ai-readiness-checker': [[fill('#rd-q', 'example.com'), submit('#rd-form')], '#rd-out .where.done .big'],
  'is-it-down': [tp('https://example.com/'), '#tp-out table tbody tr'],
  'ssl-checker': [tp('https://example.com/'), '#tp-out table tbody tr'],
  'dns-propagation-checker': [tp('example.com'), '#tp-out table tbody tr'],
  'port-checker': [[fill('#po-h', 'example.com'), fill('#po-p', '443'), submit('#po-form')], '#po-out .portverdict'],
  'dns-lookup': [[fill('#dn-q', 'example.com'), submit('#dn-form')], '#dn-out table'],
  'reverse-dns-lookup': [[fill('#dn-q', '8.8.8.8'), submit('#dn-form')], '#dn-out table'],
  'mx-lookup': [[fill('#ml-q', 'example.com'), submit('#ml-form')], '#ml-out li, #ml-out table'],
  'spf-checker': [[fill('#ml-q', 'example.com'), submit('#ml-form')], '#ml-out li'],
  'dmarc-checker': [[fill('#ml-q', 'example.com'), submit('#ml-form')], '#ml-out li'],
  'dkim-checker': [[fill('#ml-q', 'example.com'), submit('#ml-form')], '#ml-out li, #ml-out table'],
  'spf-generator': [[], '#g-out'],
  'dmarc-generator': [[], '#g-out'],
  'what-is-my-ip': [[], '#mi-out .figs'],
  'ip-lookup': [[fill('#lk-q', '1.1.1.1'), submit('#lk-form')], '#lk-out .figs'],
  'asn-lookup': [[fill('#lk-q', 'AS13335'), submit('#lk-form')], '#lk-out .figs'],
  'mac-address-lookup': [[], '#mc-out table, #mc-out .figs'],
  'subnet-calculator': [[], '#sn-out table'],
  'ipv6-subnet-calculator': [[fill('#sn-q', '2001:db8:abcd::/48'), submit('#sn-form')], '#sn-out table'],
  'cidr-aggregator': [[click('#ag-ex')], '#ag-out pre, #ag-out table, #ag-res'],
  'mtu-calculator': [[], '#mt-out .figs, #mt-out'],
  'bandwidth-delay-calculator': [[], '#bd-out .figs, #bd-out'],
  'acl-tester': [[], '#acl-out .acl-line, #acl-res'],
  'config-diff': [[click('#df-ex')], '#df-out .diffline, #df-out'],
  'pcap-viewer': [[click('#pc-sample')], '#pc-list tr, #pc-out table tr'],
};
const textOf = p => p.evaluate(() => { const s = document.querySelector('section.tool:not([hidden])'); return s ? s.innerText.length : 0; });

(async () => {
  const b = await chromium.launch();
  let fails = 0;
  const run = async (slug, extra = {}) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
    await install(ctx);
    if (theme === 'dark') await ctx.addInitScript(() => localStorage.setItem('tcp-theme', 'dark'));
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', e => errs.push('pageerror: ' + e.message));
    p.on('console', m => { if (m.type() === 'error' && !/goatcounter|gc\.zgo\.at|ERR_FAILED/.test(m.text() + (m.location()?.url || ''))) errs.push('console: ' + m.text()); });
    p.on('requestfailed', r => { if (!/goatcounter|gc\.zgo\.at/.test(r.url())) errs.push('requestfailed: ' + r.url() + ' ' + r.failure()?.errorText); });
    p.on('response', r => { if (r.status() >= 400 && r.url().startsWith(B)) errs.push('HTTP ' + r.status() + ' ' + r.url()); });
    await p.goto(B + (extra.url || '/' + slug + '/'), { waitUntil: 'load' });
    await p.waitForTimeout(300);
    const [steps, want] = extra.flow || FLOWS[slug] || [[], 'section.tool:not([hidden])'];
    let ok = true, note = '';
    try {
      for (const s of steps) await s(p);
      await p.waitForSelector(want, { timeout: 15000, state: 'attached' });
      await p.waitForTimeout(400);
    } catch (e) { ok = false; note = 'no result (' + want + ')'; }
    const st = await p.evaluate(() => {
      const sec = document.querySelector('section.tool:not([hidden])');
      const err = [...(sec?.querySelectorAll('.err') || [])].filter(e => e.offsetParent).map(e => e.innerText.slice(0, 120));
      return { tool: sec?.id, h1: sec?.querySelector('h1')?.innerText, err, title: document.title, page: document.documentElement.dataset.page,
        cur: document.querySelector('#side a[aria-current]')?.dataset.slug, canon: document.querySelector('link[rel=canonical]')?.href, url: location.pathname + location.hash };
    });
    if (st.err.length) { ok = false; note += ' error box: ' + st.err.join(' | '); }
    if (errs.length) { ok = false; note += ' ' + errs.join(' | '); }
    if (!extra.url && st.cur !== slug) { ok = false; note += ` drawer current=${st.cur}`; }
    if (!extra.url && !st.canon.endsWith('/' + slug + '/')) { ok = false; note += ' canonical ' + st.canon; }
    if (!ok) fails++;
    console.log((ok ? 'PASS' : 'FAIL') + ` ${extra.name || slug} [${st.tool}] "${st.h1}" ${st.url}${note ? ' :: ' + note : ''}`);
    await ctx.close();
    return p;
  };
  for (const slug of Object.keys(FLOWS)) await run(slug);
  // share links and hash / command URLs auto-run
  const extras = [
    ['hash: tcping run', '/tcp-ping/#tcping?t=example.com%3A443&type=tcp&run=1', '#tp-out table tbody tr'],
    ['hash: dns run', '/dns-lookup/#dns?q=example.com', '#dn-out table'],
    ['hash: mail spf run', '/spf-checker/#mail?k=spf&q=example.com&run=1', '#ml-out li'],
    ['hash: port run', '/port-checker/#port?t=example.com&p=443&run=1', '#po-out .portverdict'],
    ['hash: subnet', '/subnet-calculator/#subnet?q=192.168.1.0%2F26', '#sn-out table'],
    ['hash: lookup', '/asn-lookup/#lookup?q=AS13335%20AS15169', '#lk-out table, #lk-out .figs, #lk-out .panel'],
    ['cmd URL: /example.com:443', '/example.com:443', '#tp-out table tbody tr'],
    ['cmd URL: /AS13335', '/AS13335', '#lk-out .figs'],
    ['cmd URL: /10.0.0.0/22', '/10.0.0.0/22', '#sn-out table'],
    ['cmd URL: /8.8.8.8', '/8.8.8.8', '#lk-out .figs'],
    ['shared measurement ?m=', '/tcp-ping/?m=mock1', 'section.tool:not([hidden])'],
    ['home ?q=example.com (OpenSearch) runs TCP ping', '/?q=example.com', '#tp-out table tbody tr'],
    ['home ?q=dns (words) shows suggestions', '/?q=dns', '#hm-s .chip'],
  ];
  for (const [name, url, want] of extras) await run(name, { name, url, flow: [[], want] });
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close();
})();
