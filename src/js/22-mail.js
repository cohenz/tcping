/* ---------- email DNS: MX, SPF, DMARC, DKIM checkers and SPF / DMARC generators (DNS over HTTPS) ---------- */
{
const TABS = [['mx', 'MX lookup'], ['spf', 'SPF'], ['dmarc', 'DMARC'], ['dkim', 'DKIM'], ['spfgen', 'SPF generator'], ['dmarcgen', 'DMARC generator']];
const SLUG = { mx: 'mx-lookup', spf: 'spf-checker', dmarc: 'dmarc-checker', dkim: 'dkim-checker', spfgen: 'spf-generator', dmarcgen: 'dmarc-generator' };
const PROVIDERS = [['google.com', 'Google Workspace'], ['googlemail.com', 'Google Workspace'], ['outlook.com', 'Microsoft 365'], ['hostinger.com', 'Hostinger'], ['zoho', 'Zoho Mail'], ['protonmail.ch', 'Proton Mail'], ['messagingengine.com', 'Fastmail'], ['mimecast', 'Mimecast'], ['pphosted.com', 'Proofpoint'], ['icloud.com', 'iCloud Mail'], ['yandex', 'Yandex'], ['secureserver.net', 'GoDaddy'], ['titan.email', 'Titan'], ['mailgun.org', 'Mailgun'], ['amazonaws.com', 'Amazon SES'], ['barracudanetworks.com', 'Barracuda'], ['ovh.net', 'OVH'], ['ionos', 'IONOS'], ['namecheap', 'Namecheap'], ['improvmx', 'ImprovMX'], ['forwardemail', 'Forward Email']];
const SELECTORS = ['google', 'selector1', 'selector2', 'default', 'k1', 'k2', 'k3', 's1', 's2', 'dkim', 'mail', 'smtp', 'hostingermail1', 'hostingermail2', 'titan1', 'zoho', 'zmail', 'protonmail', 'protonmail2', 'protonmail3', 'fm1', 'fm2', 'fm3', 'mxvault', 'mandrill', 'mailjet', 'everlytickey1', 'sig1', 'krs', 'pm', 'resend', 'scph0123', 'cm', 'smtpapi'];
const GEN = [['Google Workspace', 'include:_spf.google.com'], ['Microsoft 365', 'include:spf.protection.outlook.com'], ['Hostinger Email', 'include:_spf.mail.hostinger.com'], ['Zoho Mail', 'include:zohomail.com'], ['Proton Mail', 'include:_spf.protonmail.ch'], ['Fastmail', 'include:spf.messagingengine.com'], ['Titan Email', 'include:spf.titan.email'], ['Amazon SES', 'include:amazonses.com'], ['SendGrid', 'include:sendgrid.net'], ['Mailgun', 'include:mailgun.org'], ['Mailchimp (Mandrill)', 'include:spf.mandrillapp.com'], ['Brevo', 'include:spf.brevo.com'], ['Postmark', 'include:spf.mtasv.net'], ['Zendesk', 'include:mail.zendesk.com']];
let tab = 'mx';
tool({
  id: 'mail', title: 'Email DNS checker',
  html: `
<div class="head"><div><h1 id="h-mail">MX lookup</h1>
<p>See which servers receive email for a domain, in priority order, with their addresses and reverse DNS.</p></div>
<div class="seg" id="ml-tabs" role="group" aria-label="Check">${TABS.map(([k, n]) => `<button type="button" data-v="${k}">${n}</button>`).join('')}</div></div>
<form class="cmd" id="ml-form" autocomplete="off"><input type="text" id="ml-q" aria-label="Domain" placeholder="example.com" spellcheck="false" autocapitalize="off" enterkeyhint="search"><button class="btn go" id="ml-go" type="submit">Check</button></form>
<div class="opts" id="ml-sel-w" hidden><div style="width:18em"><label for="ml-sel">DKIM selector (leave empty to try common ones)</label><input type="text" id="ml-sel" placeholder="google, selector1, s1…" spellcheck="false" autocapitalize="off"></div></div>
<div id="ml-out" aria-live="polite"></div>
<div id="ml-gen"></div>`,
  init(root) {
    $('#ml-tabs', root).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const p = pageBySlug(SLUG[b.dataset.v]); if (p) Router.show('mail', { k: b.dataset.v, q: $('#ml-q').value.trim(), run: $('#ml-q').value.trim() && !b.dataset.v.endsWith('gen') ? '1' : '' }, true, p); });
    $('#ml-form', root).addEventListener('submit', e => { e.preventDefault(); run(); });
    root.addEventListener('input', e => { if (e.target.closest('#ml-gen')) gen(); });
    root.addEventListener('change', e => { if (e.target.closest('#ml-gen')) gen(); });
    root.addEventListener('click', e => { const b = e.target.closest('button[data-cp]'); if (b) copy(b.dataset.cp, 'Record copied'); const t = e.target.closest('button[data-sel]'); if (t) { $('#ml-sel').value = t.dataset.sel; run(); } });
  },
  open(q) {
    const k = TABS.some(([x]) => x === q.k) ? q.k : 'mx';
    const changed = k !== tab; tab = k;
    $$('#ml-tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === tab));
    const isGen = tab.endsWith('gen');
    $('#ml-form').hidden = isGen; $('#ml-sel-w').hidden = tab !== 'dkim';
    $('#ml-go').textContent = { mx: 'Look up', spf: 'Check SPF', dmarc: 'Check DMARC', dkim: 'Find DKIM' }[tab] || 'Check';
    if (q.q) $('#ml-q').value = q.q;
    if (q.s) $('#ml-sel').value = q.s;
    if (changed || isGen) $('#ml-out').innerHTML = '';
    $('#ml-gen').innerHTML = isGen ? genForm() : ''; if (isGen) gen();
    if (q.run && !isGen && $('#ml-q').value.trim()) run();
  }
});
const domainOf = v => v.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^.*@/, '').replace(/[/:].*$/, '').replace(/\.$/, '');
const out = h => { $('#ml-out').innerHTML = h; };
const fail = msg => out(`<div class="err" role="alert">${msg}</div>`);
const item = (cls, text) => `<li class="${cls}">${text}</li>`;
let seq = 0;
async function run() {
  const d = domainOf($('#ml-q').value);
  if (!/^[a-z0-9_-]+(\.[a-z0-9_-]+)*\.[a-z]{2,}$|^xn--/i.test(d)) return fail('Type a domain name, like example.com. An email address works too.');
  $('#ml-q').value = d;
  Router.set('mail', { k: tab, q: d, s: tab === 'dkim' ? $('#ml-sel').value.trim() : '', run: '1' });
  const my = ++seq; out(`<p class="muted" style="margin-top:20px">Checking ${esc(d)}…</p>`);
  try {
    const h = await ({ mx: mx, spf: spf, dmarc: dmarc, dkim: dkim }[tab])(d);
    if (my === seq) out(h);
  } catch (e) { if (my === seq) fail(esc(netError(e))); }
}
/* ---------- MX ---------- */
async function mx(d) {
  const [j, txt, dm, sts] = await Promise.all([doh(d, 'MX'), doh(d, 'TXT').catch(() => ({})), doh('_dmarc.' + d, 'TXT').catch(() => ({})), doh('_mta-sts.' + d, 'TXT').catch(() => ({}))]);
  if (j.Status === 3) return `<div class="err">${esc(d)} does not exist (NXDOMAIN). Check the spelling, and whether the domain has expired.</div>`;
  const list = dohAns(j, 'MX').map(s => { const [p, h] = s.split(/\s+/); return { pref: +p, host: (h || '').replace(/\.$/, '') }; }).sort((a, b) => a.pref - b.pref);
  const rows = await Promise.all(list.map(async m => {
    if (!m.host) return { ...m, ips: [] };
    const [a, aaaa] = await Promise.all([doh(m.host, 'A').catch(() => ({})), doh(m.host, 'AAAA').catch(() => ({}))]);
    const ips = [...dohAns(a, 'A'), ...dohAns(aaaa, 'AAAA')].filter(x => IP.parse(x));
    const ptr = ips[0] ? await doh(IP.ptrName(IP.parse(ips[0]).v, IP.parse(ips[0]).n), 'PTR').then(r => dohAns(r, 'PTR')[0]).catch(() => null) : null;
    return { ...m, ips, ptr };
  }));
  const prov = [...new Set(list.map(m => PROVIDERS.find(([k]) => m.host.includes(k))?.[1]).filter(Boolean))];
  const spfR = dohAns(txt, 'TXT').filter(t => /^v=spf1(\s|$)/i.test(t));
  const dmR = dohAns(dm, 'TXT').filter(t => /^v=DMARC1/i.test(t));
  const pol = dmR[0] && (/;\s*p=(\w+)/i.exec(';' + dmR[0]) || [])[1];
  const nullMx = list.length === 1 && list[0].host === '' ;
  const checks = [
    list.length ? item('ok', `${list.length} mail server${list.length > 1 ? 's' : ''}${prov.length ? ', hosted by <b>' + esc(prov.join(' and ')) + '</b>' : ''}`) : item('bad', 'No MX record: other servers will try to deliver to the domain\'s A record, or the domain does not receive mail.'),
    nullMx ? item('warn', 'Null MX: this domain says it accepts no email.') : '',
    rows.some(r => r.host && !r.ips.length) ? item('bad', 'An MX host does not resolve to any address.') : '',
    rows.some(r => r.ips.some(i => /^(10|127|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(i))) ? item('bad', 'An MX host points to a private IP address.') : '',
    spfR.length === 1 ? item('ok', `SPF record found. <a href="/spf-checker/#mail?k=spf&q=${encodeURIComponent(d)}">Check it in depth</a>`) : spfR.length > 1 ? item('bad', 'More than one SPF record: receivers treat this as an error.') : item('warn', `No SPF record. <a href="/spf-generator/">Create one</a>`),
    dmR.length ? item(pol === 'reject' || pol === 'quarantine' ? 'ok' : 'warn', `DMARC policy <b>${esc(pol || '?')}</b>. <a href="/dmarc-checker/#mail?k=dmarc&q=${encodeURIComponent(d)}">Explain it</a>`) : item('warn', `No DMARC record. <a href="/dmarc-generator/">Create one</a>`),
    dohAns(sts, 'TXT').some(t => /^v=STSv1/i.test(t)) ? item('ok', 'MTA-STS is enabled (TLS required for incoming mail).') : ''
  ].join('');
  return `<ul class="checks">${checks}</ul>
${rows.length ? `<div class="scroll"><table class="stack"><thead><tr><th class="n">Priority</th><th>Mail server</th><th>Addresses</th><th>Reverse DNS</th></tr></thead><tbody>${rows.map(r => `<tr><td class="n">${r.pref}</td><td class="mono small">${esc(r.host || '.')}</td><td class="mono small">${r.ips.map(i => `<a href="/ip-lookup/#lookup?q=${encodeURIComponent(i)}">${esc(i)}</a>`).join('<br>') || '<span class="bad">none</span>'}</td><td class="mono small">${esc(r.ptr || '–')}</td></tr>`).join('')}</tbody></table></div>` : ''}
<div class="row" style="margin-top:14px"><a class="btn small" href="/dns-propagation-checker/#tcping?t=${encodeURIComponent(d)}&type=dns&run=1">MX from 20 countries</a><a class="btn small" href="/dkim-checker/#mail?k=dkim&q=${encodeURIComponent(d)}&run=1">Find DKIM keys</a></div>`;
}
/* ---------- SPF: follow every include and redirect, count DNS lookups (RFC 7208 limit: 10) ---------- */
async function spf(d) {
  let lookups = 0, voids = 0; const ips = { 4: 0, 6: 0 }; const warns = [];
  async function walk(dom, depth) {
    const j = await doh(dom, 'TXT');
    const recs = dohAns(j, 'TXT').filter(t => /^v=spf1(\s|$)/i.test(t));
    if (!recs.length) { if (depth) voids++; return { dom, err: j.Status === 3 ? 'domain does not exist' : 'no SPF record', kids: [] }; }
    if (recs.length > 1) warns.push(`${dom} has ${recs.length} SPF records; that is a permanent error.`);
    const rec = recs[0], terms = rec.split(/\s+/).slice(1).filter(Boolean), kids = [];
    let all = null;
    for (const t of terms) {
      const m = /^([+\-~?]?)(\w+)(?:[:=](.*))?$/i.exec(t); if (!m) { warns.push(`Unknown term "${t}" in ${dom}.`); continue; }
      const [, q, mech, arg] = m, M = mech.toLowerCase();
      if (['include', 'a', 'mx', 'ptr', 'exists', 'redirect'].includes(M)) lookups++;
      if (M === 'ptr') warns.push(`${dom} uses "ptr", which is deprecated and slow.`);
      if (M === 'ip4') ips[4] += 2 ** (32 - (+(arg || '').split('/')[1] || 32));
      if (M === 'ip6') ips[6]++;
      if (M === 'all') all = (q || '+') + 'all';
      if ((M === 'include' || M === 'redirect') && arg) {
        if (depth > 8 || lookups > 20) { kids.push({ dom: arg, err: 'not followed (too deep)', kids: [] }); continue; }
        const k = await walk(arg.toLowerCase(), depth + 1); k.via = M; kids.push(k);
      }
    }
    return { dom, rec, all, kids };
  }
  const tree = await walk(d, 0);
  if (tree.err) return `<ul class="checks">${item('bad', `${esc(d)}: ${esc(tree.err)}.`)}</ul><p><a class="btn small" href="/spf-generator/">Create an SPF record</a></p>`;
  const all = tree.all || (tree.kids.find(k => k.via === 'redirect')?.all);
  const checks = [
    item(lookups <= 10 ? (lookups >= 8 ? 'warn' : 'ok') : 'bad', `<b>${lookups}</b> of 10 allowed DNS lookups${lookups > 10 ? ': receivers return permerror and SPF fails for all your mail.' : lookups >= 8 ? ': close to the limit.' : '.'}`),
    all === '-all' ? item('ok', '<b>-all</b>: mail from anyone else should be rejected.') : all === '~all' ? item('ok', '<b>~all</b>: mail from anyone else is accepted but marked (soft fail). Fine with DMARC.') : all === '?all' ? item('warn', '<b>?all</b>: neutral, it gives receivers no guidance.') : all === '+all' ? item('bad', '<b>+all</b>: anyone in the world may send as this domain. Change it to ~all or -all.') : item('warn', 'No "all" at the end: the result for unlisted senders is neutral.'),
    voids > 2 ? item('bad', `${voids} includes point at names with no SPF record (limit 2).`) : voids ? item('warn', `${voids} include${voids > 1 ? 's' : ''} point at names with no SPF record.`) : '',
    tree.rec.length > 255 ? item('ok', 'The record is longer than 255 characters, so it is split into several strings. That is allowed.') : '',
    ...warns.map(w => item('warn', esc(w)))
  ].join('');
  const draw = (n, lvl) => `<div class="spfn" style="margin-left:${lvl * 18}px"><span class="mono small">${n.via ? n.via + ':' : ''}<b>${esc(n.dom)}</b></span>${n.err ? ` <span class="bad small">${esc(n.err)}</span>` : `<div class="mono small muted" style="overflow-wrap:anywhere">${esc(n.rec)}</div>`}</div>${(n.kids || []).map(k => draw(k, lvl + 1)).join('')}`;
  return `<div class="figs"><div><b class="${lookups > 10 ? 'bad' : ''}">${lookups}/10</b><span>DNS lookups</span></div><div><b>${esc(all || 'none')}</b><span>default for others</span></div><div><b>${fmtNum(ips[4])}</b><span>IPv4 addresses listed directly</span></div></div>
<ul class="checks">${checks}</ul><h3 style="margin-top:18px">Include tree</h3><div class="panel">${draw(tree, 0)}</div>
<div class="row" style="margin-top:12px"><button class="btn small" data-cp="${esc(tree.rec)}">Copy record</button></div>`;
}
/* ---------- DMARC ---------- */
const DM = {
  p: ['Policy', { none: 'monitor only, deliver normally', quarantine: 'send failing mail to spam', reject: 'refuse failing mail' }],
  sp: ['Subdomain policy', { none: 'monitor only', quarantine: 'spam folder', reject: 'refuse' }],
  pct: ['Percent of failing mail the policy applies to'],
  rua: ['Aggregate (daily) reports go to'], ruf: ['Forensic (per-message) reports go to'],
  adkim: ['DKIM alignment', { r: 'relaxed: subdomains count', s: 'strict: exact domain only' }],
  aspf: ['SPF alignment', { r: 'relaxed: subdomains count', s: 'strict: exact domain only' }],
  fo: ['Forensic report options'], ri: ['Report interval (seconds)'], np: ['Policy for non-existent subdomains']
};
async function dmarc(d) {
  let at = d, j = await doh('_dmarc.' + d, 'TXT'), recs = dohAns(j, 'TXT').filter(t => /^v=DMARC1/i.test(t));
  if (!recs.length && d.split('.').length > 2) { at = d.split('.').slice(1).join('.'); recs = dohAns(await doh('_dmarc.' + at, 'TXT'), 'TXT').filter(t => /^v=DMARC1/i.test(t)); }
  if (!recs.length) return `<ul class="checks">${item('bad', `No DMARC record at _dmarc.${esc(d)}. Without one, anyone can send mail as this domain and receivers have no instructions. Gmail and Yahoo require DMARC for bulk senders.`)}</ul><p><a class="btn small" href="/dmarc-generator/">Create a DMARC record</a></p>`;
  const rec = recs[0];
  const tags = Object.fromEntries(rec.split(';').map(s => s.trim()).filter(Boolean).map(s => { const i = s.indexOf('='); return [s.slice(0, i).trim().toLowerCase(), s.slice(i + 1).trim()]; }));
  const p = (tags.p || '').toLowerCase();
  const checks = [
    at !== d ? item('ok', `No record on ${esc(d)} itself, so the parent domain's record applies (_dmarc.${esc(at)}).`) : '',
    recs.length > 1 ? item('bad', 'More than one DMARC record: receivers ignore all of them.') : '',
    p === 'reject' ? item('ok', '<b>p=reject</b>: the strongest protection. Mail that fails SPF and DKIM alignment is refused.') : p === 'quarantine' ? item('ok', '<b>p=quarantine</b>: failing mail goes to spam. Move to reject once reports are clean.') : p === 'none' ? item('warn', '<b>p=none</b>: monitoring only, spoofed mail is still delivered. Fine to start, but plan to move to quarantine.') : item('bad', 'The p= tag is missing or invalid, so the record is ignored.'),
    tags.pct && tags.pct !== '100' ? item('warn', `pct=${esc(tags.pct)}: the policy applies to only part of the failing mail.`) : '',
    tags.rua ? item('ok', `Daily reports go to ${esc(tags.rua)}.`) : item('warn', 'No rua address: you get no reports about who sends as your domain.')
  ].join('');
  return `<ul class="checks">${checks}</ul><div class="panel" style="margin-top:14px"><div class="mono small" style="overflow-wrap:anywhere;margin-bottom:10px">${esc(rec)}</div>
<table><tbody>${Object.entries(tags).filter(([k]) => k !== 'v').map(([k, v]) => `<tr><th scope="row" class="mono">${esc(k)}</th><td class="mono small" style="overflow-wrap:anywhere">${esc(v)}</td><td class="small">${esc(DM[k]?.[0] || 'Unknown tag')}${DM[k]?.[1]?.[v.toLowerCase()] ? ': ' + esc(DM[k][1][v.toLowerCase()]) : ''}</td></tr>`).join('')}</tbody></table></div>
<div class="row" style="margin-top:12px"><button class="btn small" data-cp="${esc(rec)}">Copy record</button><a class="btn small" href="/dmarc-generator/">Build a stricter record</a></div>`;
}
/* ---------- DKIM ---------- */
function keyInfo(rec) {
  const t = Object.fromEntries(rec.split(';').map(s => s.trim()).filter(Boolean).map(s => { const i = s.indexOf('='); return [s.slice(0, i).trim().toLowerCase(), s.slice(i + 1).replace(/\s+/g, '')]; }));
  const k = (t.k || 'rsa').toLowerCase();
  if (!t.p) return { k, bits: 0, revoked: true, t };
  let len = 0; try { len = atob(t.p).length; } catch { }
  const bits = k === 'ed25519' ? 256 : len < 100 ? 512 : len < 200 ? 1024 : len < 330 ? 2048 : len < 460 ? 3072 : 4096;
  return { k, bits, t };
}
async function dkim(d) {
  const want = $('#ml-sel').value.trim().toLowerCase().replace(/\._domainkey.*$/, '');
  const sels = want ? [want] : SELECTORS;
  const found = [];
  await Promise.all(sels.map(async s => {
    const j = await doh(`${s}._domainkey.${d}`, 'TXT').catch(() => null); if (!j) return;
    const recs = dohAns(j, 'TXT').filter(t => /(^|;)\s*(v=DKIM1|k=|p=)/i.test(t));
    if (recs.length) found.push({ s, rec: recs[0], via: (j.Answer || []).find(a => a.type === 5)?.data?.replace(/\.$/, '') });
  }));
  found.sort((a, b) => sels.indexOf(a.s) - sels.indexOf(b.s));
  if (!found.length) return `<ul class="checks">${item(want ? 'bad' : 'warn', want ? `No DKIM key at ${esc(want)}._domainkey.${esc(d)}.` : `None of the ${sels.length} common selectors has a key. The domain may still use DKIM with its own selector: find s= in the DKIM-Signature header of an email it sent, and type it above.`)}</ul>`;
  return `<ul class="checks">${item('ok', `${found.length} DKIM key${found.length > 1 ? 's' : ''} found.`)}</ul>${found.map(f => { const ki = keyInfo(f.rec); return `<div class="panel" style="margin-top:12px"><h2 class="h3 mono">${esc(f.s)}._domainkey.${esc(d)}</h2>${f.via ? `<p class="small muted">Delegated (CNAME) to ${esc(f.via)}</p>` : ''}
<ul class="checks">${ki.revoked ? item('warn', 'Empty p= tag: this key has been revoked.') : item(ki.bits >= 2048 ? 'ok' : 'bad', `${esc(ki.k.toUpperCase())} key, about ${ki.bits} bits${ki.bits < 2048 && ki.k === 'rsa' ? ': weak, rotate to a 2048-bit key.' : '.'}`)}${ki.t.t && /y/.test(ki.t.t) ? item('warn', 't=y: testing mode, receivers may ignore signatures.') : ''}</ul>
<div class="mono small muted" style="overflow-wrap:anywhere">${esc(f.rec)}</div></div>`; }).join('')}`;
}
/* ---------- generators ---------- */
function genForm() {
  if (tab === 'spfgen') return `<div class="split" style="margin-top:8px"><div class="panel"><h2 class="h3">Who sends mail for your domain?</h2><div class="genl">${GEN.map(([n, v], i) => `<label class="ck"><input type="checkbox" data-g="${i}"> ${esc(n)}</label>`).join('')}
<label class="ck"><input type="checkbox" id="g-mx" checked> This domain's own MX servers</label><label class="ck"><input type="checkbox" id="g-a"> The server in this domain's A record (your website)</label></div>
<label for="g-ip" style="margin-top:12px">Your own server IPs or ranges, comma separated</label><input type="text" id="g-ip" placeholder="203.0.113.10, 2001:db8::/48" spellcheck="false">
<label for="g-inc" style="margin-top:12px">Other includes, comma separated</label><input type="text" id="g-inc" placeholder="spf.example-service.com" spellcheck="false">
<label for="g-all" style="margin-top:12px">Everyone else</label><select id="g-all"><option value="~all">~all soft fail (recommended to start)</option><option value="-all">-all fail (strict)</option><option value="?all">?all neutral</option></select></div>
<div><div id="g-out"></div></div></div>`;
  return `<div class="split" style="margin-top:8px"><div class="panel">
<label for="d-p">Policy for mail that fails</label><select id="d-p"><option value="none">none: monitor only (start here)</option><option value="quarantine">quarantine: spam folder</option><option value="reject">reject: refuse it</option></select>
<label for="d-sp" style="margin-top:12px">Subdomains</label><select id="d-sp"><option value="">same as the domain</option><option value="none">none</option><option value="quarantine">quarantine</option><option value="reject">reject</option></select>
<label for="d-rua" style="margin-top:12px">Send daily reports to (email)</label><input type="text" id="d-rua" placeholder="dmarc@yourdomain.com" spellcheck="false">
<label for="d-pct" style="margin-top:12px">Apply to this percent of failing mail</label><input type="number" id="d-pct" min="1" max="100" value="100">
<div class="row" style="margin-top:12px"><div><label for="d-adkim">DKIM alignment</label><select id="d-adkim"><option value="">relaxed</option><option value="s">strict</option></select></div><div><label for="d-aspf">SPF alignment</label><select id="d-aspf"><option value="">relaxed</option><option value="s">strict</option></select></div></div></div>
<div><div id="g-out"></div></div></div>`;
}
function gen() {
  const o = $('#g-out'); if (!o) return;
  let rec, host, notes = [];
  if (tab === 'spfgen') {
    const parts = ['v=spf1'];
    if ($('#g-mx').checked) parts.push('mx');
    if ($('#g-a').checked) parts.push('a');
    for (const s of $('#g-ip').value.split(/[,\s]+/).filter(Boolean)) { const c = IP.cidr(s.includes('/') ? s : s + (s.includes(':') ? '/128' : '/32')); if (c) parts.push((c.v === 4 ? 'ip4:' : 'ip6:') + (c.len === IP.bits(c.v) ? IP.fmt(c.v, c.n) : IP.str(c))); else notes.push(`"${s}" is not an IP or range; left out.`); }
    $$('#ml-gen input[data-g]').forEach(c => { if (c.checked) parts.push(GEN[+c.dataset.g][1]); });
    for (const s of $('#g-inc').value.split(/[,\s]+/).filter(Boolean)) parts.push('include:' + s.replace(/^include:/, ''));
    parts.push($('#g-all').value);
    rec = parts.join(' '); host = '@ (the domain itself)';
    const n = parts.filter(p => /^(include:|a$|mx$|ptr|exists:|redirect=)/.test(p)).length;
    notes.unshift(`${n} DNS lookup${n === 1 ? '' : 's'} at the top level, plus whatever the includes use. Check the total with the <a href="/spf-checker/">SPF checker</a> after publishing (limit 10).`);
  } else {
    const t = ['v=DMARC1', 'p=' + $('#d-p').value];
    if ($('#d-sp').value) t.push('sp=' + $('#d-sp').value);
    if (+$('#d-pct').value && +$('#d-pct').value < 100) t.push('pct=' + Math.max(1, +$('#d-pct').value));
    const rua = $('#d-rua').value.split(/[,\s]+/).filter(Boolean).map(x => 'mailto:' + x.replace(/^mailto:/i, ''));
    if (rua.length) t.push('rua=' + rua.join(',')); else notes.push('Add a report address so you can see who sends mail as your domain.');
    if ($('#d-adkim').value) t.push('adkim=s'); if ($('#d-aspf').value) t.push('aspf=s');
    rec = t.join('; '); host = '_dmarc';
    if (rua.some(r => !/@/.test(r))) notes.push('That report address does not look like an email address.');
  }
  o.innerHTML = `<div class="panel"><h2 class="h3">Your record</h2><table><tbody><tr><th scope="row">Type</th><td>TXT</td></tr><tr><th scope="row">Host / name</th><td class="mono">${esc(host)}</td></tr></tbody></table>
<pre style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(rec)}</pre><button class="btn go" data-cp="${esc(rec)}">Copy record</button>${notes.map(n => `<p class="small muted" style="margin-top:10px">${n}</p>`).join('')}</div>`;
}
}
