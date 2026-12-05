/* ---------- CIDR aggregation, overlap and subtraction ---------- */
{
const SAMPLE = `# paste anything: CIDRs, bare IPs, ranges, "ip mask" pairs, log lines
10.1.0.0/24
10.1.1.0/24
10.1.2.0/23
10.1.3.17
192.168.0.0 255.255.255.128
192.168.0.128/25
172.16.0.10 - 172.16.0.40
203.0.113.0/24  # docs net
203.0.113.64/26
2001:db8:0:0::/64
2001:db8:0:1::/64
garbage line that is ignored`;
let fmt = 'cidr';
const FMTS = { cidr: 'CIDR', mask: 'IP and mask', ios: 'Cisco prefix-list', junos: 'Junos prefix-list', range: 'Ranges' };
tool({
  id: 'cidr', nav: 'CIDR tools', title: 'Aggregate and compare prefix lists',
  html: `
<div class="head"><div><h1 id="h-cidr">Shrink a messy prefix list</h1>
<p>Paste addresses in any format. Get the smallest equivalent list, see duplicates and overlaps, subtract an exclusion list, and copy it out as a ready-made prefix-list.</p></div></div>
<div class="grid2">
 <div><label for="ag-in">Prefixes, one per line</label><textarea id="ag-in" spellcheck="false" style="min-height:260px"></textarea></div>
 <div><label for="ag-ex">Exclude these (optional)</label><textarea id="ag-ex" spellcheck="false" style="min-height:260px" placeholder="10.1.3.0/28"></textarea></div>
</div>
<div class="opts"><div><label id="ag-f-l">Output as</label><div class="seg" id="ag-f" role="group" aria-labelledby="ag-f-l"></div></div>
<div style="width:13em"><label for="ag-name">List name</label><input type="text" id="ag-name" value="CUSTOMER-IN" spellcheck="false"></div></div>
<div id="ag-out" aria-live="polite"></div>`,
  init(root) {
    $('#ag-f', root).innerHTML = Object.entries(FMTS).map(([k, l]) => `<button type="button" data-v="${k}">${l}</button>`).join('');
    $('#ag-f', root).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; fmt = b.dataset.v; run(); });
    $('#ag-in', root).value = store.get('ag-in', SAMPLE);
    ['ag-in', 'ag-ex', 'ag-name'].forEach(id => $('#' + id, root).addEventListener('input', () => { store.set('ag-in', $('#ag-in').value); run(); }));
    run();
  }
});
function out(list) {
  const name = $('#ag-name').value.trim() || 'LIST';
  return list.map((p, i) => {
    const s = IP.str(p);
    if (fmt === 'mask') return p.v === 4 ? IP.fmt4(p.n) + ' ' + IP.fmt4(IP.mask(p.len, 4)) : s;
    if (fmt === 'ios') return `${p.v === 4 ? 'ip' : 'ipv6'} prefix-list ${name}${p.v === 6 ? '-V6' : ''} seq ${(i + 1) * 5} permit ${s}`;
    if (fmt === 'range') return IP.fmt(p.v, p.n) + ' - ' + IP.fmt(p.v, IP.last(p));
    return s;
  }).join('\n');
}
function run() {
  $$('#ag-f button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === fmt));
  const { list, bad } = IP.extract($('#ag-in').value);
  const ex = IP.extract($('#ag-ex').value).list;
  const agg = ex.length ? IP.subtract(list, ex) : IP.aggregate(list);
  /* duplicates and overlaps */
  const seen = new Map(), dups = [], over = [];
  for (const p of list) { const k = IP.str(p); if (seen.has(k)) dups.push(k); else seen.set(k, p); }
  const uniq = [...seen.values()].sort((a, b) => a.v - b.v || (a.n < b.n ? -1 : a.n > b.n ? 1 : a.len - b.len));
  for (let i = 0; i < uniq.length; i++) for (let j = i + 1; j < uniq.length && j < i + 400; j++) { if (uniq[j].v !== uniq[i].v || uniq[j].n > IP.last(uniq[i])) break; if (IP.contains(uniq[i], uniq[j])) over.push([IP.str(uniq[j]), IP.str(uniq[i])]); }
  const count = (L, v) => L.filter(p => p.v === v).reduce((s, p) => s + (1n << BigInt(IP.bits(v) - p.len)), 0n);
  const c4 = count(agg, 4);
  let text = out(agg);
  if (fmt === 'junos') text = `policy-options {\n    prefix-list ${$('#ag-name').value.trim() || 'LIST'} {\n${agg.map(p => '        ' + IP.str(p) + ';').join('\n')}\n    }\n}`;
  const savedPct = list.length ? Math.round((1 - agg.length / list.length) * 100) : 0;
  $('#ag-out').innerHTML = `
<div class="figs"><div><b>${list.length} → ${agg.length}</b><span>entries in, entries out${savedPct > 0 ? ` (${savedPct}% shorter)` : ''}</span></div>
<div><b>${fmtNum(c4)}</b><span>IPv4 addresses covered</span></div>
<div><b class="${dups.length ? 'warn' : ''}">${dups.length}</b><span>exact duplicates</span></div>
<div><b class="${over.length ? 'warn' : ''}">${over.length}</b><span>prefixes inside another</span></div>
<div><b class="${bad.length ? 'bad' : ''}">${bad.length}</b><span>lines ignored</span></div></div>
<div class="grid2"><div><div class="row" style="justify-content:space-between"><h2 style="margin:0">Result</h2><button class="btn small" id="ag-copy">Copy</button></div><pre id="ag-res">${esc(text) || '<span class="muted">Nothing yet</span>'}</pre></div>
<div>${over.length ? `<h2>Overlaps</h2><div class="scroll" style="max-height:300px;overflow-y:auto"><table><thead><tr><th>Prefix</th><th>is inside</th></tr></thead><tbody>${over.slice(0, 300).map(([a, b]) => `<tr><td class="mono small">${esc(a)}</td><td class="mono small">${esc(b)}</td></tr>`).join('')}</tbody></table></div>` : '<h2>Overlaps</h2><p class="muted">None. No prefix sits inside another.</p>'}
${dups.length ? `<p class="small">Duplicates: <span class="mono">${dups.slice(0, 40).map(esc).join(', ')}</span></p>` : ''}
${bad.length ? `<details><summary>${bad.length} ignored line${bad.length > 1 ? 's' : ''}</summary><pre>${bad.slice(0, 200).map(esc).join('\n')}</pre></details>` : ''}</div></div>`;
  $('#ag-copy').onclick = () => copy(text, `${agg.length} entries copied`);
}
}
