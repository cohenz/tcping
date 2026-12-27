/* ---------- subnet calculator (IPv4 + IPv6) ---------- */
{
const st = { p: null, split: null };
tool({
  id: 'subnet', nav: 'Subnets', title: 'Subnet calculator',
  html: `
<div class="head"><div><h1 id="h-subnet">Subnet calculator</h1>
<p>IPv4 or IPv6, in CIDR, mask or wildcard form. Drag the slider to resize the network and watch the bits move; split it into smaller subnets below.</p></div></div>
<form class="cmd" id="sn-form" autocomplete="off"><input type="text" id="sn-q" aria-label="Address with prefix length, mask or wildcard" placeholder="10.20.30.40/22" spellcheck="false" autocapitalize="off"><button class="btn go" type="submit">Calculate</button></form>
<div class="row" style="margin-top:12px"><span class="note">Try</span>${['192.168.10.77/26', '10.0.0.0 255.255.248.0', '172.16.5.4 0.0.3.255', '100.64.12.9/10', '2001:db8:abcd:12::1/56', 'fe80::1ff:fe23:4567:890a/64'].map(x => `<button class="chip mono" data-q="${x}">${x}</button>`).join('')}</div>
<div id="sn-err"></div><div id="sn-out"><div class="panel" style="margin-top:20px"><div id="sn-top"></div><label for="sn-len" id="sn-lenl" style="margin-top:10px">Prefix length</label><input type="range" id="sn-len" min="0" max="32" value="24"></div><div id="sn-rest"></div></div>`,
  init(root) {
    $('#sn-form', root).addEventListener('submit', e => { e.preventDefault(); calc(true); });
    $('#sn-q', root).addEventListener('input', () => calc(true, true));
    root.addEventListener('click', e => { const b = e.target.closest('button[data-q]'); if (b) { $('#sn-q').value = b.dataset.q; calc(true); } });
    root.addEventListener('input', e => {
      if (e.target.id === 'sn-len') { const p = st.p; const len = +e.target.value; $('#sn-q').value = IP.fmt(p.v, p.addr) + '/' + len; calc(true); }
      if (e.target.id === 'sn-split') { st.split = +e.target.value; renderSplit(); }
    });
  },
  open(q) { if (q.q) $('#sn-q').value = q.q; if (!$('#sn-q').value) $('#sn-q').value = '10.20.30.40/22'; calc(!!q.q && false); }
});
function calc(push, typing) {
  const p = IP.cidr($('#sn-q').value);
  if (!p) { if (!typing) $('#sn-err').innerHTML = `<div class="err" role="alert">That isn't an address I can read. Try 10.0.0.0/24, 10.0.0.0 255.255.255.0 or 2001:db8::/48.</div>`; return; }
  st.p = p; $('#sn-err').innerHTML = '';
  if (push) Router.set('subnet', { q: $('#sn-q').value.trim() });
  render();
}
function render() {
  const p = st.p, v = p.v, B = IP.bits(v), last = IP.last(p), size = 1n << BigInt(B - p.len);
  const f = n => IP.fmt(v, n);
  const mask = IP.mask(p.len, v), wild = IP.all(v) ^ mask;
  let usable, first, lastU;
  if (v === 4) {
    if (p.len >= 31) { usable = size; first = p.n; lastU = last; } else { usable = size - 2n; first = p.n + 1n; lastU = last - 1n; }
  } else { usable = size; first = p.n; lastU = last; }
  const big = n => n > 10n ** 15n ? '2^' + (B - p.len) : fmtNum(n);
  /* bit ruler */
  let bits = '';
  const ab = p.addr.toString(2).padStart(B, '0');
  for (let i = 0; i < B; i++) bits += `<i class="${i < p.len ? 'net' : 'host'}" title="bit ${i + 1}">${ab[i]}</i>`;
  const kv = [
    ['Network', f(p.n) + '/' + p.len],
    v === 4 ? ['Broadcast', p.len >= 31 ? 'none (/31 and /32)' : f(last)] : ['Last address', f(last)],
    ['First usable', f(first)], ['Last usable', f(lastU)],
    [v === 4 ? 'Usable hosts' : 'Addresses', big(usable)],
    ...(v === 4 ? [['Netmask', f(mask)], ['Wildcard', f(wild)], ['Address as integer', fmtNum(p.addr)], ['Hex', '0x' + p.addr.toString(16).padStart(8, '0')]] : [['Expanded', IP.full6(p.n)], ['/64 subnets inside', p.len <= 64 ? big(1n << BigInt(64 - p.len)) : 'smaller than a /64']]),
    ['Type', IP.classify(v, p.n, p.len)],
    ['Reverse zone', IP.ptrZone(p)]
  ];
  const sup = p.len > 0 ? { v, n: p.n & IP.mask(p.len - 1, v), len: p.len - 1 } : null;
  const maxSplit = Math.min(B, p.len + 16);
  if (!st.split || st.split <= p.len || st.split > maxSplit) st.split = Math.min(maxSplit, v === 4 ? Math.min(32, p.len + 2) : (p.len < 64 ? Math.min(64, p.len + 8) : p.len + 2));
  if (st.split > B) st.split = B;
  $('#sn-top').innerHTML = `
 <div class="row" style="justify-content:space-between;align-items:baseline"><div><b class="mono" style="font-size:clamp(22px,3vw,34px);overflow-wrap:anywhere">${esc(f(p.n))}<span style="color:var(--c1)">/${p.len}</span></b> <span class="muted">${esc(IP.classify(v, p.n, p.len))}</span></div><div class="muted">${v === 4 ? big(usable) + ' usable hosts' : big(size) + ' addresses'}</div></div>
 <div class="bits${v === 6 ? ' v6' : ''}" aria-hidden="true">${bits}</div>
 <div class="row small muted" style="justify-content:space-between"><span><span class="dot" style="background:var(--c1)"></span>network bits (${p.len})</span><span><span class="dot" style="background:var(--panel2);border:1px solid var(--rule)"></span>host bits (${B - p.len})</span></div>`;
  const sl = $('#sn-len'); sl.max = B; sl.value = p.len; sl.setAttribute('aria-valuetext', '/' + p.len); $('#sn-lenl').textContent = 'Prefix length /' + p.len;
  $('#sn-rest').innerHTML = `
<div class="grid2" style="margin-top:18px">
 <div><table><tbody>${kv.map(([k, x]) => `<tr><th style="width:40%">${k}</th><td class="mono" style="overflow-wrap:anywhere">${esc(x)}</td></tr>`).join('')}</tbody></table>
 <div class="row" style="margin-top:12px"><button class="btn small" id="sn-copy">Copy summary</button>${sup ? `<button class="btn small" data-q="${esc(IP.str(sup))}">Supernet ${esc(IP.str(sup))}</button>` : ''}<a class="btn small" href="#lookup?q=${encodeURIComponent(IP.str(p))}">Who routes it?</a></div></div>
 <div><h2>Split into smaller subnets</h2>${p.len < B ? `<label for="sn-split">Subnet size /<span id="sn-sl">${st.split}</span></label><input type="range" id="sn-split" min="${p.len + 1}" max="${maxSplit}" value="${st.split}"><div id="sn-list"></div>` : '<p class="muted">A single address can’t be split.</p>'}</div>
</div>`;
  $('#sn-copy').onclick = () => copy([...kv.map(([k, x]) => k.padEnd(20) + x), ...Brand.sign(shortFor('subnet', { q: IP.str(p) }))].join('\n'), 'Summary copied');
  if (p.len < B) renderSplit();
}
function renderSplit() {
  const p = st.p, v = p.v, B = IP.bits(v), s = st.split; if (!s) return;
  $('#sn-sl').textContent = s;
  const count = 1n << BigInt(s - p.len), step = 1n << BigInt(B - s);
  const show = count > 256n ? 256 : Number(count);
  let rows = '';
  for (let i = 0; i < show; i++) { const n = p.n + step * BigInt(i); rows += `<tr><td class="n">${i + 1}</td><td class="mono">${esc(IP.fmt(v, n))}/${s}</td>${v === 4 ? `<td class="mono small">${esc(IP.fmt4(n))} – ${esc(IP.fmt4(n + step - 1n))}</td>` : ''}</tr>`; }
  $('#sn-list').innerHTML = `<p class="small muted">${fmtNum(count)} subnets of /${s}${v === 4 ? `, ${fmtNum(s >= 31 ? step : step - 2n)} usable hosts each` : ''}${count > 256n ? '. Showing the first 256.' : ''}</p>
<div class="scroll" style="max-height:340px;overflow-y:auto"><table><thead><tr><th class="n">#</th><th>Subnet</th>${v === 4 ? '<th>Range</th>' : ''}</tr></thead><tbody>${rows}</tbody></table></div>
<button class="btn small" id="sn-cpl" style="margin-top:8px">Copy list</button>`;
  $('#sn-cpl').onclick = () => { const L = []; for (let i = 0n; i < (count > 65536n ? 65536n : count); i++) L.push(IP.fmt(v, p.n + step * i) + '/' + s); copy(L.join('\n'), `${L.length} subnets copied`); };
}
}
