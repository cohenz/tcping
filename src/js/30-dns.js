/* ---------- DNS over HTTPS lookup ---------- */
{
const TYPES = { A: 1, AAAA: 28, CNAME: 5, MX: 15, NS: 2, TXT: 16, SOA: 6, CAA: 257, SRV: 33, PTR: 12, HTTPS: 65, SVCB: 64, DS: 43, DNSKEY: 48, NAPTR: 35 };
const NAMES = Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [v, k]));
const RES = [['Cloudflare', 'https://cloudflare-dns.com/dns-query'], ['Google', 'https://dns.google/resolve']];
const RCODE = { 0: 'NOERROR', 1: 'FORMERR', 2: 'SERVFAIL', 3: 'NXDOMAIN', 4: 'NOTIMP', 5: 'REFUSED' };
const PRESETS = { Common: ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SOA', 'CAA', 'HTTPS'], Mail: ['MX', 'TXT', '_dmarc TXT', 'default._bimi TXT', '_mta-sts TXT', '_smtp._tls TXT'], DNSSEC: ['DS', 'DNSKEY', 'SOA'] };
let preset = 'Common';
async function q(res, name, type) {
  const u = res + '?name=' + encodeURIComponent(name) + '&type=' + type + '&do=1';
  const t0 = performance.now();
  const j = await getJSON(u, { headers: { accept: 'application/dns-json' } });
  j._ms = performance.now() - t0; return j;
}
tool({
  id: 'dns', nav: 'DNS', title: 'DNS lookup',
  html: `
<div class="head"><div><h1 id="h-dns">What does DNS say right now?</h1>
<p>Query Cloudflare and Google side by side over DNS-over-HTTPS, with DNSSEC status, TTLs and a mail-security check. For the view from 50 countries, send it to the global DNS test.</p></div></div>
<form class="cmd" id="dn-form" autocomplete="off"><input type="text" id="dn-q" aria-label="Domain or IP address" placeholder="example.com" spellcheck="false" autocapitalize="off" enterkeyhint="search"><button class="btn go" type="submit">Resolve</button></form>
<div class="opts"><div><label id="dn-p-l">Records</label><div class="seg" id="dn-p" role="group" aria-labelledby="dn-p-l"></div></div>
<div style="width:11em"><label for="dn-t">Or one type</label><select id="dn-t"><option value="">preset</option>${Object.keys(TYPES).map(t => `<option>${t}</option>`).join('')}</select></div></div>
<div id="dn-out" aria-live="polite"></div>`,
  init(root) {
    $('#dn-p', root).innerHTML = Object.keys(PRESETS).map(p => `<button type="button" data-v="${p}">${p}</button>`).join('');
    const syncP = () => $$('#dn-p button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === preset && !$('#dn-t').value));
    $('#dn-p', root).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; preset = b.dataset.v; $('#dn-t').value = ''; syncP(); run(); });
    $('#dn-t', root).addEventListener('change', () => { syncP(); run(); });
    $('#dn-form', root).addEventListener('submit', e => { e.preventDefault(); run(); });
    syncP();
  },
  open(qq) {
    const inp = $('#dn-q'), sel = $('#dn-t');
    if (qq._p) sel.value = qq.t && TYPES[qq.t] ? qq.t : '';
    else if (qq.t && TYPES[qq.t]) sel.value = qq.t;
    if (qq.q) inp.value = qq.q;
    let again = !!qq.q || !$('#dn-out').innerHTML;
    if (sel.value === 'PTR' && !IP.parse(inp.value.trim())) { inp.value = '1.1.1.1'; again = true; }
    if (!inp.value) inp.value = 'cloudflare.com';
    if (again || qq._p) run(!qq.q || !!qq._p);
  }

});
let seq = 0;
async function run(quiet) {
  let name = $('#dn-q').value.trim().replace(/^https?:\/\//, '').replace(/[/:].*$/, '').replace(/\.$/, '');
  if (!name) return;
  const ip = IP.parse(name); if (ip) { name = IP.ptrName(ip.v, ip.n); $('#dn-t').value = 'PTR'; }
  const one = $('#dn-t').value;
  const list = one ? [one] : PRESETS[preset];
  if (!quiet) Router.set('dns', { q: $('#dn-q').value.trim(), t: one });
  const my = ++seq, out = $('#dn-out');
  out.innerHTML = '<p class="muted" style="margin-top:20px">Asking both resolvers…</p>';
  const jobs = list.map(item => { const [pre, t] = item.includes(' ') ? item.split(' ') : ['', item]; const nm = pre ? pre + '.' + name : name; return { label: item, name: nm, type: t }; });
  const res = await Promise.all(jobs.map(j => Promise.all(RES.map(([, u]) => q(u, j.name, j.type).catch(e => ({ _err: netError(e) }))))));
  if (my !== seq) return;
  if (res.every(r => r[0]._err && r[1]._err)) {
    out.innerHTML = `<div class="err" style="margin-top:20px"><b>Neither resolver answered.</b> ${esc(res[0][0]._err)} <button class="btn small" type="button" id="dn-retry" style="margin-left:8px">Try again</button></div>`;
    $('#dn-retry').onclick = () => run(true); return;
  }
  /* if one resolver failed, show the other one's answer as the main column */
  res.forEach(r => { if (r[0]._err && !r[1]._err) r.reverse(); });
  const ad = res.some(r => r[0].AD), nx = res.every(r => r[0].Status === 3);
  let h = `<div class="figs"><div><b class="mono" style="font-size:clamp(20px,2.4vw,28px);white-space:normal;overflow-wrap:anywhere">${esc(name)}</b><span>${nx ? '<span class="bad">does not exist (NXDOMAIN)</span>' : 'queried ' + list.length + ' record set' + (list.length > 1 ? 's' : '')}</span></div>
<div><b class="${ad ? 'ok' : 'muted'}">${ad ? 'Signed' : 'Unsigned'}</b><span>${ad ? 'DNSSEC validated by the resolver' : 'no DNSSEC validation'}</span></div>
<div><b>${fmtMs(Math.min(...res.flat().map(r => r._ms || 1e9)))}</b><span>fastest answer from your browser</span></div></div>`;
  h += `<div class="scroll"><table class="stack"><thead><tr><th>Record</th><th>Answer</th><th class="n">TTL</th><th>Resolvers</th></tr></thead><tbody>`;
  const mail = {};
  res.forEach((pair, i) => {
    const j = jobs[i], [cf, gg] = pair;
    const ans = (r) => (r.Answer || []).filter(a => NAMES[a.type] === j.type || j.type === 'CNAME' || (a.type === 5 && j.type !== 'CNAME'));
    const A = ans(cf), B = ans(gg);
    const key = x => x.map(a => a.data).sort().join('|');
    const same = !cf._err && !gg._err && key(A) === key(B);
    const diff = !same && !cf._err && !gg._err ? '<span class="warn">answers differ</span>' : same ? '<span class="muted">both agree</span>' : '<span class="bad">' + esc(cf._err || gg._err) + '</span>';
    if (j.type === 'TXT') mail[j.label] = A.map(a => a.data.replace(/^"|"$/g, '').replace(/" "/g, ''));
    if (j.type === 'MX') mail.MX = A.map(a => a.data);
    if (!A.length) { h += `<tr><td class="mono">${esc(j.label)}</td><td class="muted">${cf._err ? '' : esc(RCODE[cf.Status] === 'NOERROR' ? 'no record' : RCODE[cf.Status] || 'status ' + cf.Status)}</td><td></td><td>${diff}</td></tr>`; return; }
    A.forEach((a, k) => { h += `<tr><td class="mono">${k ? '' : esc(j.label)}</td><td class="mono small" style="overflow-wrap:anywhere">${a.type !== TYPES[j.type] && a.type === 5 ? '<span class="muted">CNAME </span>' : ''}${esc(a.data)}</td><td class="n">${a.TTL}</td><td>${k ? '' : diff}</td></tr>`; });
    if (!same && B.length && !gg._err) h += `<tr><td></td><td class="mono small muted" style="overflow-wrap:anywhere">Google: ${B.map(a => esc(a.data)).join('<br>')}</td><td></td><td></td></tr>`;
  });
  h += '</tbody></table></div>';
  if (preset === 'Mail' && !one) h += mailCheck(mail);
  const first = list.find(t => !t.includes(' ')) || 'A';
  h += `<div class="row" style="margin-top:16px"><a class="btn small" href="#tcping?t=${encodeURIComponent(name)}&type=dns&run=1">Resolve ${esc(name)} from 20 countries</a><a class="btn small" href="#lookup?q=${encodeURIComponent(name)}">Who hosts it?</a><button class="btn small" id="dn-txt">Copy results</button><button class="btn small" id="dn-dig">Copy as dig commands</button></div>`;
  out.innerHTML = h;
  $('#dn-txt').onclick = () => copy([`DNS for ${name} (DNS over HTTPS, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC)`, ...res.flatMap((pair, i) => { const j = jobs[i], A = (pair[0].Answer || []); return A.length ? A.map(a => `${j.label.padEnd(8)} ${String(a.TTL).padStart(6)}  ${a.data}`) : [`${j.label.padEnd(8)}         ${pair[0]._err ? 'error' : RCODE[pair[0].Status] === 'NOERROR' ? 'no record' : RCODE[pair[0].Status] || 'status ' + pair[0].Status}`]; }), '', 'This result: ' + Router.link('dns', { q: $('#dn-q').value.trim(), t: one }), ...Brand.sign(shortFor('dns', { q: $('#dn-q').value, t: one })).slice(1)].join('\n'), 'Results copied');
  $('#dn-dig').onclick = () => copy(jobs.map(j => `dig +dnssec ${j.name} ${j.type}`).join('\n'), 'dig commands copied');
  void first;
}
function mailCheck(m) {
  const out = [];
  const spf = (m.TXT || []).filter(t => /^v=spf1/i.test(t));
  const dmarc = (m['_dmarc TXT'] || []).filter(t => /^v=DMARC1/i.test(t));
  const mx = m.MX || [];
  out.push(mx.length ? ['ok', `${mx.length} MX record${mx.length > 1 ? 's' : ''}`, mx.join(', ')] : ['warn', 'No MX records', 'Mail to this domain falls back to its A record, or bounces.']);
  if (!spf.length) out.push(['bad', 'No SPF record', 'Add a TXT record starting with v=spf1 so receivers know which servers may send for you.']);
  else if (spf.length > 1) out.push(['bad', 'More than one SPF record', 'Receivers treat this as a permanent error. Merge them into one.']);
  else {
    const s = spf[0], all = /([~?+-])all\b/.exec(s); const looks = (s.match(/\b(include|a|mx|ptr|exists|redirect)\b[:=]?/gi) || []).length;
    out.push([all && all[1] === '-' ? 'ok' : all && all[1] === '~' ? 'ok' : 'warn', `SPF ends with ${all ? all[0] : 'no all mechanism'}`, s]);
    if (looks > 10) out.push(['bad', `About ${looks} DNS lookups in SPF`, 'SPF allows at most 10. Flatten or trim includes.']);
    if (all && all[1] === '+') out.push(['bad', 'SPF allows everyone (+all)', 'Anyone can send as this domain.']);
  }
  if (!dmarc.length) out.push(['bad', 'No DMARC record', 'Add _dmarc TXT "v=DMARC1; p=none; rua=mailto:..." to start reporting.']);
  else { const p = /\bp=(\w+)/i.exec(dmarc[0])?.[1]; out.push([p === 'reject' || p === 'quarantine' ? 'ok' : 'warn', `DMARC policy ${p || 'missing'}`, dmarc[0]]); }
  const pick = (k, re) => (m[k] || []).find(t => re.test(t));
  const sts = pick('_mta-sts TXT', /^v=STSv1/i), rpt = pick('_smtp._tls TXT', /^v=TLSRPTv1/i), bimi = pick('default._bimi TXT', /^v=BIMI1/i);
  out.push(sts ? ['ok', 'MTA-STS published', sts] : ['muted', 'No MTA-STS', 'Optional: forces TLS for mail sent to you.']);
  if (rpt) out.push(['ok', 'TLS reporting published', rpt]);
  if (bimi) out.push(['ok', 'BIMI logo published', bimi]);
  return `<h2 style="margin-top:22px">Mail checks</h2><div class="grid2">${out.map(([c, t, d]) => `<div class="panel"><b class="${c}">${esc(t)}</b><p class="mono small" style="margin:6px 0 0;overflow-wrap:anywhere">${esc(d)}</p></div>`).join('')}</div>`;
}
}
