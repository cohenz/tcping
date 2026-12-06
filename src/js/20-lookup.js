/* ---------- ASN / IP / prefix lookup and peering finder ---------- */
{
const cache = new Map();
const cached = (url, opts) => { if (!cache.has(url)) cache.set(url, getJSON(url, opts).catch(e => { cache.delete(url); throw e; })); return cache.get(url); };
const ripe = (call, q) => cached(`https://stat.ripe.net/data/${call}/data.json?${new URLSearchParams({ ...q, sourceapp: 'tcping-toolbox' })}`).then(j => j.data);
const pdb = (path) => cached('https://www.peeringdb.com/api/' + path).then(j => j.data).catch(e => { if (e.status === 429) throw new Error('PeeringDB allows about 20 lookups a minute per visitor. Wait a minute and try again.'); throw e; });
const doh = (name, type) => cached(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, { headers: { accept: 'application/dns-json' } });
const asLink = a => `<a href="#lookup?q=AS${esc(a)}" class="mono">AS${esc(a)}</a>`;
const ext = (a) => `<span class="small"><a href="https://bgp.tools/as/${a}" rel="noopener">bgp.tools</a> · <a href="https://bgp.he.net/AS${a}" rel="noopener">bgp.he.net</a> · <a href="https://www.peeringdb.com/asn/${a}" rel="noopener">PeeringDB</a> · <a href="https://stat.ripe.net/AS${a}" rel="noopener">RIPEstat</a></span>`;
const speed = s => s >= 1000 ? (s / 1000) + 'G' : s + 'M';
const rpkiPill = s => `<span class="pill ${s === 'valid' ? 'ok' : s === 'invalid' || /invalid/.test(s) ? 'bad' : 'muted'}">RPKI ${esc(s.replace(/_/g, ' '))}</span>`;

tool({
  id: 'lookup', nav: 'ASN & peering', title: 'ASN, IP and peering lookup',
  html: `
<div class="head"><div><h1 id="h-lookup">Who announces it, and where can we peer?</h1>
<p>Type an IP, a prefix, a host name or an AS number for routing, RPKI and peering facts. Type two AS numbers to find the exchanges and buildings where both networks already are.</p></div></div>
<form class="cmd" id="lk-form" autocomplete="off"><input type="text" id="lk-q" aria-label="IP, prefix, host name or AS numbers" placeholder="AS13335 AS15169" spellcheck="false" autocapitalize="off" enterkeyhint="search"><button class="btn go" type="submit">Look up</button></form>
<div class="row" style="margin-top:12px"><span class="note">Try</span>
<button class="chip mono" data-q="AS13335 AS15169">AS13335 AS15169</button><button class="chip mono" data-q="1.1.1.1">1.1.1.1</button><button class="chip mono" data-q="2001:4860::/32">2001:4860::/32</button><button class="chip mono" data-q="AS3320">AS3320</button><button class="chip mono" data-q="github.com">github.com</button></div>
<div id="lk-out" aria-live="polite"></div>
<p class="note" style="margin-top:24px">Data from the <a href="https://stat.ripe.net/docs/data_api" rel="noopener">RIPEstat Data API</a> (routing as seen by RIPE RIS collectors, RPKI from Routinator) and <a href="https://www.peeringdb.com" rel="noopener">PeeringDB</a> (what networks publish about themselves). Requests go from your browser, so their per-visitor limits apply to you, not the site.</p>`,
  init(root) {
    $('#lk-form', root).addEventListener('submit', e => { e.preventDefault(); go($('#lk-q').value); });
    root.addEventListener('click', e => { const b = e.target.closest('button[data-q]'); if (b) { $('#lk-q').value = b.dataset.q; go(b.dataset.q); } });
  },
  open(q) { if (q.q && !(q._p && $('#lk-out').innerHTML)) { $('#lk-q').value = q.q; go(q.q, !!q._p); } else if (!$('#lk-out').innerHTML) { $('#lk-q').value = 'AS13335 AS15169'; go('AS13335 AS15169', true); } }
});

let seq = 0;
async function go(raw, quiet) {
  raw = raw.trim(); if (!raw) return;
  const my = ++seq, out = $('#lk-out');
  const busy = t => { if (my === seq) out.innerHTML = `<p class="muted" style="margin-top:20px">${esc(t)}</p>`; };
  if (!quiet) Router.set('lookup', { q: raw });
  try {
    const asns = raw.match(/\bAS\s?\d+\b|^\d+$|(?<=\s)\d+(?=\s|$)/gi);
    const toks = raw.split(/[\s,;+&]+/).filter(Boolean);
    if (toks.length === 2 && toks.every(t => /^(AS)?\d+$/i.test(t))) { busy('Comparing both networks…'); const html = await peer(+toks[0].replace(/\D/g, ''), +toks[1].replace(/\D/g, '')); if (my === seq) out.innerHTML = html; return; }
    if (toks.length === 1 && /^(AS)?\d+$/i.test(toks[0])) { busy('Looking up the network…'); const html = await asn(+toks[0].replace(/\D/g, '')); if (my === seq) out.innerHTML = html; return; }
    void asns;
    let q = toks[0];
    if (!IP.cidr(q)) {
      if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(q)) throw new Error('Type an IP address, a prefix like 192.0.2.0/24, a host name, or one or two AS numbers.');
      busy('Resolving ' + q + '…');
      const [a, aaaa] = await Promise.all([doh(q, 'A'), doh(q, 'AAAA')]);
      const ips = [...(a.Answer || []), ...(aaaa.Answer || [])].filter(x => x.type === 1 || x.type === 28).map(x => x.data);
      if (!ips.length) throw new Error(q + ' has no A or AAAA record.');
      busy('Looking up ' + ips[0] + '…');
      const html = await ipLook(ips[0], q, ips); if (my === seq) out.innerHTML = html; return;
    }
    busy('Looking up ' + q + '…');
    const html = await ipLook(q); if (my === seq) out.innerHTML = html;
  } catch (e) { if (my === seq) out.innerHTML = `<div class="err" role="alert">${esc(netError(e))}</div>`; }
}

async function ipLook(q, host, allIps) {
  const c = IP.cidr(q); const isIP = c.len === IP.bits(c.v);
  let prefix = isIP ? null : IP.str(c), origins = [];
  if (isIP) { const ni = await ripe('network-info', { resource: IP.fmt(c.v, c.addr) }); prefix = ni.prefix || null; origins = ni.asns || []; }
  const po = prefix ? await ripe('prefix-overview', { resource: prefix }) : null;
  if (po?.asns?.length) origins = po.asns.map(a => String(a.asn));
  const holders = Object.fromEntries((po?.asns || []).map(a => [String(a.asn), a.holder]));
  const [rpki, ptr] = await Promise.all([
    Promise.all(origins.map(a => ripe('rpki-validation', { resource: 'AS' + a, prefix }).catch(() => null))),
    isIP ? doh(IP.ptrName(c.v, c.addr), 'PTR').catch(() => null) : null
  ]);
  const ptrs = (ptr?.Answer || []).filter(x => x.type === 12).map(x => x.data.replace(/\.$/, ''));
  const kind = IP.classify(c.v, c.addr, isIP ? undefined : c.len);
  let h = `<div class="figs">
<div><b class="mono" style="font-size:clamp(20px,2.4vw,28px);overflow-wrap:anywhere;white-space:normal">${esc(isIP ? IP.fmt(c.v, c.addr) : IP.str(c))}</b><span>${host ? esc(host) + ' · ' : ''}${esc(kind)}</span></div>
<div><b class="mono" style="font-size:clamp(20px,2.4vw,28px)">${prefix ? esc(prefix) : '–'}</b><span>${prefix ? (po?.announced ? 'announced prefix' : 'covering block, not announced as is') : 'not seen in the global routing table'}</span></div>
<div><b>${origins.length ? origins.map(a => 'AS' + esc(a)).join(', ') : 'none'}</b><span>origin ${origins.length === 1 ? 'network' : 'networks'}${origins.length > 1 ? ' <span class="warn">(multiple origins)</span>' : ''}</span></div>
</div>`;
  h += `<div class="grid2">`;
  h += `<div class="panel"><h2>Routing</h2>${origins.length ? origins.map((a, i) => { const r = rpki[i]; return `<p>${asLink(a)} ${esc(holders[a] || '')}<br>${r ? rpkiPill(r.status) : ''} ${r?.validating_roas?.length ? `<span class="small muted">ROA ${r.validating_roas.map(v => esc(v.prefix) + ' max /' + esc(v.max_length) + ' AS' + esc(v.origin)).join('; ')}</span>` : ''}</p><p>${ext(a)}</p>`; }).join('') : '<p class="muted">No network announces this address space right now.</p>'}
${po?.block ? `<p class="small muted">Registry block ${esc(po.block.resource)}: ${esc(po.block.desc || po.block.name)}</p>` : ''}
${po?.related_prefixes?.length ? `<p class="small">Related prefixes: ${po.related_prefixes.slice(0, 12).map(p => `<a class="mono" href="#lookup?q=${encodeURIComponent(p)}">${esc(p)}</a>`).join(', ')}</p>` : ''}</div>`;
  h += `<div class="panel"><h2>Names and tools</h2>
${isIP ? `<p>Reverse DNS: ${ptrs.length ? ptrs.map(p => `<span class="mono">${esc(p)}</span>`).join(', ') : '<span class="muted">no PTR record</span>'}</p>` : ''}
${allIps && allIps.length > 1 ? `<p class="small">${esc(host)} also resolves to ${allIps.slice(1).map(i => `<a class="mono" href="#lookup?q=${encodeURIComponent(i)}">${esc(i)}</a>`).join(', ')}</p>` : ''}
<div class="row">${prefix ? `<a class="btn small" href="#subnet?q=${encodeURIComponent(prefix)}">Open ${esc(prefix)} in the subnet calculator</a>` : ''}
${isIP ? `<a class="btn small" href="#tcping?t=${encodeURIComponent(IP.fmt(c.v, c.addr))}&type=mtr&run=1">Trace to it from the world</a>` : ''}
<a class="btn small" href="https://stat.ripe.net/${encodeURIComponent(isIP ? IP.fmt(c.v, c.addr) : prefix || q)}" rel="noopener">RIPEstat page</a></div></div>`;
  return h + '</div>';
}

async function netOf(a) {
  /* netfac has no working ASN filter (local_asn is ignored and returns every row), so look it up by net_id */
  const [nets, ixl] = await Promise.all([pdb('net?asn=' + a), pdb('netixlan?asn=' + a)]);
  const net = nets[0] || null;
  const fac = net ? await pdb('netfac?net_id=' + net.id) : [];
  return { net, ixl: ixl || [], fac: fac || [] };
}
async function asn(a) {
  const [ov, ap, nb, p] = await Promise.all([
    ripe('as-overview', { resource: 'AS' + a }),
    ripe('announced-prefixes', { resource: 'AS' + a }).catch(() => ({ prefixes: [] })),
    ripe('asn-neighbours', { resource: 'AS' + a }).catch(() => ({ neighbours: [] })),
    netOf(a).catch(e => ({ err: e.message, ixl: [], fac: [] }))
  ]);
  const pf = ap.prefixes || [], v4 = pf.filter(x => !x.prefix.includes(':')), v6 = pf.filter(x => x.prefix.includes(':'));
  const n = p.net;
  const addr4 = v4.reduce((s, x) => s + 2 ** (32 - +x.prefix.split('/')[1]), 0);
  const up = (nb.neighbours || []).filter(x => x.type === 'left').sort((x, y) => y.power - x.power);
  const down = (nb.neighbours || []).filter(x => x.type === 'right').sort((x, y) => y.power - x.power);
  let h = `<div class="row" style="justify-content:space-between;margin-top:22px"><h2 style="margin:0">AS${a} ${esc(n?.name || ov.holder || '')}</h2>${ext(a)}</div>
<p class="muted">${esc(ov.holder || '')}${ov.block?.desc ? ' · ' + esc(ov.block.desc) : ''}${ov.announced ? '' : ' · <span class="warn">not announcing anything right now</span>'}</p>
<div class="figs"><div><b>${fmtNum(v4.length)}</b><span>IPv4 prefixes (${addr4 >= 1e6 ? (addr4 / 1e6).toFixed(1) + ' M' : fmtNum(addr4)} addresses)</span></div>
<div><b>${fmtNum(v6.length)}</b><span>IPv6 prefixes</span></div>
<div><b>${p.err ? '–' : fmtNum(p.ixl.filter(x => x.operational !== false).length)}</b><span>exchange ports on PeeringDB</span></div>
<div><b>${p.err ? '–' : fmtNum(p.fac.length)}</b><span>facilities on PeeringDB</span></div>
<div><b>${fmtNum(up.length)} / ${fmtNum(down.length)}</b><span>upstream / downstream neighbours seen</span></div></div>`;
  if (p.err) h += `<div class="err">${esc(p.err)}</div>`;
  h += '<div class="grid2">';
  if (n) {
    const kv = [['Type', n.info_type], ['Traffic', n.info_traffic], ['Ratio', n.info_ratio], ['Scope', n.info_scope], ['Peering policy', n.policy_general + (n.policy_url ? ` (<a href="${esc(n.policy_url)}" rel="noopener">policy</a>)` : '')], ['Max prefixes v4 / v6', `${n.info_prefixes4 ?? '–'} / ${n.info_prefixes6 ?? '–'}`], ['IRR as-set', n.irr_as_set ? `<span class="mono">${esc(n.irr_as_set)}</span>` : ''], ['Website', n.website ? `<a href="${esc(n.website)}" rel="noopener">${esc(n.website.replace(/^https?:\/\//, ''))}</a>` : ''], ['Looking glass', n.looking_glass ? `<a href="${esc(n.looking_glass)}" rel="noopener">open</a>` : '']].filter(x => x[1]);
    h += `<div class="panel"><h2>Peering profile</h2><table><tbody>${kv.map(([k, v]) => `<tr><th style="width:42%">${k}</th><td>${/<a |<span/.test(v) ? v : esc(v)}</td></tr>`).join('')}</tbody></table></div>`;
  } else h += `<div class="panel"><h2>Peering profile</h2><p class="muted">${p.err ? 'PeeringDB did not answer, so the peering profile is missing. Try again in a minute.' : 'This network has no PeeringDB record.'}</p></div>`;
  h += `<div class="panel"><h2>Most visible neighbours</h2><p class="small muted">From RIPE RIS. Upstream means seen to the left of AS${a} in AS paths.</p><div class="grid2" style="gap:8px"><div><h3>Upstream</h3>${up.slice(0, 8).map(x => `<div>${asLink(x.asn)} <span class="muted small">power ${x.power}</span></div>`).join('') || '<span class="muted">none seen</span>'}</div><div><h3>Downstream</h3>${down.slice(0, 8).map(x => `<div>${asLink(x.asn)} <span class="muted small">power ${x.power}</span></div>`).join('') || '<span class="muted">none seen</span>'}</div></div></div>`;
  h += '</div>';
  if (p.ixl.length) h += `<h2 style="margin-top:22px">Exchanges (${p.ixl.length})</h2><div class="scroll"><table class="stack"><thead><tr><th>Exchange</th><th class="n">Speed</th><th>IPv4</th><th>IPv6</th><th>Route server</th></tr></thead><tbody>${[...p.ixl].sort((x, y) => x.name.localeCompare(y.name)).map(x => `<tr><td>${esc(x.name)}${x.operational === false ? ' <span class="muted small">(not operational)</span>' : ''}</td><td class="n">${speed(x.speed)}</td><td class="mono small">${esc(x.ipaddr4 || '')}</td><td class="mono small">${esc(x.ipaddr6 || '')}</td><td>${x.is_rs_peer ? 'yes' : ''}</td></tr>`).join('')}</tbody></table></div>`;
  if (p.fac.length) h += `<h2 style="margin-top:22px">Facilities (${p.fac.length})</h2><details><summary>Show all facilities</summary><div class="scroll"><table class="stack"><thead><tr><th>Facility</th><th>City</th><th>Country</th></tr></thead><tbody>${[...p.fac].sort((x, y) => (x.country + x.city).localeCompare(y.country + y.city)).map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.city)}</td><td>${esc(x.country)}</td></tr>`).join('')}</tbody></table></div></details>`;
  if (pf.length) h += `<h2 style="margin-top:22px">Announced prefixes</h2><details><summary>Show ${fmtNum(pf.length)} prefixes</summary><pre>${pf.slice(0, 5000).map(x => esc(x.prefix)).join('\n')}</pre><button class="btn small" data-copy="pf">Copy list</button></details>`;
  setTimeout(() => { const b = $('#lk-out [data-copy=pf]'); if (b) b.onclick = () => copy(pf.map(x => x.prefix).join('\n'), 'Prefixes copied'); });
  h += `<p style="margin-top:18px"><a class="btn small" href="#lookup?q=AS${a}%20AS">Compare with another network…</a></p>`;
  return h;
}

async function peer(a, b) {
  const [A, B, oa, ob] = await Promise.all([netOf(a), netOf(b), ripe('as-overview', { resource: 'AS' + a }).catch(() => ({})), ripe('as-overview', { resource: 'AS' + b }).catch(() => ({}))]);
  const na = A.net?.name || oa.holder || 'AS' + a, nbn = B.net?.name || ob.holder || 'AS' + b;
  const ixA = new Map(), ixB = new Map();
  for (const x of A.ixl) { if (!ixA.has(x.ix_id)) ixA.set(x.ix_id, []); ixA.get(x.ix_id).push(x); }
  for (const x of B.ixl) { if (!ixB.has(x.ix_id)) ixB.set(x.ix_id, []); ixB.get(x.ix_id).push(x); }
  const commonIx = [...ixA.keys()].filter(k => ixB.has(k)).map(k => ({ id: k, name: ixA.get(k)[0].name, a: ixA.get(k), b: ixB.get(k) })).sort((x, y) => x.name.localeCompare(y.name));
  const facA = new Map(A.fac.map(f => [f.fac_id, f])), facB = new Set(B.fac.map(f => f.fac_id));
  const commonFac = [...facA.values()].filter(f => facB.has(f.fac_id)).sort((x, y) => (x.country + x.city + x.name).localeCompare(y.country + y.city + y.name));
  const pol = n => n ? `${esc(n.policy_general || 'unknown')} policy${n.info_prefixes4 ? `, max ${n.info_prefixes4} v4 / ${n.info_prefixes6 ?? '–'} v6 prefixes` : ''}${n.irr_as_set ? `, as-set <span class="mono">${esc(n.irr_as_set)}</span>` : ''}` : 'no PeeringDB record';
  const rs = commonIx.filter(x => x.a.some(p => p.is_rs_peer) && x.b.some(p => p.is_rs_peer));
  const cities = new Set(commonFac.map(f => f.city + ', ' + f.country));
  let h = `<h2 style="margin-top:22px">${asLink(a)} ${esc(na)} and ${asLink(b)} ${esc(nbn)}</h2>
<div class="figs"><div><b class="${commonIx.length ? 'ok' : ''}">${commonIx.length}</b><span>exchanges in common</span></div>
<div><b>${rs.length}</b><span>where both use the route servers</span></div>
<div><b class="${commonFac.length ? 'ok' : ''}">${commonFac.length}</b><span>facilities in common</span></div>
<div><b>${cities.size}</b><span>cities for a private interconnect</span></div></div>
<div class="grid2"><div class="panel"><h3>AS${a} ${esc(na)}</h3><p class="small">${pol(A.net)}</p><p class="small muted">${A.ixl.length} exchange ports, ${A.fac.length} facilities</p></div><div class="panel"><h3>AS${b} ${esc(nbn)}</h3><p class="small">${pol(B.net)}</p><p class="small muted">${B.ixl.length} exchange ports, ${B.fac.length} facilities</p></div></div>`;
  if (!A.net || !B.net) h += `<p class="warn" style="margin-top:12px">${!A.net ? 'AS' + a : 'AS' + b} has no PeeringDB record, so shared locations can't be listed.</p>`;
  const ports = (L) => L.map(p => `<div class="mono small">${esc(p.ipaddr4 || '')}${p.ipaddr6 ? '<br>' + esc(p.ipaddr6) : ''} <span class="muted">${speed(p.speed)}${p.is_rs_peer ? ' RS' : ''}</span></div>`).join('');
  if (commonIx.length) h += `<h2 style="margin-top:22px">Shared exchanges</h2><p class="note">Peer here over the exchange, directly or through route servers (RS). Addresses are each side's port on the peering LAN.</p><div class="scroll"><table class="stack"><thead><tr><th>Exchange</th><th>AS${a}</th><th>AS${b}</th></tr></thead><tbody>${commonIx.map(x => `<tr><td><a href="https://www.peeringdb.com/ix/${x.id}" rel="noopener">${esc(x.name)}</a></td><td>${ports(x.a)}</td><td>${ports(x.b)}</td></tr>`).join('')}</tbody></table></div>`;
  if (commonFac.length) h += `<h2 style="margin-top:22px">Shared facilities</h2><p class="note">Both networks list presence in these buildings, so a cross-connect is possible.</p><div class="scroll"><table class="stack"><thead><tr><th>Facility</th><th>City</th><th>Country</th></tr></thead><tbody>${commonFac.map(f => `<tr><td><a href="https://www.peeringdb.com/fac/${f.fac_id}" rel="noopener">${esc(f.name)}</a></td><td>${esc(f.city)}</td><td>${esc(f.country)}</td></tr>`).join('')}</tbody></table></div>`;
  if (!commonIx.length && !commonFac.length && A.net && B.net) h += `<p style="margin-top:16px">No shared exchange or facility is listed. Transit, a remote-peering provider or a new presence would be needed.</p>`;
  return h;
}
}
