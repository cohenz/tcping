/* ---------- private pcap / pcapng viewer ---------- */
{
const P = { pkts: [], streams: [], view: [], sel: null, selLayer: null, tab: 'packets', limit: 500, name: '' };
const mac = (d, o) => [...d.subarray(o, o + 6)].map(b => b.toString(16).padStart(2, '0')).join(':');
const ip4 = (d, o) => `${d[o]}.${d[o + 1]}.${d[o + 2]}.${d[o + 3]}`;
const ip6 = (d, o) => { let n = 0n; for (let i = 0; i < 16; i++) n = (n << 8n) | BigInt(d[o + i]); return IP.fmt6(n); };
const u16 = (d, o) => (d[o] << 8) | d[o + 1];
const u32 = (d, o) => ((d[o] << 24) >>> 0) + (d[o + 1] << 16) + (d[o + 2] << 8) + d[o + 3];
const PROTO = { 1: 'ICMP', 2: 'IGMP', 6: 'TCP', 17: 'UDP', 47: 'GRE', 50: 'ESP', 51: 'AH', 58: 'ICMPv6', 88: 'EIGRP', 89: 'OSPF', 103: 'PIM', 112: 'VRRP', 132: 'SCTP' };
const QT = { 1: 'A', 2: 'NS', 5: 'CNAME', 6: 'SOA', 12: 'PTR', 15: 'MX', 16: 'TXT', 28: 'AAAA', 33: 'SRV', 65: 'HTTPS', 255: 'ANY' };
const RC = ['NOERROR', 'FORMERR', 'SERVFAIL', 'NXDOMAIN', 'NOTIMP', 'REFUSED'];

/* ---------- file formats ---------- */
function readCapture(buf) {
  const dv = new DataView(buf), d = new Uint8Array(buf), out = [];
  if (buf.byteLength < 24) throw new Error('This file is too small to be a capture.');
  const m = dv.getUint32(0, false);
  if (m === 0x0a0d0d0a) return readNg(dv, d);
  let le, ns;
  if (m === 0xd4c3b2a1) { le = true; ns = false; } else if (m === 0xa1b2c3d4) { le = false; ns = false; }
  else if (m === 0x4d3cb2a1) { le = true; ns = true; } else if (m === 0xa1b23c4d) { le = false; ns = true; }
  else throw new Error('Not a pcap or pcapng file. Save the capture from Wireshark or tcpdump as .pcap or .pcapng.');
  const link = dv.getUint32(20, le) & 0xffff;
  let o = 24;
  while (o + 16 <= buf.byteLength) {
    const s = dv.getUint32(o, le), us = dv.getUint32(o + 4, le), cl = dv.getUint32(o + 8, le), ol = dv.getUint32(o + 12, le);
    if (cl > 262144 || o + 16 + cl > buf.byteLength) break;
    out.push({ t: s + us / (ns ? 1e9 : 1e6), link, data: d.subarray(o + 16, o + 16 + cl), len: ol });
    o += 16 + cl;
  }
  return out;
}
function readNg(dv, d) {
  const out = []; let o = 0, le = true; const ifs = [];
  while (o + 12 <= d.length) {
    let type = dv.getUint32(o, le);
    if (type === 0x0a0d0d0a) { le = dv.getUint32(o + 8, true) === 0x1a2b3c4d; ifs.length = 0; }
    const blen = dv.getUint32(o + 4, le); if (blen < 12 || o + blen > d.length) break;
    if (type === 1) {
      const iface = { link: dv.getUint16(o + 8, le), res: 1e6 };
      let p = o + 16; while (p + 4 <= o + blen - 4) { const code = dv.getUint16(p, le), l = dv.getUint16(p + 2, le); if (code === 0) break; if (code === 9) { const r = d[p + 4]; iface.res = r & 0x80 ? 2 ** (r & 0x7f) : 10 ** r; } p += 4 + Math.ceil(l / 4) * 4; }
      ifs.push(iface);
    } else if (type === 6 || type === 2) {
      const id = type === 6 ? dv.getUint32(o + 8, le) : dv.getUint16(o + 8, le), f = ifs[id] || { link: 1, res: 1e6 };
      const ts = dv.getUint32(o + 12, le) * 4294967296 + dv.getUint32(o + 16, le), cl = dv.getUint32(o + 20, le), ol = dv.getUint32(o + 24, le);
      out.push({ t: ts / f.res, link: f.link, data: d.subarray(o + 28, o + 28 + Math.min(cl, blen - 28)), len: ol });
    } else if (type === 3) {
      const f = ifs[0] || { link: 1 }, ol = dv.getUint32(o + 8, le);
      out.push({ t: out.length ? out[out.length - 1].t : 0, link: f.link, data: d.subarray(o + 12, o + 12 + Math.min(ol, blen - 16)), len: ol });
    }
    o += blen;
  }
  return out;
}

/* ---------- dissectors ---------- */
function dnsName(d, o, base, depth = 0) {
  const parts = []; let jumped = false, end = o, guard = 0;
  while (o < d.length && guard++ < 128) {
    const l = d[o];
    if (l === 0) { o++; break; }
    if ((l & 0xc0) === 0xc0) { if (!jumped) end = o + 2; o = base + (((l & 0x3f) << 8) | d[o + 1]); jumped = true; if (depth++ > 20) break; continue; }
    parts.push(String.fromCharCode(...d.subarray(o + 1, o + 1 + l))); o += 1 + l;
  }
  return { name: parts.join('.') || '.', end: jumped ? end : o };
}
function dns(d, o, end, p) {
  if (end - o < 12) return;
  const id = u16(d, o), fl = u16(d, o + 2), qd = u16(d, o + 4), an = u16(d, o + 6);
  const qr = fl >> 15, rc = fl & 15;
  const L = { name: 'DNS', start: o, end, f: [['ID', '0x' + id.toString(16)], ['Type', qr ? 'response' : 'query'], ['Rcode', RC[rc] || rc], ['Questions', qd], ['Answers', an]] };
  let q = o + 12, qn = '', qt = '';
  if (qd) { const r = dnsName(d, q, o); qn = r.name; qt = QT[u16(d, r.end)] || u16(d, r.end); q = r.end + 4; L.f.push(['Query', qn + ' ' + qt]); }
  const ans = [];
  for (let i = 0; i < Math.min(an, 20) && q < end; i++) {
    const r = dnsName(d, q, o); const t = u16(d, r.end), rl = u16(d, r.end + 8), rd = r.end + 10;
    let v = '';
    if (t === 1 && rl === 4) v = ip4(d, rd); else if (t === 28 && rl === 16) v = ip6(d, rd); else if (t === 5 || t === 2 || t === 12) v = dnsName(d, rd, o).name; else v = rl + ' bytes';
    ans.push((QT[t] || t) + ' ' + v); q = rd + rl;
  }
  if (ans.length) L.f.push(['Answers', ans.join(', ')]);
  p.layers.push(L); p.proto = 'DNS'; p.f.dns = true; p.f['dns.qry.name'] = qn; p.f['dns.flags.rcode'] = rc; p.f['dns.flags.response'] = qr;
  p.dns = { id, qr, rc, qn };
  p.info = `${qr ? 'Response' : 'Query'} 0x${id.toString(16)} ${qt} ${qn}${qr ? (rc ? ' ' + (RC[rc] || rc) : ' ' + ans.slice(0, 3).join(' ')) : ''}`;
}
function tls(d, o, end, p) {
  if (end - o < 6 || d[o] !== 0x16 || d[o + 1] !== 3) { if (end - o > 5 && d[o] === 0x17 && d[o + 1] === 3) { p.proto = 'TLS'; p.f.tls = true; p.info = 'Application data, ' + (end - o) + ' bytes'; } return; }
  const ht = d[o + 5]; const L = { name: 'TLS', start: o, end, f: [['Record', 'handshake'], ['Message', ht === 1 ? 'ClientHello' : ht === 2 ? 'ServerHello' : ht === 11 ? 'Certificate' : 'type ' + ht]] };
  p.proto = 'TLS'; p.f.tls = true; p.info = L.f[1][1];
  if (ht === 1) {
    let q = o + 9 + 2 + 32; if (q >= end) { p.layers.push(L); return; }
    q += 1 + d[q]; q += 2 + u16(d, q); q += 1 + d[q];
    const ee = Math.min(end, q + 2 + u16(d, q)); q += 2;
    while (q + 4 <= ee) {
      const et = u16(d, q), el = u16(d, q + 2), b = q + 4;
      if (et === 0 && b + 5 <= ee) { const nl = u16(d, b + 3); const sni = String.fromCharCode(...d.subarray(b + 5, b + 5 + nl)); L.f.push(['Server name', sni]); p.f['tls.sni'] = sni; p.info += ' ' + sni; }
      if (et === 16) { const al = []; let r = b + 2; while (r < b + el) { const l = d[r]; al.push(String.fromCharCode(...d.subarray(r + 1, r + 1 + l))); r += 1 + l; } L.f.push(['ALPN', al.join(', ')]); }
      if (et === 43) L.f.push(['Offers TLS 1.3', 'yes']);
      q = b + el;
    }
  }
  p.layers.push(L);
}
function l4(d, o, end, proto, p) {
  p.f['ip.proto'] = proto;
  if (proto === 6 && end - o >= 20) {
    const sp = u16(d, o), dp = u16(d, o + 2), seq = u32(d, o + 4), ack = u32(d, o + 8), hl = (d[o + 12] >> 4) * 4, fl = d[o + 13] | ((d[o + 12] & 1) << 8), win = u16(d, o + 14);
    const F = { fin: fl & 1, syn: fl & 2, rst: fl & 4, psh: fl & 8, ack: fl & 16, urg: fl & 32 };
    const names = Object.entries(F).filter(([, v]) => v).map(([k]) => k.toUpperCase());
    const L = { name: 'TCP', start: o, end: Math.min(end, o + hl), f: [['Source port', sp], ['Destination port', dp], ['Sequence', seq], ['Ack', ack], ['Flags', names.join(', ')], ['Window', win]] };
    const opts = []; let q = o + 20;
    while (q < o + hl && q < end) { const k = d[q]; if (k === 0) break; if (k === 1) { q++; continue; } const l = d[q + 1] || 2; if (k === 2) opts.push('MSS ' + u16(d, q + 2)); if (k === 3) opts.push('WS ×' + 2 ** d[q + 2]); if (k === 4) opts.push('SACK permitted'); if (k === 5) opts.push('SACK'); if (k === 8) opts.push('TS'); q += l; }
    if (opts.length) L.f.push(['Options', opts.join(', ')]);
    const plen = Math.max(0, end - o - hl);
    L.f.push(['Payload', plen + ' bytes']);
    p.layers.push(L); Object.assign(p, { proto: 'TCP', sport: sp, dport: dp });
    p.tcp = { seq, ack, F, win, plen, ws: opts.find(x => x.startsWith('WS')) };
    Object.assign(p.f, { tcp: true, 'tcp.port': [sp, dp], 'tcp.srcport': sp, 'tcp.dstport': dp, 'tcp.flags.syn': !!F.syn, 'tcp.flags.ack': !!F.ack, 'tcp.flags.rst': !!F.rst, 'tcp.flags.fin': !!F.fin, 'tcp.flags.push': !!F.psh, 'tcp.window_size': win, 'tcp.len': plen, 'tcp.seq': seq });
    p.info = `${sp} → ${dp} [${names.join(', ')}] Seq=${seq} ${F.ack ? 'Ack=' + ack + ' ' : ''}Win=${win}${plen ? ' Len=' + plen : ''}${opts.length ? ' ' + opts.join(' ') : ''}`;
    const ps = o + hl;
    if (plen) {
      if (sp === 53 || dp === 53) dns(d, ps + 2, end, p);
      else if (d[ps] === 0x16 || d[ps] === 0x17) tls(d, ps, end, p);
      else { const s = String.fromCharCode(...d.subarray(ps, Math.min(end, ps + 120))); const m = /^(GET|POST|PUT|HEAD|DELETE|OPTIONS|PATCH|CONNECT) \S+ HTTP\/1\.\d|^HTTP\/1\.\d \d{3}[^\r\n]*/.exec(s); if (m) { p.proto = 'HTTP'; p.f.http = true; p.info = m[0]; p.layers.push({ name: 'HTTP', start: ps, end, f: [['First line', m[0]]] }); } }
    }
    return;
  }
  if (proto === 17 && end - o >= 8) {
    const sp = u16(d, o), dp = u16(d, o + 2), ul = u16(d, o + 4);
    p.layers.push({ name: 'UDP', start: o, end: o + 8, f: [['Source port', sp], ['Destination port', dp], ['Length', ul]] });
    Object.assign(p, { proto: 'UDP', sport: sp, dport: dp }); Object.assign(p.f, { udp: true, 'udp.port': [sp, dp], 'udp.srcport': sp, 'udp.dstport': dp });
    p.info = `${sp} → ${dp} Len=${ul - 8}`;
    if ([53, 5353, 5355].includes(sp) || [53, 5353, 5355].includes(dp)) dns(d, o + 8, end, p);
    else if (sp === 443 || dp === 443) { p.proto = 'QUIC'; p.f.quic = true; p.info = 'QUIC ' + (d[o + 8] & 0x80 ? 'long header' : 'short header') + ', ' + (ul - 8) + ' bytes'; }
    else if (sp === 123 || dp === 123) { p.proto = 'NTP'; p.f.ntp = true; }
    else if (sp === 67 || sp === 68) { p.proto = 'DHCP'; p.f.dhcp = true; }
    else if (sp === 161 || dp === 161 || dp === 162) { p.proto = 'SNMP'; p.f.snmp = true; }
    else if (sp === 514 || dp === 514) { p.proto = 'Syslog'; p.f.syslog = true; }
    else if (dp === 4789) { p.proto = 'VXLAN'; p.f.vxlan = true; }
    return;
  }
  if ((proto === 1 || proto === 58) && end - o >= 4) {
    const t = d[o], c = d[o + 1];
    const name = proto === 1 ? ({ 0: 'Echo reply', 3: 'Destination unreachable', 5: 'Redirect', 8: 'Echo request', 11: 'Time exceeded' }[t] || 'Type ' + t) : ({ 1: 'Destination unreachable', 2: 'Packet too big', 3: 'Time exceeded', 128: 'Echo request', 129: 'Echo reply', 133: 'Router solicitation', 134: 'Router advertisement', 135: 'Neighbor solicitation', 136: 'Neighbor advertisement' }[t] || 'Type ' + t);
    const L = { name: proto === 1 ? 'ICMP' : 'ICMPv6', start: o, end, f: [['Type', t + ' ' + name], ['Code', c]] };
    let extra = '';
    if ([0, 8, 128, 129].includes(t) && end - o >= 8) { extra = ` id=0x${u16(d, o + 4).toString(16)} seq=${u16(d, o + 6)}`; L.f.push(['Id / seq', extra.trim()]); }
    if ((proto === 1 && t === 3 && c === 4) || (proto === 58 && t === 2)) { const mtu = proto === 1 ? u16(d, o + 6) : u32(d, o + 4); L.f.push(['Next-hop MTU', mtu]); extra += ' MTU ' + mtu; }
    p.layers.push(L); p.proto = L.name; p.f[L.name.toLowerCase()] = true; p.f['icmp.type'] = t; p.info = name + extra;
    return;
  }
  p.proto = PROTO[proto] || 'IP proto ' + proto; p.f[(PROTO[proto] || '').toLowerCase()] = true;
}
function ipv4(d, o, end, p) {
  const hl = (d[o] & 15) * 4, tl = u16(d, o + 2), ttl = d[o + 8], pr = d[o + 9], fo = u16(d, o + 6);
  const src = ip4(d, o + 12), dst = ip4(d, o + 16); end = Math.min(end, o + tl || end);
  const frag = (fo & 0x1fff) !== 0, mf = !!(fo & 0x2000), df = !!(fo & 0x4000);
  p.layers.push({ name: 'IPv4', start: o, end: o + hl, f: [['Source', src], ['Destination', dst], ['Protocol', (PROTO[pr] || '') + ' (' + pr + ')'], ['TTL', ttl], ['Total length', tl], ['ID', '0x' + u16(d, o + 4).toString(16)], ['Flags', [df && 'DF', mf && 'MF'].filter(Boolean).join(', ') || 'none'], ['Fragment offset', (fo & 0x1fff) * 8], ['DSCP', d[o + 1] >> 2]] });
  Object.assign(p, { src, dst, v: 4 }); Object.assign(p.f, { ip: true, 'ip.src': src, 'ip.dst': dst, 'ip.addr': [src, dst], 'ip.ttl': ttl, 'ip.flags.df': df, 'ip.dsfield.dscp': d[o + 1] >> 2 });
  if (frag || mf) { p.f['ip.fragment'] = true; }
  if (frag) { p.proto = 'IPv4'; p.info = `Fragment of ${PROTO[pr] || pr}, offset ${(fo & 0x1fff) * 8}`; return; }
  l4(d, o + hl, end, pr, p);
}
function ipv6(d, o, end, p) {
  const pl = u16(d, o + 4); let nh = d[o + 6]; const hlim = d[o + 7];
  const src = ip6(d, o + 8), dst = ip6(d, o + 24); end = Math.min(end, o + 40 + pl);
  p.layers.push({ name: 'IPv6', start: o, end: o + 40, f: [['Source', src], ['Destination', dst], ['Next header', nh], ['Hop limit', hlim], ['Payload length', pl], ['Flow label', '0x' + ((u32(d, o) & 0xfffff) >>> 0).toString(16)]] });
  Object.assign(p, { src, dst, v: 6 }); Object.assign(p.f, { ipv6: true, 'ip.src': src, 'ip.dst': dst, 'ip.addr': [src, dst], 'ipv6.src': src, 'ipv6.dst': dst, 'ip.ttl': hlim });
  let q = o + 40, guard = 0;
  while ([0, 43, 44, 51, 60].includes(nh) && q < end && guard++ < 8) { if (nh === 44) { if (u16(d, q + 2) & 0xfff8) { p.proto = 'IPv6'; p.info = 'Fragment'; return; } nh = d[q]; q += 8; } else if (nh === 51) { const l = (d[q + 1] + 2) * 4; nh = d[q]; q += l; } else { const l = (d[q + 1] + 1) * 8; nh = d[q]; q += l; } }
  l4(d, q, end, nh, p);
}
function l3(d, o, end, et, p) {
  if (et === 0x0800) return ipv4(d, o, end, p);
  if (et === 0x86dd) return ipv6(d, o, end, p);
  if (et === 0x0806 && end - o >= 28) {
    const op = u16(d, o + 6), sha = mac(d, o + 8), spa = ip4(d, o + 14), tpa = ip4(d, o + 24);
    p.layers.push({ name: 'ARP', start: o, end: o + 28, f: [['Operation', op === 1 ? 'request' : 'reply'], ['Sender', sha + ' ' + spa], ['Target', mac(d, o + 18) + ' ' + tpa]] });
    Object.assign(p, { proto: 'ARP', src: sha, dst: op === 1 ? 'broadcast' : mac(d, o + 18), info: op === 1 ? `Who has ${tpa}? Tell ${spa}` : `${spa} is at ${sha}` }); Object.assign(p.f, { arp: true, 'arp.src.proto_ipv4': spa, 'arp.dst.proto_ipv4': tpa }); return;
  }
  if (et === 0x8847 || et === 0x8848) {
    const labels = []; let q = o; while (q + 4 <= end) { const v = u32(d, q); labels.push(v >>> 12); q += 4; if (v & 0x100) break; }
    p.layers.push({ name: 'MPLS', start: o, end: q, f: [['Labels', labels.join(' / ')]] }); p.f.mpls = true; p.f['mpls.label'] = labels;
    const nib = d[q] >> 4; return nib === 4 ? ipv4(d, q, end, p) : nib === 6 ? ipv6(d, q, end, p) : (p.proto = 'MPLS');
  }
  if (et === 0x8864) { const pp = u16(d, o + 6); p.layers.push({ name: 'PPPoE', start: o, end: o + 8, f: [['Session', '0x' + u16(d, o + 2).toString(16)], ['PPP protocol', '0x' + pp.toString(16)]] }); p.f.pppoe = true; return pp === 0x21 ? ipv4(d, o + 8, end, p) : pp === 0x57 ? ipv6(d, o + 8, end, p) : (p.proto = 'PPP'); }
  const names = { 0x88cc: 'LLDP', 0x8809: 'LACP', 0x88e5: 'MACsec', 0x8863: 'PPPoE discovery', 0x888e: 'EAPOL', 0x9000: 'Loopback', 0x8100: 'VLAN' };
  p.proto = names[et] || 'EtherType 0x' + et.toString(16); p.f[(names[et] || '').toLowerCase()] = true; p.info = p.proto;
}
function decode(raw, no, t0) {
  const d = raw.data, p = { no, t: raw.t - t0, abs: raw.t, len: raw.len, cap: d.length, data: d, layers: [], f: {}, proto: '?', src: '', dst: '', info: '' };
  p.layers.push({ name: 'Frame', start: 0, end: d.length, f: [['Number', no], ['Captured', d.length + ' of ' + raw.len + ' bytes'], ['Time', new Date(raw.t * 1000).toISOString().replace('T', ' ').replace('Z', ' UTC')], ['Relative', p.t.toFixed(6) + ' s']] });
  p.f['frame.len'] = raw.len; p.f['frame.number'] = no;
  try {
    const L = raw.link;
    if (L === 1) {
      let o = 12, et = u16(d, 12); const vl = [];
      while ((et === 0x8100 || et === 0x88a8 || et === 0x9100) && o + 6 <= d.length) { vl.push(u16(d, o + 2) & 0xfff); o += 4; et = u16(d, o); }
      p.layers.push({ name: 'Ethernet', start: 0, end: o + 2, f: [['Source', mac(d, 6)], ['Destination', mac(d, 0)], ...(vl.length ? [['VLAN', vl.join(' / ')]] : []), ['Type', '0x' + et.toString(16).padStart(4, '0')]] });
      p.f.eth = true; p.f['eth.src'] = mac(d, 6); p.f['eth.dst'] = mac(d, 0); p.f['eth.addr'] = [mac(d, 0), mac(d, 6)]; if (vl.length) { p.f.vlan = true; p.f['vlan.id'] = vl; }
      p.src = mac(d, 6); p.dst = mac(d, 0);
      if (et < 0x600) { p.proto = 'LLC'; p.info = u16(d, 14) === 0x4242 ? 'Spanning tree BPDU' : '802.3 frame'; if (u16(d, 14) === 0x4242) { p.proto = 'STP'; p.f.stp = true; } }
      else l3(d, o + 2, d.length, et, p);
    } else if (L === 0 || L === 108) { const fam = L === 0 ? (d[0] || d[3]) : u32(d, 0); l3(d, 4, d.length, fam === 2 ? 0x800 : 0x86dd, p); }
    else if (L === 101 || L === 12 || L === 14 || L === 228 || L === 229) l3(d, 0, d.length, (d[0] >> 4) === 6 ? 0x86dd : 0x800, p);
    else if (L === 113) { p.layers.push({ name: 'Linux cooked', start: 0, end: 16, f: [['Type', u16(d, 0)]] }); l3(d, 16, d.length, u16(d, 14), p); }
    else if (L === 276) { p.layers.push({ name: 'Linux cooked v2', start: 0, end: 20, f: [['Protocol', '0x' + u16(d, 0).toString(16)]] }); l3(d, 20, d.length, u16(d, 0), p); }
    else { p.proto = 'Link ' + L; p.info = 'Link type ' + L + ' is not decoded'; }
  } catch (e) { p.info = (p.info || '') + ' [malformed]'; p.f.malformed = true; }
  return p;
}

/* ---------- TCP stream analysis ---------- */
function analyse(pkts) {
  const S = new Map(), streams = [];
  for (const p of pkts) {
    if (!p.tcp) continue;
    const a = p.src + '|' + p.sport, b = p.dst + '|' + p.dport, key = a < b ? a + '>' + b : b + '>' + a;
    let s = S.get(key);
    if (!s || (p.tcp.F.syn && !p.tcp.F.ack && s.fin && s.dirs[a]?.max != null)) { s = { id: streams.length, key, cli: a, srv: b, pk: 0, bytes: 0, t0: p.t, t1: p.t, retr: 0, rst: 0, zw: 0, dirs: {}, sni: '', syn: null, synack: null, hs: null, fin: false }; S.set(key, s); streams.push(s); }
    p.f['tcp.stream'] = s.id; p.stream = s.id;
    s.pk++; s.bytes += p.len; s.t1 = p.t;
    if (p.f['tls.sni']) s.sni = p.f['tls.sni'];
    const T = p.tcp, dir = s.dirs[a] || (s.dirs[a] = { max: null, bytes: 0, pk: 0 });
    dir.bytes += T.plen; dir.pk++;
    if (T.F.syn && !T.F.ack) { if (s.syn == null) { s.syn = p.t; s.cli = a; s.srv = b; } }
    if (T.F.syn && T.F.ack && s.synack == null) s.synack = p.t;
    if (!T.F.syn && T.F.ack && s.synack != null && s.hs == null && a === s.cli) s.hs = p.t - s.syn;
    if (T.F.rst) { s.rst++; p.f['tcp.analysis.reset'] = true; }
    if (T.F.fin) s.fin = true;
    if (T.win === 0 && !T.F.rst && !T.F.syn) { s.zw++; p.f['tcp.analysis.zero_window'] = true; p.flag = 'Zero window'; }
    const segLen = T.plen + (T.F.syn ? 1 : 0) + (T.F.fin ? 1 : 0);
    if (segLen > 0) {
      const end = (T.seq + segLen) >>> 0;
      if (dir.max != null && ((dir.max - end) | 0) >= 0 && !(T.plen <= 1 && !T.F.syn && !T.F.fin && ((dir.max - T.seq) | 0) === 1)) { s.retr++; p.f['tcp.analysis.retransmission'] = true; p.flag = 'Retransmission'; }
      if (dir.max == null || ((end - dir.max) | 0) > 0) dir.max = end;
    }
    if (T.F.rst) p.flag = p.flag || 'Reset';
  }
  return streams;
}

/* ---------- display filter ---------- */
function compile(src) {
  src = src.trim(); if (!src) return () => true;
  const toks = src.match(/\(|\)|!=|==|>=|<=|>|<|&&|\|\||!|"[^"]*"|[^\s()!=<>&|"]+/g) || [];
  let i = 0;
  const peek = () => toks[i], next = () => toks[i++];
  const ALIAS = { retrans: 'tcp.analysis.retransmission', retransmission: 'tcp.analysis.retransmission', syn: 'tcp.flags.syn', rst: 'tcp.flags.rst', reset: 'tcp.flags.rst', fin: 'tcp.flags.fin', sni: 'tls.sni', ip4: 'ip', v6: 'ipv6' };
  function cmp(a, op, b) {
    if (a == null) return false;
    if (typeof a === 'boolean') { const bv = b === 'true' || b === '1'; return op === '==' ? a === bv : op === '!=' ? a !== bv : false; }
    if (op === 'contains') return String(a).toLowerCase().includes(b.toLowerCase());
    if (op === 'matches') { try { return new RegExp(b, 'i').test(String(a)); } catch { return false; } }
    const c = IP.cidr(b), ip = typeof a === 'string' ? IP.parse(a) : null;
    if (c && ip && (op === '==' || op === '!=')) { const hit = ip.v === c.v && IP.contains(c, { v: ip.v, n: ip.n, len: IP.bits(ip.v) }); return op === '==' ? hit : !hit; }
    const na = Number(a), nb = Number(b.replace(/^0x/, '') === b ? b : parseInt(b, 16));
    if (!isNaN(na) && !isNaN(nb) && b !== '') { return op === '==' ? na === nb : op === '!=' ? na !== nb : op === '>' ? na > nb : op === '<' ? na < nb : op === '>=' ? na >= nb : na <= nb; }
    const sa = String(a).toLowerCase(), sb = b.toLowerCase(); return op === '==' ? sa === sb : op === '!=' ? sa !== sb : false;
  }
  function atom() {
    let t = next(); if (t == null) throw new Error('Filter ends too early');
    if (t === '(') { const e = or(); if (next() !== ')') throw new Error('Missing )'); return e; }
    if (t === '!' || t === 'not') { const e = atom(); return p => !e(p); }
    const lt = t.toLowerCase();
    if (lt === 'host' || lt === 'port' || lt === 'net') { const v = next(); if (v == null) throw new Error(lt + ' needs a value'); if (lt === 'port') return p => p.sport === +v || p.dport === +v; return p => (p.f['ip.addr'] || []).some(a => cmp(a, '==', v)); }
    let field = ALIAS[lt] || lt;
    const op = peek();
    if (['==', '!=', '>', '<', '>=', '<=', 'contains', 'matches', 'eq', 'ne', 'gt', 'lt'].includes(op)) {
      next(); let v = next(); if (v == null) throw new Error('Missing a value after ' + op); v = v.replace(/^"|"$/g, '');
      const o = { eq: '==', ne: '!=', gt: '>', lt: '<' }[op] || op;
      if (field === 'ip.addr' || field === 'tcp.port' || field === 'udp.port' || field === 'eth.addr' || field === 'vlan.id' || field === 'mpls.label') {
        return p => { const a = p.f[field]; if (a == null) return false; const arr = Array.isArray(a) ? a : [a]; return o === '!=' ? arr.every(x => !cmp(x, '==', v)) : arr.some(x => cmp(x, o, v)); };
      }
      if (field === 'port') return p => o === '!=' ? (p.sport !== +v && p.dport !== +v) : [p.sport, p.dport].some(x => cmp(x, o, v));
      return p => { const a = p.f[field]; return Array.isArray(a) ? a.some(x => cmp(x, o, v)) : cmp(a, o, v); };
    }
    return p => { const a = p.f[field]; return Array.isArray(a) ? a.length > 0 : !!a || a === 0 && field !== 'tcp.len'; };
  }
  function and() { let e = atom(); while (['&&', 'and'].includes(String(peek()).toLowerCase())) { next(); const r = atom(), l = e; e = p => l(p) && r(p); } return e; }
  function or() { let e = and(); while (['||', 'or'].includes(String(peek()).toLowerCase())) { next(); const r = and(), l = e; e = p => l(p) || r(p); } return e; }
  const e = or(); if (i < toks.length) throw new Error('Unexpected "' + toks[i] + '"');
  return e;
}

/* ---------- sample capture (synthetic) ---------- */
function sample() {
  const recs = []; let t = 1764849600.0;
  const M = { c: [0x3c, 0x22, 0xfb, 0x10, 0x20, 0x30], g: [0x00, 0x1b, 0x21, 0xaa, 0xbb, 0xcc] };
  const v4 = s => s.split('.').map(Number);
  const v6 = s => { const n = IP.parse6(s); const b = []; for (let i = 15; i >= 0; i--) b.push(Number((n >> BigInt(i * 8)) & 255n)); return b; };
  const be16 = n => [n >> 8 & 255, n & 255], be32 = n => [n >>> 24 & 255, n >> 16 & 255, n >> 8 & 255, n & 255];
  const eth = (src, dst, type, payload) => [...dst, ...src, ...be16(type), ...payload];
  const ip = (s, d, proto, payload, ttl = 64) => [0x45, 0, ...be16(20 + payload.length), ...be16(recs.length * 7 & 0xffff), 0x40, 0, ttl, proto, 0, 0, ...v4(s), ...v4(d), ...payload];
  const ip6p = (s, d, nh, payload) => [0x60, 0, 0, 0, ...be16(payload.length), nh, 64, ...v6(s), ...v6(d), ...payload];
  const tcp = (sp, dp, seq, ack, flags, win, payload = [], opts = []) => { const hl = 20 + opts.length; return [...be16(sp), ...be16(dp), ...be32(seq), ...be32(ack), (hl / 4) << 4, flags, ...be16(win), 0, 0, 0, 0, ...opts, ...payload]; };
  const udp = (sp, dp, payload) => [...be16(sp), ...be16(dp), ...be16(8 + payload.length), 0, 0, ...payload];
  const name = n => [...n.split('.').flatMap(l => [l.length, ...[...l].map(c => c.charCodeAt(0))]), 0];
  const dnsQ = (id, n, qt) => [...be16(id), 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, ...name(n), ...be16(qt), 0, 1];
  const dnsR = (id, n, qt, rc, ans) => [...be16(id), 0x81, 0x80 | rc, 0, 1, ...be16(ans.length), 0, 0, 0, 0, ...name(n), ...be16(qt), 0, 1, ...ans.flatMap(a => [0xc0, 12, ...be16(qt), 0, 1, 0, 0, 0x0e, 0x10, ...be16(a.length), ...a])];
  const add = (dt, bytes) => { t += dt; recs.push({ t, bytes: Uint8Array.from(bytes) }); };
  const C = '192.168.1.23', G = '192.168.1.1', W = '203.0.113.80', X = '203.0.113.81';
  const sni = 'shop.example.org';
  const hello = (() => { const sn = [...sni].map(c => c.charCodeAt(0)); const ext = [0, 0, ...be16(sn.length + 5), ...be16(sn.length + 3), 0, ...be16(sn.length), ...sn, 0, 16, 0, 14, 0, 12, 2, 104, 50, 8, 104, 116, 116, 112, 47, 49, 46, 49, 0, 43, 0, 3, 2, 3, 4]; const body = [3, 3, ...Array(32).fill(7), 0, 0, 2, 0x13, 0x01, 1, 0, ...be16(ext.length), ...ext]; const hs = [1, 0, ...be16(body.length), ...body]; return [0x16, 3, 1, ...be16(hs.length), ...hs]; })();
  const ARP = [0, 1, 8, 0, 6, 4, 0, 1, ...M.c, ...v4(C), 0, 0, 0, 0, 0, 0, ...v4(G)];
  add(0, eth(M.c, [255, 255, 255, 255, 255, 255], 0x0806, ARP));
  add(0.0011, eth(M.g, M.c, 0x0806, [0, 1, 8, 0, 6, 4, 0, 2, ...M.g, ...v4(G), ...M.c, ...v4(C)]));
  add(0.01, eth(M.c, M.g, 0x800, ip(C, G, 17, udp(53001, 53, dnsQ(0x1a2b, sni, 1)))));
  add(0.0182, eth(M.g, M.c, 0x800, ip(G, C, 17, udp(53, 53001, dnsR(0x1a2b, sni, 1, 0, [v4(W)])))));
  const cs = 1000, ss = 5000;
  add(0.002, eth(M.c, M.g, 0x800, ip(C, W, 6, tcp(51544, 443, cs, 0, 0x02, 64240, [], [2, 4, 5, 0xb4, 1, 3, 3, 7, 4, 2, 0, 0]))));
  add(0.0241, eth(M.g, M.c, 0x800, ip(W, C, 6, tcp(443, 51544, ss, cs + 1, 0x12, 65160, [], [2, 4, 5, 0xb4, 1, 3, 3, 9, 4, 2, 0, 0]), 54)));
  add(0.0002, eth(M.c, M.g, 0x800, ip(C, W, 6, tcp(51544, 443, cs + 1, ss + 1, 0x10, 502))));
  add(0.0004, eth(M.c, M.g, 0x800, ip(C, W, 6, tcp(51544, 443, cs + 1, ss + 1, 0x18, 502, hello))));
  const hl = hello.length, d1 = Array(1448).fill(0).map((_, i) => i * 7 & 255);
  add(0.0243, eth(M.g, M.c, 0x800, ip(W, C, 6, tcp(443, 51544, ss + 1, cs + 1 + hl, 0x10, 501), 54)));
  add(0.0011, eth(M.g, M.c, 0x800, ip(W, C, 6, tcp(443, 51544, ss + 1, cs + 1 + hl, 0x10, 501, [0x16, 3, 3, ...be16(1443), ...d1.slice(5)]), 54)));
  add(0.0001, eth(M.g, M.c, 0x800, ip(W, C, 6, tcp(443, 51544, ss + 1 + 1448, cs + 1 + hl, 0x18, 501, [0x17, 3, 3, ...be16(1443), ...d1.slice(5)]), 54)));
  add(0.0003, eth(M.c, M.g, 0x800, ip(C, W, 6, tcp(51544, 443, cs + 1 + hl, ss + 1 + 1448, 0x10, 501))));
  add(0.2310, eth(M.g, M.c, 0x800, ip(W, C, 6, tcp(443, 51544, ss + 1 + 1448, cs + 1 + hl, 0x18, 501, [0x17, 3, 3, ...be16(1443), ...d1.slice(5)]), 54)));
  add(0.0002, eth(M.c, M.g, 0x800, ip(C, W, 6, tcp(51544, 443, cs + 1 + hl, ss + 1 + 2896, 0x10, 0))));
  add(0.1201, eth(M.c, M.g, 0x800, ip(C, W, 6, tcp(51544, 443, cs + 1 + hl, ss + 1 + 2896, 0x10, 512))));
  add(0.0303, eth(M.c, M.g, 0x800, ip(C, W, 6, tcp(51544, 443, cs + 1 + hl, ss + 1 + 2896, 0x11, 512))));
  add(0.0242, eth(M.g, M.c, 0x800, ip(W, C, 6, tcp(443, 51544, ss + 1 + 2896, cs + 2 + hl, 0x11, 501), 54)));
  add(0.0002, eth(M.c, M.g, 0x800, ip(C, W, 6, tcp(51544, 443, cs + 2 + hl, ss + 2 + 2896, 0x10, 512))));
  add(0.4, eth(M.c, M.g, 0x800, ip(C, G, 17, udp(53002, 53, dnsQ(0x2c3d, 'old-api.example.org', 1)))));
  add(0.0161, eth(M.g, M.c, 0x800, ip(G, C, 17, udp(53, 53002, dnsR(0x2c3d, 'old-api.example.org', 1, 3, [])))));
  add(0.2, eth(M.c, M.g, 0x800, ip(C, X, 6, tcp(51990, 22, 777, 0, 0x02, 64240, [], [2, 4, 5, 0xb4, 1, 1, 4, 2]))));
  add(0.0238, eth(M.g, M.c, 0x800, ip(X, C, 6, tcp(22, 51990, 0, 778, 0x14, 0), 54)));
  add(0.3, eth(M.c, M.g, 0x800, ip(C, '8.8.8.8', 1, [8, 0, 0, 0, 0, 1, 0, 1, ...Array(32).fill(0x61)])));
  add(0.0121, eth(M.g, M.c, 0x800, ip('8.8.8.8', C, 1, [0, 0, 0, 0, 0, 1, 0, 1, ...Array(32).fill(0x61)], 118)));
  add(0.2, eth(M.c, M.g, 0x86dd, ip6p('2001:db8:1::23', '2001:db8:ffff::1', 58, [128, 0, 0, 0, 0, 2, 0, 1, ...Array(16).fill(0x62)])));
  add(0.0154, eth(M.g, M.c, 0x86dd, ip6p('2001:db8:ffff::1', '2001:db8:1::23', 58, [129, 0, 0, 0, 0, 2, 0, 1, ...Array(16).fill(0x62)])));
  add(0.1, eth(M.c, M.g, 0x800, ip(C, '203.0.113.200', 17, udp(55123, 443, [0xc3, 0, 0, 0, 1, ...Array(60).fill(0x3c)]))));
  const head = [0xd4, 0xc3, 0xb2, 0xa1, 2, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xff, 0, 0, 1, 0, 0, 0];
  const le32 = n => [n & 255, n >> 8 & 255, n >> 16 & 255, n >>> 24 & 255];
  const parts = [head]; for (const r of recs) { const s = Math.floor(r.t), us = Math.round((r.t - s) * 1e6); parts.push([...le32(s), ...le32(us), ...le32(r.bytes.length), ...le32(r.bytes.length)], [...r.bytes]); }
  return Uint8Array.from(parts.flat()).buffer;
}

/* ---------- UI ---------- */
tool({
  id: 'pcap', nav: 'Pcap viewer', title: 'Private pcap viewer',
  html: `
<div class="head"><div><h1 id="h-pcap">Open a packet capture, privately</h1>
<p>Drop a .pcap or .pcapng file. It is read by this page in your browser and never uploaded, so customer captures stay yours. Get the packet list, Wireshark-style filters, TCP handshake times, retransmissions and resets.</p></div></div>
<div class="drop" id="pc-drop"><p style="margin:0 0 10px"><b style="color:var(--ink)">Drop a capture here</b> or</p><div class="row" style="justify-content:center"><label class="btn go" style="margin:0;color:#0b1433" for="pc-file">Choose file</label><input type="file" id="pc-file" accept=".pcap,.pcapng,.cap,.dmp,application/vnd.tcpdump.pcap" style="position:absolute;opacity:0;width:1px;height:1px"><button class="btn" id="pc-sample">Open a sample capture</button></div><p class="note" style="margin:10px 0 0">Ethernet, VLAN, MPLS, PPPoE, Linux cooked and raw IP captures. Decodes IPv4, IPv6, ARP, TCP, UDP, ICMP, DNS, TLS server names and HTTP.</p></div>
<div id="pc-out"></div>`,
  init(root) {
    const dz = $('#pc-drop', root);
    $('#pc-file', root).addEventListener('change', e => { const f = e.target.files[0]; if (f) openFile(f); });
    $('#pc-sample', root).onclick = () => load(sample(), 'sample-https-session.pcap (synthetic)');
    ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); }));
    dz.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) openFile(f); });
    $('#pc-out', root).addEventListener('click', onClick);
    $('#pc-out', root).addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr.click')) { e.preventDefault(); e.target.click(); } if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target.matches('tr.click')) { e.preventDefault(); const s = e.key === 'ArrowDown' ? e.target.nextElementSibling : e.target.previousElementSibling; if (s?.matches('tr.click')) { s.focus(); s.click(); } } });
    $('#pc-out', root).addEventListener('input', e => { if (e.target.id === 'pc-f') applyFilter(); });
  },
  open() { if (!P.pkts.length) load(sample(), 'sample-https-session.pcap (synthetic)'); }
});
function openFile(f) {
  if (f.size > 400 * 1024 * 1024) { $('#pc-out').innerHTML = `<div class="err">That file is ${fmtBytes(f.size)}. Trim it below 400 MB first, for example with editcap -r.</div>`; return; }
  $('#pc-out').innerHTML = `<p class="muted" style="margin-top:16px">Reading ${esc(f.name)} (${fmtBytes(f.size)})…</p>`;
  const r = new FileReader(); r.onload = () => load(r.result, f.name); r.onerror = () => { $('#pc-out').innerHTML = '<div class="err">The browser could not read that file.</div>'; }; r.readAsArrayBuffer(f);
}
function load(buf, name) {
  try {
    const raw = readCapture(buf);
    if (!raw.length) throw new Error('No packets found in this file.');
    const t0 = raw[0].t, cap = Math.min(raw.length, 300000);
    P.pkts = []; for (let i = 0; i < cap; i++) P.pkts.push(decode(raw[i], i + 1, t0));
    P.streams = analyse(P.pkts); P.name = name; P.sel = null; P.tab = 'packets'; P.limit = 500; P.trunc = raw.length > cap ? raw.length : 0;
    render();
  } catch (e) { $('#pc-out').innerHTML = `<div class="err" role="alert">${esc(e.message)}</div>`; }
}
function render() {
  const pk = P.pkts, last = pk[pk.length - 1], bytes = pk.reduce((s, p) => s + p.len, 0);
  const retr = pk.filter(p => p.f['tcp.analysis.retransmission']).length, rst = pk.filter(p => p.tcp?.F.rst).length;
  const fig = (b, s, c = '') => `<div><b class="${c}">${b}</b><span>${s}</span></div>`;
  $('#pc-out').innerHTML = `
<div class="row" style="justify-content:space-between;margin-top:22px"><h2 style="margin:0;font-family:var(--mono);font-weight:500;font-size:18px;overflow-wrap:anywhere">${esc(P.name)}</h2><span class="note">Read locally, nothing uploaded</span></div>
${P.trunc ? `<p class="warn small">Showing the first 300,000 of ${fmtNum(P.trunc)} packets.</p>` : ''}
<div class="figs">${fig(fmtNum(pk.length), 'packets')}${fig(last.t.toFixed(last.t < 10 ? 3 : 1) + ' s', 'duration')}${fig(fmtBytes(bytes), 'on the wire')}${fig(fmtNum(P.streams.length), 'TCP connections')}${fig(retr, 'retransmissions', retr ? 'warn' : '')}${fig(rst, 'resets', rst ? 'bad' : '')}</div>
<div class="row" style="justify-content:space-between;align-items:end"><div class="seg" id="pc-tabs" role="tablist">${[['packets', 'Packets'], ['convs', 'Connections'], ['find', 'Findings'], ['protos', 'Protocols']].map(([k, l]) => `<button role="tab" data-tab="${k}" aria-pressed="${P.tab === k}" aria-selected="${P.tab === k}">${l}</button>`).join('')}</div></div>
<div id="pc-body" style="margin-top:14px"></div>`;
  body();
}
function body() {
  $$('#pc-tabs button').forEach(b => { b.setAttribute('aria-pressed', b.dataset.tab === P.tab); b.setAttribute('aria-selected', b.dataset.tab === P.tab); });
  const B = $('#pc-body');
  if (P.tab === 'packets') {
    B.innerHTML = `<div class="row" style="align-items:end"><div style="flex:1 1 24em"><label for="pc-f">Display filter</label><input type="search" id="pc-f" class="mono" spellcheck="false" autocomplete="off" placeholder="tcp.port == 443 and not tcp.analysis.retransmission" value="${esc(P.filter || '')}"></div></div>
<div class="chips" style="margin-top:8px">${['tcp.analysis.retransmission', 'tcp.flags.rst', 'dns.flags.rcode != 0', 'tls.sni', 'tcp.flags.syn and not tcp.flags.ack', 'icmp or icmpv6', 'ip.addr == 192.168.1.0/24', 'frame.len > 1000'].map(f => `<button class="chip mono" data-f="${esc(f)}">${esc(f)}</button>`).join('')}</div>
<p class="small" id="pc-fs" style="min-height:1.5em;margin:6px 0"></p>
<div class="split" style="align-items:start"><div class="scroll" id="pc-list" style="max-height:70vh;overflow-y:auto"></div><div id="pc-det"></div></div>`;
    applyFilter();
  }
  if (P.tab === 'convs') {
    const rows = [...P.streams].sort((a, b) => b.bytes - a.bytes);
    B.innerHTML = rows.length ? `<div class="scroll"><table class="stack"><thead><tr><th class="n">#</th><th>Client</th><th>Server</th><th>Name</th><th class="n">Packets</th><th class="n">Bytes</th><th class="n">Duration</th><th class="n">Handshake</th><th class="n">Retrans</th><th>Ended</th></tr></thead><tbody>${rows.slice(0, 2000).map(s => { const [ca, cp] = s.cli.split('|'), [sa, sp] = s.srv.split('|'); return `<tr class="click" data-stream="${s.id}" tabindex="0"><td class="n">${s.id}</td><td class="mono small">${esc(ca)}:${cp}</td><td class="mono small">${esc(sa)}:${sp}</td><td class="small">${esc(s.sni)}</td><td class="n">${s.pk}</td><td class="n">${fmtBytes(s.bytes)}</td><td class="n">${(s.t1 - s.t0).toFixed(3)} s</td><td class="n">${s.hs != null ? fmtMs(s.hs * 1000) : s.syn != null && s.synack == null ? `<span class="bad">${s.rst ? 'refused' : 'no answer'}</span>` : '–'}</td><td class="n ${s.retr ? 'warn' : ''}">${s.retr}</td><td class="small ${s.rst ? 'bad' : ''}">${s.rst ? 'reset' : s.fin ? 'closed' : 'open'}</td></tr>`; }).join('')}</tbody></table></div><p class="note">Select a connection to filter the packet list to it. Handshake is SYN to final ACK as seen at the capture point.</p>` : '<p class="muted">No TCP connections in this capture.</p>';
  }
  if (P.tab === 'find') {
    const F = [];
    for (const s of P.streams) {
      const [sa, sp] = s.srv.split('|');
      if (s.syn != null && s.synack == null && s.rst) F.push(['bad', `Connection refused by ${sa}:${sp}`, `The server answered the SYN with a reset: nothing listens on that port, or a firewall rejects it.`, s.id]);
      else if (s.syn != null && s.synack == null) F.push(['bad', `No answer from ${sa}:${sp}`, 'The SYN got no reply in this capture: a drop, a filter, or the capture ended first.', s.id]);
      if (s.hs != null && s.hs > 0.2) F.push(['warn', `Slow handshake to ${sa}:${sp}: ${fmtMs(s.hs * 1000)}`, 'Over 200 ms from SYN to the final ACK. Long distance or a busy server.', s.id]);
      if (s.retr) F.push(['warn', `${s.retr} retransmission${s.retr > 1 ? 's' : ''} on ${sa}:${sp}`, 'Segments were sent again, so something was lost or delayed on the path.', s.id]);
      if (s.zw) F.push(['warn', `Zero window on ${sa}:${sp}`, 'A receiver told the sender to stop: the application is not reading fast enough.', s.id]);
      if (s.rst && s.synack != null) F.push(['muted', `Reset after setup on ${sa}:${sp}`, 'The connection was aborted instead of closed. Often normal for browsers, worth a look for APIs.', s.id]);
    }
    const nx = P.pkts.filter(p => p.dns?.qr && p.dns.rc);
    for (const p of nx.slice(0, 50)) F.push(['warn', `DNS ${RC[p.dns.rc] || p.dns.rc} for ${p.dns.qn}`, `Answer from ${p.src}.`, null, p.no]);
    const q = new Map(); for (const p of P.pkts) if (p.dns && !p.dns.qr) q.set(p.dns.id + p.dst, p); for (const p of P.pkts) if (p.dns?.qr) q.delete(p.dns.id + p.src);
    for (const p of [...q.values()].slice(0, 30)) F.push(['bad', `DNS query for ${p.dns.qn} got no answer`, `Sent to ${p.dst}.`, null, p.no]);
    const ptb = P.pkts.filter(p => p.layers.some(l => l.f.some(f => f[0] === 'Next-hop MTU')));
    for (const p of ptb.slice(0, 20)) F.push(['warn', 'Path MTU message', p.info + ' from ' + p.src + '. Check tunnel MTU and MSS clamping.', null, p.no]);
    const frag = P.pkts.filter(p => p.f['ip.fragment']).length; if (frag) F.push(['muted', `${frag} fragmented packets`, 'Fragmentation often points to an MTU mismatch.', null, null]);
    B.innerHTML = F.length ? `<div class="grid2">${F.map(([c, t, d, s, n]) => `<div class="panel"><b class="${c}">${esc(t)}</b><p class="small" style="margin:6px 0 8px">${esc(d)}</p>${s != null ? `<button class="btn small" data-stream="${s}">Show connection ${s}</button>` : n ? `<button class="btn small" data-no="${n}">Show packet ${n}</button>` : ''}</div>`).join('')}</div>` : '<p class="ok" style="font-size:18px">Nothing stands out: no resets, retransmissions, failed lookups or unanswered connections.</p>';
  }
  if (P.tab === 'protos') {
    const c = new Map(); for (const p of P.pkts) { const k = p.proto; const o = c.get(k) || { n: 0, b: 0 }; o.n++; o.b += p.len; c.set(k, o); }
    const rows = [...c.entries()].sort((a, b) => b[1].b - a[1].b), mx = rows[0][1].b;
    const talk = new Map(); for (const p of P.pkts) if (p.v) for (const a of [p.src, p.dst]) talk.set(a, (talk.get(a) || 0) + p.len);
    const tt = [...talk.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12), tm = tt[0]?.[1] || 1;
    const bar = (l, v, m, txt) => `<div style="display:grid;grid-template-columns:minmax(0,11em) minmax(0,1fr) auto;gap:10px;align-items:center;margin:6px 0"><span class="small mono" style="overflow-wrap:anywhere">${esc(l)}</span><div style="background:var(--bg2);border-radius:5px;height:16px"><div style="height:100%;width:${Math.max(1, v / m * 100)}%;background:var(--c1);border-radius:5px"></div></div><span class="small" style="white-space:nowrap">${txt}</span></div>`;
    B.innerHTML = `<div class="grid2"><div><h2>By protocol</h2>${rows.map(([k, o]) => bar(k, o.b, mx, `${fmtNum(o.n)} pkts · ${fmtBytes(o.b)}`)).join('')}</div><div><h2>Top talkers</h2>${tt.map(([a, b]) => bar(a, b, tm, fmtBytes(b))).join('') || '<p class="muted">No IP traffic.</p>'}</div></div>`;
  }
}
function applyFilter() {
  const el = $('#pc-f'); P.filter = el ? el.value : P.filter || '';
  let fn; try { fn = compile(P.filter || ''); $('#pc-f')?.removeAttribute('aria-invalid'); } catch (e) { $('#pc-fs').innerHTML = `<span class="bad">${esc(e.message)}</span>`; $('#pc-f')?.setAttribute('aria-invalid', 'true'); return; }
  P.view = P.pkts.filter(p => { try { return fn(p); } catch { return false; } });
  $('#pc-fs').innerHTML = P.filter ? `${fmtNum(P.view.length)} of ${fmtNum(P.pkts.length)} packets match` : `<span class="muted">Fields: ip.addr, ip.src, tcp.port, udp.port, tcp.stream, tcp.flags.syn, tcp.analysis.retransmission, dns.qry.name, tls.sni, frame.len, vlan.id. Also host 10.0.0.1, port 53, and, or, not.</span>`;
  list();
}
function list() {
  const L = P.view.slice(0, P.limit);
  $('#pc-list').innerHTML = `<table><thead><tr><th class="n">No.</th><th class="n">Time</th><th>Source</th><th>Destination</th><th>Proto</th><th class="n hide-sm">Len</th><th>Info</th></tr></thead><tbody>${L.map(p => `<tr class="click${P.sel === p.no ? ' sel' : ''}" data-no="${p.no}" tabindex="0"><td class="n">${p.no}</td><td class="n">${p.t.toFixed(4)}</td><td class="mono small" style="overflow-wrap:anywhere">${esc(p.src)}</td><td class="mono small" style="overflow-wrap:anywhere">${esc(p.dst)}</td><td>${esc(p.proto)}</td><td class="n hide-sm">${p.len}</td><td class="small" style="overflow-wrap:anywhere">${p.flag ? `<span class="${p.flag === 'Reset' ? 'bad' : 'warn'}">[${p.flag}]</span> ` : ''}${esc(p.info)}</td></tr>`).join('')}</tbody></table>${P.view.length > P.limit ? `<button class="btn small" id="pc-more" style="margin:10px 0">Show ${Math.min(1000, P.view.length - P.limit)} more</button>` : ''}`;
  detail();
}
function detail() {
  const p = P.pkts[P.sel - 1], D = $('#pc-det'); if (!D) return;
  if (!p) { D.innerHTML = '<div class="panel"><p class="muted" style="margin:0">Select a packet to see its layers and bytes.</p></div>'; return; }
  const sl = p.layers[P.selLayer ?? p.layers.length - 1] || p.layers[0];
  const d = p.data, n = Math.min(d.length, 4096);
  let hex = '';
  for (let o = 0; o < n; o += 16) {
    let hx = '', as = '';
    for (let i = o; i < o + 16; i++) { const inR = i >= sl.start && i < sl.end; if (i < n) { const b = d[i]; hx += (inR ? '<span class="hl">' : '') + b.toString(16).padStart(2, '0') + (inR ? '</span>' : '') + ' '; as += (inR ? '<span class="hl">' : '') + (b > 31 && b < 127 ? esc(String.fromCharCode(b)) : '.') + (inR ? '</span>' : ''); } else hx += '   '; if (i === o + 7) hx += ' '; }
    hex += o.toString(16).padStart(4, '0') + '  ' + hx + ' ' + as + '\n';
  }
  D.innerHTML = `<div class="panel" style="position:sticky;top:70px"><div class="row" style="justify-content:space-between"><h3 style="margin:0">Packet ${p.no}</h3><span class="small muted">${p.len} bytes${p.stream != null ? ` · <button class="btn small" data-stream="${p.stream}">Follow connection ${p.stream}</button>` : ''}</span></div>
<div class="tree" style="margin-top:8px">${p.layers.map((l, i) => `<details${l === sl ? ' open' : ''} data-layer="${i}"><summary>${esc(l.name)}${l.f[0] ? ' <span class="muted">' + esc(l.name === 'Frame' ? l.f[1][1] : l.f.slice(0, 2).map(f => f[1]).join(' → ')) + '</span>' : ''}</summary>${l.f.map(([k, v]) => `<div class="f">${esc(k)}: <span style="color:var(--ink)">${esc(v)}</span></div>`).join('')}</details>`).join('')}</div>
<div class="hex" style="margin-top:10px">${hex}</div>${d.length > n ? '<p class="small muted">First 4 KB shown.</p>' : ''}</div>`;
}
function onClick(e) {
  const tab = e.target.closest('[data-tab]'); if (tab) { P.tab = tab.dataset.tab; body(); return; }
  const f = e.target.closest('[data-f]'); if (f) { $('#pc-f').value = f.dataset.f; applyFilter(); return; }
  if (e.target.id === 'pc-more') { P.limit += 1000; list(); return; }
  const st = e.target.closest('[data-stream]'); if (st) { P.tab = 'packets'; P.filter = 'tcp.stream == ' + st.dataset.stream; body(); return; }
  const sm = e.target.closest('summary'); if (sm) { const det = sm.parentElement; P.selLayer = +det.dataset.layer; e.preventDefault(); detail(); return; }
  const r = e.target.closest('[data-no]');
  if (r) { const no = +r.dataset.no; if (!r.matches('tr')) { P.tab = 'packets'; P.filter = ''; P.sel = no; P.selLayer = null; body(); $(`#pc-list tr[data-no="${no}"]`)?.scrollIntoView({ block: 'center' }); return; } P.sel = no; P.selLayer = null; $$('#pc-list tr.sel').forEach(x => x.classList.remove('sel')); r.classList.add('sel'); detail(); }
}
}
