/* ---------- MTU / MSS overhead stack ---------- */
{
const pad = (x, b) => Math.ceil(x / b) * b;
const LAYERS = {
  pppoe: { name: 'PPPoE', c: '#c9b8f5', f: x => x + 8, note: 'PPPoE 6 + PPP 2 bytes' },
  mpls: { name: 'MPLS label', c: '#e0d6fb', f: x => x + 4, note: '4 bytes per label' },
  ipv4: { name: 'IP-in-IP (IPv4)', c: '#a58bee', f: x => x + 20, note: 'outer IPv4 20' },
  ipv6: { name: 'IPv6 outer header', c: '#b9a2f3', f: x => x + 40, note: 'outer IPv6 40' },
  gre: { name: 'GRE over IPv4', c: '#f4b6d2', f: x => x + 24, note: 'IPv4 20 + GRE 4' },
  grekey: { name: 'GRE with key over IPv4', c: '#f4b6d2', f: x => x + 28, note: 'IPv4 20 + GRE 8' },
  gre6: { name: 'GRE over IPv6', c: '#eb9cc0', f: x => x + 44, note: 'IPv6 40 + GRE 4' },
  vxlan: { name: 'VXLAN over IPv4', c: '#9fd8c9', f: x => x + 50, note: 'IPv4 20 + UDP 8 + VXLAN 8 + inner Ethernet 14', l2: true },
  vxlan6: { name: 'VXLAN over IPv6', c: '#7fcab6', f: x => x + 70, note: 'IPv6 40 + UDP 8 + VXLAN 8 + inner Ethernet 14', l2: true },
  geneve: { name: 'GENEVE over IPv4 (no options)', c: '#bfe6dc', f: x => x + 50, note: 'IPv4 20 + UDP 8 + GENEVE 8 + inner Ethernet 14', l2: true },
  dot1q: { name: 'Inner 802.1Q tag', c: '#d9d3e8', f: x => x + 4, note: '4 bytes, for tagged frames inside an overlay' },
  wg: { name: 'WireGuard over IPv4', c: '#ffd19e', f: x => 20 + 8 + 16 + pad(x, 16) + 16, note: 'IPv4 20 + UDP 8 + header 16 + tag 16, payload padded to 16' },
  wg6: { name: 'WireGuard over IPv6', c: '#ffc07a', f: x => 40 + 8 + 16 + pad(x, 16) + 16, note: 'IPv6 40 + UDP 8 + header 16 + tag 16, payload padded to 16' },
  espgcm: { name: 'IPsec ESP tunnel, AES-GCM', c: '#ffa552', f: x => 20 + 8 + 8 + pad(x + 2, 4) + 16, note: 'IPv4 20 + ESP 8 + IV 8 + trailer 2 + pad to 4 + ICV 16' },
  espcbc: { name: 'IPsec ESP tunnel, AES-CBC + SHA-256', c: '#ff8a4c', f: x => 20 + 8 + 16 + pad(x + 2, 16) + 16, note: 'IPv4 20 + ESP 8 + IV 16 + trailer 2 + pad to 16 + ICV 16' },
  espsha1: { name: 'IPsec ESP tunnel, AES-CBC + SHA-1', c: '#ff7a3d', f: x => 20 + 8 + 16 + pad(x + 2, 16) + 12, note: 'IPv4 20 + ESP 8 + IV 16 + trailer 2 + pad to 16 + ICV 12' },
  esptgcm: { name: 'IPsec ESP transport, AES-GCM', c: '#ffbe85', f: x => 8 + 8 + pad(x - 20 + 2, 4) + 16 + 20, note: 'keeps the inner IPv4 header; ESP 8 + IV 8 + pad + ICV 16' },
  natt: { name: 'NAT-T UDP (IPsec)', c: '#ffcfb8', f: x => x + 8, note: 'UDP 8 between outer IP and ESP' },
  gtpu: { name: 'GTP-U over IPv4', c: '#d7a6ef', f: x => x + 36, note: 'IPv4 20 + UDP 8 + GTP 8' },
  lisp: { name: 'LISP over IPv4', c: '#e6c3f6', f: x => x + 36, note: 'IPv4 20 + UDP 8 + LISP 8' }
};
const PRESETS = {
  'GRE over IPsec (DMVPN)': [1500, ['espcbc', 'gre']],
  'WireGuard': [1500, ['wg']],
  'VXLAN fabric': [1500, ['vxlan']],
  'PPPoE DSL': [1500, ['pppoe']],
  'MPLS L3VPN, 2 labels': [1500, ['mpls', 'mpls']],
  'IPsec with NAT-T': [1500, ['natt', 'espgcm']],
  'PPPoE + GRE over IPsec': [1500, ['pppoe', 'espgcm', 'gre']],
  'Jumbo VXLAN': [9000, ['vxlan']]
};
const st = store.get('mtu', { mtu: 1500, stack: ['espcbc', 'gre'] });
tool({
  id: 'mtu', nav: 'MTU & MSS', title: 'MTU and MSS overhead stack',
  html: `
<div class="head"><div><h1 id="h-mtu">How big can the packet be inside the tunnel?</h1>
<p>Stack up encapsulations over a link and get the largest inner packet, the TCP MSS to clamp to, and the interface commands. IPsec padding and WireGuard padding are counted exactly, not guessed.</p></div></div>
<div class="split">
<div>
 <div class="opts" style="margin-top:0"><div style="width:9em"><label for="mt-mtu">Link MTU (IP)</label><input type="number" id="mt-mtu" min="576" max="65535" inputmode="numeric"></div>
 <div><label for="mt-add">Add a layer</label><select id="mt-add"><option value="">Choose…</option>${Object.entries(LAYERS).map(([k, l]) => `<option value="${k}">${l.name}</option>`).join('')}</select></div></div>
 <p class="note" style="margin:10px 0 6px">Outermost layer first, as the packet appears on the wire.</p>
 <div class="layers" id="mt-layers"></div>
 <label style="margin-top:14px">Presets</label><div class="chips" id="mt-pre">${Object.keys(PRESETS).map(p => `<button class="chip" data-p="${p}">${p}</button>`).join('')}</div>
</div>
<div id="mt-out" aria-live="polite"></div>
</div>`,
  init(root) {
    $('#mt-mtu', root).value = st.mtu;
    $('#mt-mtu', root).addEventListener('input', e => { st.mtu = +e.target.value || 1500; run(false); });
    $('#mt-add', root).addEventListener('change', e => { if (e.target.value) { st.stack.push(e.target.value); e.target.value = ''; run(); } });
    $('#mt-pre', root).addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (!b) return; const [m, s] = PRESETS[b.dataset.p]; st.mtu = m; st.stack = [...s]; $('#mt-mtu').value = m; run(); });
    $('#mt-layers', root).addEventListener('click', e => {
      const b = e.target.closest('button[data-a]'); if (!b) return; const i = +b.dataset.i;
      if (b.dataset.a === 'x') st.stack.splice(i, 1);
      if (b.dataset.a === 'u' && i > 0) [st.stack[i - 1], st.stack[i]] = [st.stack[i], st.stack[i - 1]];
      run(); $(`#mt-layers button[data-a="${b.dataset.a}"][data-i="${Math.max(0, b.dataset.a === 'u' ? i - 1 : i)}"]`)?.focus();
    });
    run();
  }
});
function outer(x) { let s = x; for (let i = st.stack.length - 1; i >= 0; i--) s = LAYERS[st.stack[i]].f(s); return s; }
function run(layers = true) {
  store.set('mtu', st);
  if (layers) $('#mt-layers').innerHTML = st.stack.length ? st.stack.map((k, i) => `<div class="layer"><i style="background:${LAYERS[k].c}"></i><div><b>${esc(LAYERS[k].name)}</b><div class="small muted">${esc(LAYERS[k].note)}</div></div><button class="btn small" data-a="u" data-i="${i}" aria-label="Move ${esc(LAYERS[k].name)} outward" ${i ? '' : 'disabled'}>↑</button><button class="btn small" data-a="x" data-i="${i}" aria-label="Remove ${esc(LAYERS[k].name)}">×</button></div>`).join('') : '<p class="muted">No layers: the inner packet is the link MTU. Add one above.</p>';
  const M = Math.max(68, Math.min(65535, st.mtu));
  let x = M; while (x > 0 && outer(x) > M) x--;
  const l2 = st.stack.some(k => LAYERS[k].l2);
  /* overhead per layer at that size */
  const seg = []; let s = x; for (let i = st.stack.length - 1; i >= 0; i--) { const n = LAYERS[st.stack[i]].f(s); seg.unshift({ k: st.stack[i], b: n - s }); s = n; }
  const slack = M - s;
  const ipMtu = x;
  const mss4 = ipMtu - 40, mss6 = ipMtu - 60;
  const total = M;
  const bar = [...seg.map(g => `<div style="flex:${g.b} 1 0;background:${LAYERS[g.k].c}" title="${esc(LAYERS[g.k].name)}: ${g.b} bytes">${g.b}</div>`), `<div style="flex:${ipMtu} 1 0;background:var(--ink);color:var(--bg)">inner IP ${ipMtu}</div>`, ...(slack ? [`<div style="flex:${slack} 1 0;background:var(--panel2);color:var(--mute)" title="unused because of cipher padding">${slack}</div>`] : [])];
  void total;
  $('#mt-out').innerHTML = `
<div class="figs" style="margin-top:0"><div><b style="font-size:clamp(34px,5vw,56px)">${ipMtu}</b><span>largest inner IP packet (ip mtu)</span></div>
<div><b>${mss4}</b><span>TCP MSS over IPv4</span></div><div><b>${mss6}</b><span>TCP MSS over IPv6</span></div><div><b>${M - ipMtu}</b><span>bytes of overhead</span></div></div>
<div class="stackbar" role="img" aria-label="Packet at maximum size: ${seg.map(g => LAYERS[g.k].name + ' ' + g.b + ' bytes').join(', ')}, inner packet ${ipMtu} bytes">${bar.join('')}</div>
<p class="note">${l2 ? 'This stack carries Ethernet frames; the overlay overhead above already includes the 14-byte inner Ethernet header. ' : ''}${slack ? `${slack} byte${slack > 1 ? 's' : ''} of the link stay unused at this size because the cipher pads to its block size. ` : ''}Check the path with <code>ping -M do -s ${ipMtu - 28} host</code> on Linux or <code>ping -f -l ${ipMtu - 28} host</code> on Windows.</p>
<h2 style="margin-top:18px">Config to match</h2>
<div class="row" style="justify-content:space-between"><span class="small muted">Cisco IOS tunnel or SVI</span><button class="btn small" id="mt-cp">Copy</button></div>
<pre id="mt-cfg">interface Tunnel0
 ip mtu ${ipMtu}
 ip tcp adjust-mss ${mss4}
 ipv6 mtu ${Math.max(1280, ipMtu)}
 ipv6 tcp adjust-mss ${Math.max(1220, mss6)}</pre>
${ipMtu < 1280 ? '<p class="bad small">Below 1280 bytes: IPv6 will not work over this path without fragmentation underneath.</p>' : ''}
<pre># Linux (WireGuard, VXLAN or GRE device)
ip link set dev tun0 mtu ${ipMtu}
iptables -t mangle -A FORWARD -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss ${mss4}</pre>`;
  $('#mt-cp').onclick = () => copy($('#mt-cfg').textContent, 'Config copied');
}
}

/* ---------- throughput, BDP and transfer time ---------- */
{
const st = store.get('bdp', { bw: 1, unit: 'Gbps', rtt: 80, loss: 0.01, mss: 1460, win: 64, size: 10 });
tool({
  id: 'bdp', nav: 'Throughput', title: 'Throughput and window calculator',
  html: `
<div class="head"><div><h1 id="h-bdp">Why is this transfer slow?</h1>
<p>Bandwidth, round trip and packet loss decide how fast one TCP flow can go. See which one is holding you back, the window you need, and how long a file will take.</p></div></div>
<div class="split">
<div class="panel">
 <div class="grid2" style="gap:12px">
  <div><label for="bd-bw">Link speed</label><div class="row" style="flex-wrap:nowrap"><input type="number" id="bd-bw" min="0" step="any" inputmode="decimal"><select id="bd-unit" style="width:7em" aria-label="Link speed unit"><option>Mbps</option><option>Gbps</option></select></div></div>
  <div><label for="bd-rtt">Round trip (ms)</label><input type="number" id="bd-rtt" min="0" step="any" inputmode="decimal"></div>
  <div><label for="bd-loss">Packet loss (%)</label><input type="number" id="bd-loss" min="0" max="100" step="any" inputmode="decimal"></div>
  <div><label for="bd-mss">MSS (bytes)</label><input type="number" id="bd-mss" min="100" max="9000" inputmode="numeric"></div>
  <div><label for="bd-win">Receive window (KB)</label><input type="number" id="bd-win" min="1" step="any" inputmode="decimal"></div>
  <div><label for="bd-size">File size (GB)</label><input type="number" id="bd-size" min="0" step="any" inputmode="decimal"></div>
 </div>
 <label style="margin-top:12px">Typical round trips</label><div class="chips" id="bd-pre"><button class="chip" data-r="1">Same metro 1 ms</button><button class="chip" data-r="25">Across Europe 25 ms</button><button class="chip" data-r="75">US coast to coast 75 ms</button><button class="chip" data-r="150">Frankfurt to Singapore 150 ms</button><button class="chip" data-r="600">Geostationary satellite 600 ms</button></div>
</div>
<div id="bd-out" aria-live="polite"></div>
</div>`,
  init(root) {
    const ids = { bw: 'bd-bw', unit: 'bd-unit', rtt: 'bd-rtt', loss: 'bd-loss', mss: 'bd-mss', win: 'bd-win', size: 'bd-size' };
    for (const [k, id] of Object.entries(ids)) { const e = $('#' + id, root); e.value = st[k]; e.addEventListener('input', () => { st[k] = k === 'unit' ? e.value : +e.value; run(); }); }
    $('#bd-pre', root).addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (b) { st.rtt = +b.dataset.r; $('#bd-rtt').value = st.rtt; run(); } });
    run();
  }
});
const rate = bps => bps >= 1e9 ? (bps / 1e9).toFixed(bps >= 1e10 ? 0 : 2) + ' Gbps' : bps >= 1e6 ? (bps / 1e6).toFixed(bps >= 1e8 ? 0 : 1) + ' Mbps' : (bps / 1e3).toFixed(0) + ' kbps';
const dur = s => !isFinite(s) ? 'never' : s < 60 ? s.toFixed(1) + ' s' : s < 3600 ? Math.floor(s / 60) + ' min ' + Math.round(s % 60) + ' s' : s < 86400 * 2 ? Math.floor(s / 3600) + ' h ' + Math.round(s % 3600 / 60) + ' min' : (s / 86400).toFixed(1) + ' days';
function run() {
  store.set('bdp', st);
  const link = (st.bw || 0) * (st.unit === 'Gbps' ? 1e9 : 1e6), rtt = Math.max(0.01, st.rtt || 0) / 1000, p = Math.max(0, st.loss || 0) / 100, mss = st.mss || 1460, win = (st.win || 64) * 1024;
  const bdp = link * rtt / 8;
  const wlim = win * 8 / rtt;
  const mathis = p > 0 ? (mss * 8 / rtt) * (1.22 / Math.sqrt(p)) : Infinity;
  const ach = Math.min(link, wlim, mathis);
  const by = ach === link ? 'the link speed' : ach === wlim ? 'the receive window' : 'packet loss';
  const scale = bdp > 65535 ? Math.ceil(Math.log2(bdp / 65535)) : 0;
  const bytes = (st.size || 0) * 1e9;
  const rows = [['Link speed', link, 'var(--c1)'], ['Window limit', wlim, 'var(--c2)'], ['Loss limit (Mathis)', mathis, 'var(--c3)']];
  const mx = Math.max(...rows.map(r => isFinite(r[1]) ? r[1] : 0), 1);
  $('#bd-out').innerHTML = `
<div class="figs" style="margin-top:0"><div><b style="font-size:clamp(34px,5vw,56px)">${rate(ach)}</b><span>best one TCP flow can do, limited by ${by}</span></div>
<div><b>${dur(bytes * 8 / ach)}</b><span>to move ${st.size} GB at that rate</span></div></div>
${rows.map(([l, v, c]) => `<div style="display:grid;grid-template-columns:minmax(0,9em) minmax(0,1fr) auto;gap:10px;align-items:center;margin:8px 0"><span class="small">${l}</span><div style="background:var(--bg2);border-radius:6px;height:22px"><div style="height:100%;border-radius:6px;width:${isFinite(v) ? Math.max(1, v / mx * 100) : 100}%;background:${c};opacity:${v === ach ? 1 : .45}"></div></div><span class="small mono" style="white-space:nowrap">${isFinite(v) ? rate(v) : 'no limit'}</span></div>`).join('')}
<div class="figs"><div><b>${fmtBytes(bdp)}</b><span>bandwidth-delay product: data in flight to fill the pipe</span></div>
<div><b>${scale ? 'scale ' + scale : 'none'}</b><span>TCP window scaling needed (RFC 7323)</span></div>
<div><b>${Math.ceil(link / Math.max(1, ach))}</b><span>parallel flows to fill the link</span></div></div>
<pre># Linux: allow windows up to about 2x BDP
sysctl -w net.core.rmem_max=${Math.ceil(bdp * 2)}
sysctl -w net.ipv4.tcp_rmem="4096 131072 ${Math.ceil(bdp * 2)}"
# test with: iperf3 -c host -t 30 -P ${Math.min(16, Math.ceil(link / Math.max(1, ach)))}</pre>
<p class="note">The loss limit uses the Mathis formula for classic Reno-style TCP; CUBIC and BBR often do better on long, lossy paths, so treat it as a floor.</p>`;
}
}
