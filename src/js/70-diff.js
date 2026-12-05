/* ---------- section-aware config diff ---------- */
{
const A0 = `hostname edge-r1
!
interface GigabitEthernet0/0
 description Uplink to ISP-A
 ip address 198.51.100.2 255.255.255.252
 no shutdown
!
interface GigabitEthernet0/1
 description Office LAN
 ip address 10.10.0.1 255.255.255.0
 ip helper-address 10.10.5.5
!
router bgp 65010
 bgp log-neighbor-changes
 neighbor 198.51.100.1 remote-as 64500
 neighbor 198.51.100.1 description ISP-A
 address-family ipv4
  network 203.0.113.0 mask 255.255.255.0
  neighbor 198.51.100.1 activate
  neighbor 198.51.100.1 prefix-list OUT out
!
ip prefix-list OUT seq 5 permit 203.0.113.0/24
ntp server 192.0.2.123
snmp-server community public RO
line vty 0 4
 transport input telnet ssh
end`;
const B0 = `hostname edge-r1
!
interface GigabitEthernet0/0
 description Uplink to ISP-A (circuit 88-1234)
 ip address 198.51.100.2 255.255.255.252
 no shutdown
!
interface GigabitEthernet0/1
 description Office LAN
 ip address 10.10.0.1 255.255.255.0
!
interface GigabitEthernet0/2
 description Uplink to ISP-B
 ip address 192.0.2.2 255.255.255.252
 no shutdown
!
router bgp 65010
 bgp log-neighbor-changes
 neighbor 198.51.100.1 remote-as 64500
 neighbor 198.51.100.1 description ISP-A
 neighbor 192.0.2.1 remote-as 64511
 address-family ipv4
  network 203.0.113.0 mask 255.255.255.0
  neighbor 198.51.100.1 activate
  neighbor 198.51.100.1 prefix-list OUT out
  neighbor 192.0.2.1 activate
  neighbor 192.0.2.1 prefix-list OUT out
!
ip prefix-list OUT seq 5 permit 203.0.113.0/24
ntp server 192.0.2.123
ntp server 192.0.2.124
line vty 0 4
 transport input ssh
end`;
const IGN = '^(Building configuration|Current configuration|! ?Last configuration change|! ?NVRAM config last updated|ntp clock-period|end$|version \\d)';
let view = 'sections';
tool({
  id: 'diff', nav: 'Config diff', title: 'Config diff',
  html: `
<div class="head"><div><h1 id="h-diff">What actually changed in this config?</h1>
<p>Paste two device configs. The diff follows the config's sections, so a moved block isn't a change and every change shows the section it lives in. Then copy the commands that turn the old config into the new one.</p></div>
<div class="seg" id="df-view" role="group" aria-label="Diff style"><button type="button" data-v="sections">By section</button><button type="button" data-v="lines">Line by line</button></div></div>
<div class="grid2">
 <div><label for="df-a">Before (running config)</label><textarea id="df-a" spellcheck="false" style="min-height:280px"></textarea></div>
 <div><label for="df-b">After (candidate config)</label><textarea id="df-b" spellcheck="false" style="min-height:280px"></textarea></div>
</div>
<div class="opts"><div style="flex:1 1 24em"><label for="df-ign">Ignore lines matching (regular expression)</label><input type="text" id="df-ign" spellcheck="false" class="mono"></div>
<div class="row"><button class="btn small" id="df-swap">Swap sides</button><button class="btn small" id="df-ex">Load example</button></div></div>
<div id="df-out" aria-live="polite"></div>`,
  init(root) {
    const s = store.get('diff', null);
    $('#df-a', root).value = s?.a ?? A0; $('#df-b', root).value = s?.b ?? B0; $('#df-ign', root).value = s?.ign ?? IGN;
    ['df-a', 'df-b', 'df-ign'].forEach(id => $('#' + id, root).addEventListener('input', () => { save(); run(); }));
    $('#df-view', root).addEventListener('click', e => { const b = e.target.closest('button'); if (b) { view = b.dataset.v; run(); } });
    $('#df-swap', root).onclick = () => { const a = $('#df-a').value; $('#df-a').value = $('#df-b').value; $('#df-b').value = a; save(); run(); };
    $('#df-ex', root).onclick = () => { $('#df-a').value = A0; $('#df-b').value = B0; $('#df-ign').value = IGN; save(); run(); };
    run();
  }
});
const save = () => store.set('diff', { a: $('#df-a').value, b: $('#df-b').value, ign: $('#df-ign').value });
function ignRe() { try { const v = $('#df-ign').value.trim(); return v ? new RegExp(v) : null; } catch { return null; } }
function clean(text) { const re = ignRe(); return text.replace(/\r/g, '').split('\n').filter(l => l.trim() && !/^\s*!\s*$/.test(l) && !/^\s*#\s*$/.test(l) && !(re && re.test(l.trim()))); }
/* tree from indentation, or from braces (Junos / EOS style) */
function tree(text) {
  const lines = clean(text), root = { text: '', kids: [] };
  const braces = lines.filter(l => /\{\s*$/.test(l)).length > 2;
  if (braces) {
    const st = [root];
    for (let l of lines) { l = l.trim(); if (l === '}') { if (st.length > 1) st.pop(); continue; } const open = /\{\s*$/.test(l); const n = { text: l.replace(/\s*\{\s*$/, '').replace(/;\s*$/, ''), kids: [] }; st[st.length - 1].kids.push(n); if (open) st.push(n); }
    return root;
  }
  const st = [{ ind: -1, n: root }];
  for (const l of lines) {
    const ind = l.match(/^\s*/)[0].replace(/\t/g, '    ').length, n = { text: l.trim(), kids: [] };
    while (st.length > 1 && st[st.length - 1].ind >= ind) st.pop();
    st[st.length - 1].n.kids.push(n); st.push({ ind, n });
  }
  return root;
}
const keyed = kids => { const c = {}; return kids.map(k => { c[k.text] = (c[k.text] || 0) + 1; return [k.text + '\u0000' + c[k.text], k]; }); };
function diff(a, b) {
  const A = keyed(a.kids), B = keyed(b.kids), Am = new Map(A), Bm = new Map(B), out = [];
  for (const [k, y] of B) { const x = Am.get(k); if (!x) out.push({ t: '+', n: y }); else { const sub = diff(x, y); if (sub.length) out.push({ t: '~', n: y, sub }); } }
  for (const [k, x] of A) if (!Bm.has(k)) out.push({ t: '-', n: x });
  return out;
}
const count = (d) => d.reduce((s, e) => { if (e.t === '~') { const c = count(e.sub); s.add += c.add; s.del += c.del; s.sec++; } else if (e.t === '+') s.add += 1 + size(e.n); else s.del += 1 + size(e.n); return s; }, { add: 0, del: 0, sec: 0 });
const size = n => n.kids.reduce((s, k) => s + 1 + size(k), 0);
function renderTree(d, depth, html) {
  const pad = '  '.repeat(depth);
  const dump = (n, t, dp) => { html.push(`<div class="diffline ${t === '+' ? 'add' : 'del'}">${t} ${esc('  '.repeat(dp) + n.text)}</div>`); n.kids.forEach(k => dump(k, t, dp + 1)); };
  for (const e of d) { if (e.t === '~') { html.push(`<div class="diffline ctx">  ${esc(pad + e.n.text)}</div>`); renderTree(e.sub, depth + 1, html); } else dump(e.n, e.t, depth); }
}
const SINGLE = [/^(description) /, /^(hostname) /, /^(ip address) (?!.*secondary)/, /^(ipv6 address) (?=.*link-local)/, /^(mtu) /, /^(ip mtu) /, /^(ipv6 mtu) /, /^(bandwidth) /, /^(delay) /, /^(speed) /, /^(duplex) /, /^(transport input) /, /^(transport output) /, /^(encapsulation \S+) /, /^(switchport access vlan) /, /^(switchport mode) /, /^(switchport trunk native vlan) /, /^(switchport trunk allowed vlan) (?!add|remove)/, /^(ip tcp adjust-mss) /, /^(standby \d+ priority) /, /^(router-id) /, /^(bgp router-id) /, /^(neighbor \S+ remote-as) /, /^(neighbor \S+ description) /, /^(neighbor \S+ password) /, /^(neighbor \S+ update-source) /, /^(exec-timeout) /, /^(logging buffered) /, /^(snmp-server location) /, /^(snmp-server contact) /, /^(clock timezone) /, /^(ip domain[- ]name) /, /^(ip ospf cost) /, /^(ip ospf priority) /, /^(spanning-tree mode) /, /^(spanning-tree vlan \S+ priority) /, /^(channel-group \d+ mode) /];
const skey = t => { for (const r of SINGLE) { const m = r.exec(t); if (m) return m[1]; } return null; };
function commands(d, ctx, out) {
  const adds = new Set(d.filter(e => e.t === '+').map(e => skey(e.n.text)).filter(Boolean));
  const rank = { '-': 0, '~': 1, '+': 2 };
  for (const e of [...d].sort((x, y) => rank[x.t] - rank[y.t])) {
    if (e.t === '~') { commands(e.sub, [...ctx, e.n.text], out); continue; }
    const ind = ' '.repeat(ctx.length);
    if (e.t === '-') { const t = e.n.text; if (adds.has(skey(t))) continue; out.push({ ctx, lines: [ind + (/^no /.test(t) ? t.slice(3) : 'no ' + t)] }); }
    else { const L = []; const dump = (n, dp) => { L.push(' '.repeat(dp) + n.text); n.kids.forEach(k => dump(k, dp + 1)); }; dump(e.n, ctx.length); out.push({ ctx, lines: L }); }
  }
  return out;
}
function groupCmds(ops) {
  const g = new Map();
  for (const o of ops) { const k = o.ctx.join('\n'); if (!g.has(k)) g.set(k, { ctx: o.ctx, lines: [] }); g.get(k).lines.push(...o.lines); }
  return [...g.values()].map(b => [...b.ctx.map((c, i) => ' '.repeat(i) + c), ...b.lines]);
}
function lcsDiff(a, b) {
  const n = a.length, m = b.length;
  if (n * m > 16e6) return null;
  const W = m + 1, dp = new Uint16Array((n + 1) * W);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i * W + j] = a[i] === b[j] ? dp[(i + 1) * W + j + 1] + 1 : Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < n && j < m) { if (a[i] === b[j]) { out.push([' ', a[i]]); i++; j++; } else if (dp[(i + 1) * W + j] >= dp[i * W + j + 1]) out.push(['-', a[i++]]); else out.push(['+', b[j++]]); }
  while (i < n) out.push(['-', a[i++]]); while (j < m) out.push(['+', b[j++]]);
  return out;
}
function run() {
  $$('#df-view button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === view));
  const bad = $('#df-ign').value.trim() && !ignRe();
  let h = bad ? '<div class="err">That ignore pattern is not a valid regular expression, so nothing is ignored.</div>' : '';
  if (view === 'lines') {
    const L = lcsDiff(clean($('#df-a').value).map(x => x.replace(/\s+$/, '')), clean($('#df-b').value).map(x => x.replace(/\s+$/, '')));
    if (!L) { $('#df-out').innerHTML = h + '<p class="err">These configs are too long for the line-by-line view. Use the section view.</p>'; return; }
    const add = L.filter(x => x[0] === '+').length, del = L.filter(x => x[0] === '-').length;
    const keep = new Set(); L.forEach((x, i) => { if (x[0] !== ' ') for (let k = i - 3; k <= i + 3; k++) keep.add(k); });
    let last = -1, body = [];
    L.forEach((x, i) => { if (!keep.has(i)) return; if (last >= 0 && i > last + 1) body.push('<div class="diffline ctx">  ⋮</div>'); last = i; body.push(`<div class="diffline ${x[0] === '+' ? 'add' : x[0] === '-' ? 'del' : 'ctx'}">${x[0]} ${esc(x[1])}</div>`); });
    h += `<div class="figs"><div><b class="ok">+${add}</b><span>lines added</span></div><div><b class="bad">−${del}</b><span>lines removed</span></div></div><div class="panel scroll">${body.join('') || '<p class="muted">No differences.</p>'}</div>`;
    $('#df-out').innerHTML = h; return;
  }
  const d = diff(tree($('#df-a').value), tree($('#df-b').value)), c = count(d);
  const html = []; renderTree(d, 0, html);
  const cmds = groupCmds(commands(d, [], []));
  const text = cmds.map(b => b.join('\n')).join('\n!\n');
  const touched = d.map(e => e.n.text);
  h += `<div class="figs"><div><b class="ok">+${c.add}</b><span>lines added</span></div><div><b class="bad">−${c.del}</b><span>lines removed</span></div><div><b>${d.length}</b><span>top-level sections touched</span></div></div>
<div class="split"><div><h2>Changes in context</h2><div class="panel scroll">${html.join('') || '<p class="muted">No differences. The two configs say the same thing.</p>'}</div>
${touched.length ? `<p class="small muted" style="margin-top:8px">Touched: ${touched.slice(0, 20).map(t => `<span class="mono">${esc(t)}</span>`).join(', ')}</p>` : ''}</div>
<div><div class="row" style="justify-content:space-between"><h2 style="margin:0">Commands to apply</h2>${text ? '<button class="btn small" id="df-copy">Copy</button>' : ''}</div><pre>${esc(text) || 'Nothing to do.'}</pre>
<p class="note">Generated for IOS-style syntax: removed lines become <code>no ...</code> inside their section, and a removed <code>no ...</code> line becomes the positive command. Single-value commands such as <code>description</code>, <code>ip address</code> or <code>transport input</code> are simply overwritten, so they get no <code>no</code> line. Review before pasting.</p></div></div>`;
  $('#df-out').innerHTML = h;
  const b = $('#df-copy'); if (b) b.onclick = () => copy(text, 'Commands copied');
}
}
