/* ---------- ACL and prefix-list tester with shadow analysis ---------- */
{
const PORTS = { echo: 7, discard: 9, daytime: 13, 'ftp-data': 20, ftp: 21, ssh: 22, telnet: 23, smtp: 25, time: 37, tacacs: 49, whois: 43, domain: 53, bootps: 67, bootpc: 68, tftp: 69, gopher: 70, finger: 79, www: 80, http: 80, kerberos: 88, pop2: 109, pop3: 110, sunrpc: 111, ident: 113, nntp: 119, ntp: 123, 'netbios-ns': 137, 'netbios-dgm': 138, 'netbios-ss': 139, imap: 143, imap4: 143, snmp: 161, snmptrap: 162, bgp: 179, irc: 194, ldap: 389, https: 443, 'non500-isakmp': 4500, isakmp: 500, biff: 512, exec: 512, login: 513, cmd: 514, syslog: 514, who: 513, lpd: 515, talk: 517, rip: 520, uucp: 540, klogin: 543, kshell: 544, ldaps: 636, 'pim-auto-rp': 496, mysql: 3306, rdp: 3389, 'ms-sql': 1433, radius: 1812, 'radius-acct': 1813, sip: 5060, ike: 500, 'ftps': 990, imaps: 993, pop3s: 995, submission: 587, smtps: 465, 'bfd-control': 3784, 'bfd-echo': 3785, ldp: 646, lsp: 646, 'drip': 3949 };
const PROTOS = { ip: null, ipv6: null, ipv4: null, tcp: 6, udp: 17, icmp: 1, icmpv6: 58, igmp: 2, gre: 47, esp: 50, ahp: 51, ah: 51, eigrp: 88, ospf: 89, pim: 103, sctp: 132, ipinip: 4, nos: 94, pcp: 108, vrrp: 112 };
const ICMP = { 'echo-reply': [0], unreachable: [3], 'net-unreachable': [3, 0], 'host-unreachable': [3, 1], 'port-unreachable': [3, 3], 'packet-too-big': [3, 4], 'administratively-prohibited': [3, 13], 'source-quench': [4], redirect: [5], echo: [8], 'echo-request': [8], 'router-advertisement': [9], 'router-solicitation': [10], 'time-exceeded': [11], 'ttl-exceeded': [11, 0], 'parameter-problem': [12], 'timestamp-request': [13], 'timestamp-reply': [14], traceroute: [30], 'nd-ns': [135], 'nd-na': [136] };
const IGNORE = new Set(['log', 'log-input', 'fragments']);
const WITHARG = new Set(['dscp', 'precedence', 'tos', 'time-range', 'ttl', 'option', 'flow-label', 'reflect', 'evaluate', 'match-all', 'match-any']);
const FLAGS = new Set(['+ack', '+syn', '+fin', '+rst', '+psh', '+urg', '-ack', '-syn', '-fin', '-rst', '-psh', '-urg', 'ack', 'syn', 'fin', 'rst', 'psh', 'urg']);

const SAMPLE_ACL = `ip access-list extended EDGE-IN
 remark --- sample: anti-spoofing, then services ---
 10 deny   ip 10.0.0.0 0.255.255.255 any
 20 deny   ip 192.168.0.0 0.0.255.255 any
 30 permit tcp any host 203.0.113.10 eq www 443
 40 permit tcp any host 203.0.113.10 eq 443
 50 permit udp any host 203.0.113.53 eq domain
 60 permit tcp 198.51.100.0 0.0.0.255 203.0.113.0 0.0.0.255 eq 22
 70 permit tcp 198.51.100.64 0.0.0.63 host 203.0.113.20 eq 22
 80 permit icmp any any echo
 90 permit tcp any any established
 100 deny  ip any any log`;
const SAMPLE_ACL_T = `tcp 192.0.2.7:51544 -> 203.0.113.10:443
tcp 198.51.100.70:40022 -> 203.0.113.20:22
udp 192.0.2.7:5353 -> 203.0.113.53:53
tcp 10.9.9.9:1234 -> 203.0.113.10:80
icmp 192.0.2.7 -> 203.0.113.10 echo
tcp 192.0.2.7:443 -> 203.0.113.99:50000 ack
udp 192.0.2.7:123 -> 203.0.113.1:123`;
const SAMPLE_PL = `ip prefix-list CUSTOMER-IN seq 5 deny 0.0.0.0/0
ip prefix-list CUSTOMER-IN seq 10 permit 198.51.100.0/22 le 24
ip prefix-list CUSTOMER-IN seq 15 permit 198.51.100.0/24
ip prefix-list CUSTOMER-IN seq 20 permit 203.0.113.0/24
ip prefix-list CUSTOMER-IN seq 25 deny 10.0.0.0/8 le 32
ip prefix-list CUSTOMER-IN seq 30 permit 0.0.0.0/0 ge 8 le 24
ipv6 prefix-list CUSTOMER-IN-V6 seq 5 permit 2001:db8::/32 le 48`;
const SAMPLE_PL_T = `198.51.101.0/24
198.51.100.0/25
203.0.113.0/24
10.20.0.0/16
192.0.2.0/24
192.0.2.128/25
0.0.0.0/0
2001:db8:12::/48
2001:db8:12:3400::/56`;

let mode = 'acl', sel = 0;
tool({
  id: 'acl', nav: 'ACL tester', title: 'ACL and prefix-list tester',
  html: `
<div class="head"><div><h1 id="h-acl">Does this packet get through?</h1>
<p>Paste a Cisco-style access list or prefix-list, then test packets or routes against it. You get the line that matches, plus every line that can never match because an earlier one catches its traffic first. Nothing leaves your browser.</p></div>
<div class="seg" id="acl-mode" role="group" aria-label="What to test"><button type="button" data-v="acl">Access list</button><button type="button" data-v="pl">Prefix-list</button></div></div>
<div class="grid2">
 <div><label for="acl-cfg" id="acl-cfg-l">Access list (IOS, IOS XE, NX-OS style)</label><textarea id="acl-cfg" spellcheck="false" style="min-height:320px"></textarea></div>
 <div><label for="acl-t" id="acl-t-l">Packets to test, one per line</label><textarea id="acl-t" spellcheck="false" style="min-height:150px"></textarea>
 <p class="note" id="acl-help"></p>
 <div id="acl-res" aria-live="polite"></div></div>
</div>
<div id="acl-out"></div>`,
  init(root) {
    $('#acl-mode', root).addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.dataset.v === mode) return; setMode(b.dataset.v, true); });
    ['acl-cfg', 'acl-t'].forEach(id => $('#' + id, root).addEventListener('input', () => { store.set('acl-' + mode, { c: $('#acl-cfg').value, t: $('#acl-t').value }); sel = 0; run(); }));
    root.addEventListener('click', e => { const r = e.target.closest('tr[data-k]'); if (r) { sel = +r.dataset.k; run(); } const b = e.target.closest('[data-reset]'); if (b) { store.set('acl-' + mode, null); setMode(mode, true); } });
    root.addEventListener('keydown', e => { const r = e.target.closest('tr[data-k]'); if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); sel = +r.dataset.k; run(); $(`#acl-res tr[data-k="${sel}"]`)?.focus(); } });
    setMode(store.get('acl-mode', 'acl'), true);
  }
});
function setMode(m, load) {
  mode = m; store.set('acl-mode', m); sel = 0;
  $$('#acl-mode button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === m));
  $('#acl-cfg-l').textContent = m === 'acl' ? 'Access list (IOS, IOS XE, NX-OS style)' : 'Prefix-lists (ip and ipv6)';
  $('#acl-t-l').textContent = m === 'acl' ? 'Packets to test, one per line' : 'Routes to test, one per line';
  $('#acl-help').innerHTML = m === 'acl' ? 'Write <code>proto src[:port] -&gt; dst[:port]</code>, then optional <code>syn</code>, <code>ack</code> or an ICMP type like <code>echo</code>. A TCP packet with <code>ack</code> or <code>rst</code> counts as <code>established</code>. <button class="btn small" data-reset>Load example</button>' : 'One prefix per line, like <code>198.51.100.0/24</code>. <button class="btn small" data-reset>Load example</button>';
  if (load) { const s = store.get('acl-' + m, null); $('#acl-cfg').value = s?.c ?? (m === 'acl' ? SAMPLE_ACL : SAMPLE_PL); $('#acl-t').value = s?.t ?? (m === 'acl' ? SAMPLE_ACL_T : SAMPLE_PL_T); }
  run();
}

/* ---------- parsing ---------- */
function addr(tok, i, v6hint) {
  const t = tok[i];
  if (t === 'any' || t === 'any4' || t === 'any6') return { a: { any: true }, n: 1 };
  if (t === 'host') { const ip = IP.parse(tok[i + 1] || ''); if (!ip) throw 'bad host address'; return { a: { v: ip.v, n: ip.n, w: 0n }, n: 2 }; }
  if (t === 'object-group' || t === 'addrgroup' || t === 'net-group') return { a: { any: true, og: tok[i + 1] }, n: 2 };
  if (/\//.test(t || '')) { const c = IP.cidr(t); if (!c) throw 'bad prefix ' + t; return { a: { v: c.v, n: c.n, w: IP.all(c.v) ^ IP.mask(c.len, c.v) }, n: 1 }; }
  const ip = IP.parse(t || '');
  if (ip && ip.v === 4) { const w = IP.parse4(tok[i + 1] || ''); if (w != null && /^\d/.test(tok[i + 1])) return { a: { v: 4, n: ip.n & ~w & 0xffffffffn, w }, n: 2 }; return { a: { v: 4, n: ip.n, w: 0n }, n: 1 }; }
  if (ip) return { a: { v: 6, n: ip.n, w: 0n }, n: 1 };
  void v6hint; throw 'expected an address, got "' + (t || 'end of line') + '"';
}
const pnum = t => { if (/^\d+$/.test(t)) return +t; if (t in PORTS) return PORTS[t]; throw 'unknown port "' + t + '"'; };
function ports(tok, i) {
  const op = tok[i];
  if (op === 'eq') { const L = []; let k = i + 1; while (k < tok.length && (/^\d+$/.test(tok[k]) || tok[k] in PORTS) && !(tok[k] in PROTOS)) { L.push(pnum(tok[k])); k++; } if (!L.length) throw 'eq needs a port'; return { p: L.map(x => [x, x]), n: k - i }; }
  if (op === 'neq') { const x = pnum(tok[i + 1]); return { p: [[0, x - 1], [x + 1, 65535]].filter(r => r[0] <= r[1]), n: 2 }; }
  if (op === 'lt') { const x = pnum(tok[i + 1]); return { p: [[0, x - 1]], n: 2 }; }
  if (op === 'gt') { const x = pnum(tok[i + 1]); return { p: [[x + 1, 65535]], n: 2 }; }
  if (op === 'range') { return { p: [[pnum(tok[i + 1]), pnum(tok[i + 2])]], n: 3 }; }
  return null;
}
function parseACL(text) {
  const acls = []; let cur = null;
  const get = (name, kind, v) => { let a = acls.find(x => x.name === name); if (!a) { a = { name, kind, v, lines: [], errs: [] }; acls.push(a); } return a; };
  text.split('\n').forEach((raw, ln) => {
    let line = raw.replace(/\(\d+ match(es)?\)/, '').replace(/\s+$/, ''); if (!line.trim() || /^\s*(!|#)/.test(line)) return;
    let tok = line.trim().split(/\s+/);
    let m;
    if ((m = /^(ip|ipv6) access-list (?:(standard|extended) )?(\S+)/i.exec(line.trim()))) { cur = get(m[3], m[2] || 'extended', m[1] === 'ipv6' ? 6 : 4); return; }
    if ((m = /^(Standard|Extended|Reflexive) IP access list (\S+)/i.exec(line.trim()))) { cur = get(m[2], m[1].toLowerCase() === 'standard' ? 'standard' : 'extended', 4); return; }
    if ((m = /^IPv6 access list (\S+)/i.exec(line.trim()))) { cur = get(m[1], 'extended', 6); return; }
    if (tok[0] === 'access-list' && /^\d+$/.test(tok[1])) { const n = +tok[1]; const std = (n >= 1 && n <= 99) || (n >= 1300 && n <= 1999); cur = get(tok[1], std ? 'standard' : 'extended', 4); tok = tok.slice(2); if (tok[0] === 'dynamic') tok = tok.slice(2); }
    else if (!/^\s/.test(raw) && !/^(\d+\s+)?(permit|deny|remark)/.test(tok.join(' '))) { cur = null; return; }
    if (!cur) { if (/^(\d+\s+)?(permit|deny)\b/.test(tok.join(' '))) cur = get('(unnamed)', 'extended', 4); else return; }
    let seq = null; if (/^\d+$/.test(tok[0])) { seq = +tok[0]; tok = tok.slice(1); }
    if (tok[0] === 'remark' || tok[0] === 'description' || tok[0] === 'statistics') return;
    if (tok[0] !== 'permit' && tok[0] !== 'deny') { cur.errs.push({ ln, msg: 'not a permit or deny line' }); return; }
    const L = { ln, seq, act: tok[0], raw: line.trim(), notes: [], proto: null, sp: null, dp: null, est: false, icmp: null, og: false };
    try {
      let i = 1;
      if (cur.kind === 'standard') { const r = addr(tok, i); L.src = r.a; L.dst = { any: true }; i += r.n; }
      else {
        const pr = tok[i++]; if (pr == null) throw 'missing protocol';
        if (pr in PROTOS) L.proto = PROTOS[pr]; else if (/^\d+$/.test(pr)) L.proto = +pr; else if (pr === 'object-group') { L.og = true; i++; } else throw 'unknown protocol "' + pr + '"';
        if (cur.v === 6 && pr === 'icmp') L.proto = 58;
        let r = addr(tok, i); L.src = r.a; i += r.n;
        let p = ports(tok, i); if (p) { L.sp = p.p; i += p.n; }
        r = addr(tok, i); L.dst = r.a; i += r.n;
        p = ports(tok, i); if (p) { L.dp = p.p; i += p.n; }
      }
      for (; i < tok.length; i++) {
        const t = tok[i];
        if (IGNORE.has(t)) continue;
        if (t === 'established') { L.est = true; continue; }
        if (t === 'sequence' && /^\d+$/.test(tok[i + 1] || '')) { L.seq = +tok[++i]; continue; }
        if ((L.proto === 1 || L.proto === 58) && !L.icmp) { if (t in ICMP) { L.icmp = ICMP[t]; continue; } if (/^\d+$/.test(t)) { L.icmp = [+t]; if (/^\d+$/.test(tok[i + 1] || '')) L.icmp.push(+tok[++i]); continue; } }
        if (WITHARG.has(t)) { L.notes.push('ignores ' + t + ' ' + (tok[i + 1] || '')); L.extra = true; i++; continue; }
        if (FLAGS.has(t)) { L.notes.push('ignores TCP flag ' + t); L.extra = true; continue; }
        L.notes.push('ignores "' + t + '"'); L.extra = true;
      }
      if (L.src.og || L.dst.og || L.og) { L.og = true; L.notes.push('object-groups are not expanded, line skipped'); }
      cur.lines.push(L);
    } catch (e) { cur.errs.push({ ln, msg: String(e), raw: line.trim() }); }
  });
  return acls;
}
function parsePL(text) {
  const lists = [];
  text.split('\n').forEach((raw, ln) => {
    const m = /^\s*(ip|ipv6) prefix-list (\S+)(?: seq (\d+))? (permit|deny) (\S+)(?: ge (\d+))?(?: le (\d+))?(?: ge (\d+))?\s*$/i.exec(raw);
    if (!m) { if (/prefix-list/.test(raw) && !/description|sequence-number/.test(raw)) { const l = lists[lists.length - 1]; (l || (lists[0] = { name: '?', lines: [], errs: [] })).errs.push({ ln, msg: 'could not read this line', raw: raw.trim() }); } return; }
    let l = lists.find(x => x.name === m[2]); if (!l) { l = { name: m[2], lines: [], errs: [] }; lists.push(l); }
    const c = IP.cidr(m[5]); if (!c) { l.errs.push({ ln, msg: 'bad prefix ' + m[5], raw: raw.trim() }); return; }
    const B = IP.bits(c.v), ge = m[6] || m[8] ? +(m[6] || m[8]) : null, le = m[7] ? +m[7] : null;
    const lo = ge ?? c.len, hi = le ?? (ge != null ? B : c.len);
    const L = { ln, seq: m[3] ? +m[3] : null, act: m[4].toLowerCase(), raw: raw.trim(), p: c, lo, hi, notes: [] };
    if (!c.exact) L.notes.push('host bits set: IOS stores this as ' + IP.str(c));
    if ((ge != null && ge <= c.len) || (le != null && le < c.len) || lo > hi || hi > B) L.notes.push('ge/le out of order, IOS would reject it');
    l.lines.push(L);
  });
  for (const l of lists) l.lines.sort((a, b) => (a.seq ?? a.ln * 1e-6) - (b.seq ?? b.ln * 1e-6));
  return lists;
}

/* ---------- matching and analysis ---------- */
const amatch = (a, v, n) => a.any || (a.v === v && ((n ^ a.n) & ~a.w & IP.all(v)) === 0n);
const pin = (P, x) => !P || (x != null && P.some(([a, b]) => x >= a && x <= b));
function matchPkt(L, k) {
  if (L.og) return false;
  if (L.proto != null && L.proto !== k.proto) return false;
  if (!amatch(L.src, k.v, k.src) || !amatch(L.dst, k.v, k.dst)) return false;
  if ((L.sp || L.dp) && !(k.proto === 6 || k.proto === 17 || k.proto === 132)) return false;
  if (!pin(L.sp, k.sport) || !pin(L.dp, k.dport)) return false;
  if (L.est && !(k.proto === 6 && k.est)) return false;
  if (L.icmp && (k.icmp == null || k.icmp[0] !== L.icmp[0] || (L.icmp[1] != null && k.icmp[1] !== L.icmp[1]))) return false;
  return true;
}
const acov = (I, J) => I.any || (!J.any && I.v === J.v && ((~I.w & J.w & IP.all(I.v)) === 0n) && (((I.n ^ J.n) & ~I.w & IP.all(I.v)) === 0n));
const pcov = (I, J) => !I || (J && J.every(([a, b]) => { let x = a; for (const [c, d] of [...I].sort((p, q) => p[0] - q[0])) { if (c <= x && d >= x) x = d + 1; if (x > b) return true; } return x > b; }));
function covers(I, J) {
  if (I.og || J.og || I.extra) return false;
  if (I.proto != null && I.proto !== J.proto) return false;
  if (!acov(I.src, J.src) || !acov(I.dst, J.dst)) return false;
  if (!pcov(I.sp, J.sp) || !pcov(I.dp, J.dp)) return false;
  if (I.est && !J.est) return false;
  if (I.icmp && !(J.icmp && J.icmp[0] === I.icmp[0] && (I.icmp[1] == null || J.icmp[1] === I.icmp[1]))) return false;
  return true;
}
const plcov = (I, J) => IP.contains(I.p, J.p) && I.lo <= J.lo && J.hi <= I.hi;
const plmatch = (L, r) => IP.contains(L.p, r) && r.len >= L.lo && r.len <= L.hi;
function analyse(lines, cov) {
  const res = new Map();
  lines.forEach((J, j) => { for (let i = 0; i < j; i++) if (cov(lines[i], J)) { res.set(j, { by: i, same: lines[i].act === J.act }); break; } });
  return res;
}
function parsePkt(s) {
  s = s.trim(); if (!s) return null;
  const tok = s.replace(/->|=>|>/g, ' ').trim().split(/[\s,]+/);
  const k = { raw: s, proto: null, est: false, icmp: null };
  let i = 0;
  if (tok[0] in PROTOS || /^\d+$/.test(tok[0])) { const p = tok[0] in PROTOS ? PROTOS[tok[0]] : +tok[0]; k.proto = p == null ? 0 : p; i = 1; } else k.proto = 6;
  const ep = (t) => { if (!t) return null; let m = /^\[([0-9a-f:.]+)\](?::(\d+))?$/i.exec(t); if (m) return { ip: IP.parse(m[1]), port: m[2] ? +m[2] : null }; const ip = IP.parse(t); if (ip) return { ip, port: null }; m = /^(.+):(\d+)$/.exec(t); if (m && IP.parse(m[1])) return { ip: IP.parse(m[1]), port: +m[2] }; return null; };
  const a = ep(tok[i]), b = ep(tok[i + 1]); if (!a || !b) return { raw: s, err: 'Write it as: tcp 192.0.2.1:5000 -> 203.0.113.5:443' };
  if (a.ip.v !== b.ip.v) return { raw: s, err: 'Source and destination are different IP versions' };
  Object.assign(k, { v: a.ip.v, src: a.ip.n, dst: b.ip.n, sport: a.port, dport: b.port });
  for (let j = i + 2; j < tok.length; j++) {
    const t = tok[j].toLowerCase();
    if (/^\d+$/.test(t) && k.dport == null) { k.dport = +t; continue; }
    if (['ack', 'rst', 'established', 'est', 'syn-ack', 'synack'].includes(t)) { k.est = true; continue; }
    if (t === 'syn') continue;
    if (t in ICMP) { k.icmp = ICMP[t]; continue; }
  }
  if (k.v === 6 && k.proto === 1) k.proto = 58;
  if ((k.proto === 1 || k.proto === 58) && !k.icmp) k.icmp = [k.v === 6 ? 128 : 8];
  if (k.proto === 6 || k.proto === 17) { if (k.sport == null) k.sport = 49152; if (k.dport == null) return { raw: s, err: 'Add a destination port, like :443' }; }
  return k;
}

/* ---------- render ---------- */
function run() {
  const text = $('#acl-cfg').value;
  const lists = mode === 'acl' ? parseACL(text) : parsePL(text);
  const tests = $('#acl-t').value.split('\n').map(x => x.trim()).filter(Boolean);
  if (!lists.length) { $('#acl-res').innerHTML = ''; $('#acl-out').innerHTML = `<p class="muted" style="margin-top:16px">Paste ${mode === 'acl' ? 'an access list' : 'a prefix-list'} on the left to start.</p>`; return; }
  /* results table: test x first-match per list (use the list whose IP version fits) */
  const results = tests.map(t => {
    if (mode === 'acl') {
      const k = parsePkt(t); if (!k || k.err) return { t, err: k?.err };
      const L = lists.find(l => l.v === k.v && l.kind) || lists[0];
      const idx = L.lines.findIndex(x => matchPkt(x, k));
      return { t, list: L, idx, act: idx < 0 ? 'deny' : L.lines[idx].act };
    } else {
      const r = IP.cidr(t); if (!r) return { t, err: 'Not a prefix' };
      const L = lists.find(l => l.lines[0]?.p.v === r.v) || lists[0];
      const idx = L.lines.findIndex(x => plmatch(x, r));
      return { t, list: L, idx, act: idx < 0 ? 'deny' : L.lines[idx].act };
    }
  });
  if (sel >= results.length) sel = 0;
  $('#acl-res').innerHTML = results.length ? `<div class="scroll"><table><thead><tr><th>${mode === 'acl' ? 'Packet' : 'Route'}</th><th>Result</th><th>Line</th></tr></thead><tbody>${results.map((r, k) => `<tr class="click${k === sel ? ' sel' : ''}" data-k="${k}" tabindex="0"><td class="mono small" style="overflow-wrap:anywhere">${esc(r.t)}</td>${r.err ? `<td colspan="2" class="bad small">${esc(r.err)}</td>` : `<td><b class="${r.act === 'permit' ? 'ok' : 'bad'}">${r.act}</b></td><td class="small">${r.idx < 0 ? 'implicit deny' : esc(r.list.lines[r.idx].seq != null ? 'seq ' + r.list.lines[r.idx].seq : 'line ' + (r.list.lines[r.idx].ln + 1))}</td>`}</tr>`).join('')}</tbody></table></div><p class="note">Select a row to highlight its line below.</p>` : '';
  const cur = results[sel];
  let h = '';
  for (const L of lists) {
    const an = analyse(L.lines, mode === 'acl' ? covers : plcov);
    const nSh = [...an.values()].filter(x => !x.same).length, nRe = an.size - nSh;
    h += `<div class="panel" style="margin-top:18px"><div class="row" style="justify-content:space-between"><h2 style="margin:0">${esc(L.name)} <span class="muted small">${mode === 'acl' ? esc(L.kind) + (L.v === 6 ? ' IPv6' : '') : ''}</span></h2>
<span class="small">${L.lines.length} lines · <span class="${nSh ? 'bad' : ''}">${nSh} shadowed</span> · <span class="${nRe ? 'warn' : ''}">${nRe} redundant</span>${L.errs.length ? ` · <span class="bad">${L.errs.length} unreadable</span>` : ''}</span></div>
<div style="margin-top:10px">${L.lines.map((x, i) => { const a = an.get(i), hit = cur && !cur.err && cur.list === L && cur.idx === i; const by = a ? L.lines[a.by] : null; return `<div class="acl-line${hit ? ' hit' : ''}${a ? (a.same ? ' redund' : ' shadow') : ''}">${esc(x.raw)}${hit ? `<span class="tag" style="color:var(--c2t)">← ${esc(cur.t)}</span>` : ''}${a ? `<span class="tag ${a.same ? 'warn' : 'bad'}">${a.same ? 'redundant' : 'never matches'}: covered by ${esc(by.seq != null ? 'seq ' + by.seq : 'line ' + (by.ln + 1))}</span>` : ''}${x.notes.length ? `<span class="tag muted">${esc(x.notes.join('; '))}</span>` : ''}</div>`; }).join('')}
<div class="acl-line muted${cur && !cur.err && cur.list === L && cur.idx < 0 ? ' hit' : ''}">(implicit deny ${mode === 'acl' ? 'any' : 'everything else'})</div></div>
${L.errs.map(e => `<p class="small bad">Line ${e.ln + 1}: ${esc(e.msg)}${e.raw ? ` <span class="mono">${esc(e.raw)}</span>` : ''}</p>`).join('')}</div>`;
  }
  h += `<p class="note" style="margin-top:12px"><span class="bad">Never matches</span> means an earlier line with the opposite action catches all of its traffic, which is usually a bug. <span class="warn">Redundant</span> means an earlier line with the same action already covers it, so it can be removed. Lines that use object-groups, DSCP, time ranges or TCP flag matching are left out of this analysis.</p>`;
  $('#acl-out').innerHTML = h;
}
}
