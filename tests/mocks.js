// Fake answers for the outside services, in each API's real response shape. The browser still enforces
// the page's CSP before a request reaches these routes, so CSP problems still show up as console errors.
const PROBES = [
  { continent: 'EU', country: 'DE', city: 'Frankfurt', asn: 24940, network: 'Hetzner Online', latitude: 50.11, longitude: 8.68 },
  { continent: 'NA', country: 'US', state: 'VA', city: 'Ashburn', asn: 16509, network: 'Amazon.com', latitude: 39.04, longitude: -77.49 },
  { continent: 'AS', country: 'JP', city: 'Tokyo', asn: 2516, network: 'KDDI', latitude: 35.68, longitude: 139.69 },
  { continent: 'SA', country: 'BR', city: 'Sao Paulo', asn: 28573, network: 'Claro', latitude: -23.55, longitude: -46.63 },
  { continent: 'OC', country: 'AU', city: 'Sydney', asn: 1221, network: 'Telstra', latitude: -33.87, longitude: 151.21 },
];
const store = new Map(); let nid = 0;
const ROBOTS = 'User-agent: *\nDisallow: /cart\n\nUser-agent: GPTBot\nUser-agent: CCBot\nDisallow: /\n\nUser-agent: PerplexityBot\nDisallow: /\n\nSitemap: https://example.com/sitemap.xml\n';
/* a real Lighthouse 13.9 result for a deliberately slow page, cut down to what the site reads */
const LIGHTHOUSE = require('./lighthouse.json');
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
function psi(route, req) {
  const u = new URL(req.url()), cats = u.searchParams.getAll('category');
  if (/quota/.test(u.searchParams.get('url'))) return route.fulfill({ status: 429, contentType: 'application/json', headers: cors, body: '{"error":{"code":429,"message":"Quota exceeded"}}' });
  const categories = Object.fromEntries(Object.entries(LIGHTHOUSE.categories).filter(([k]) => cats.includes(k.toUpperCase().replace('-', '_'))));
  const m = (percentile, category) => ({ percentile, category });
  const loadingExperience = { id: u.searchParams.get('url'), metrics: { LARGEST_CONTENTFUL_PAINT_MS: m(3120, 'AVERAGE'), INTERACTION_TO_NEXT_PAINT: m(180, 'FAST'), CUMULATIVE_LAYOUT_SHIFT_SCORE: m(4, 'FAST') } };
  return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ id: u.searchParams.get('url'), loadingExperience, lighthouseResult: { ...LIGHTHOUSE, categories } }) });
}
function crux(route, req) {
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
  const n = 40, day = i => { const d = new Date(Date.UTC(2026, 11, 26) - (n - 1 - i) * 7 * 864e5); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() }; };
  const s = f => ({ percentilesTimeseries: { p75s: Array.from({ length: n }, (_, i) => i === 7 ? null : f(i)) } });
  return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ record: { key: JSON.parse(req.postData()), metrics: { largest_contentful_paint: s(i => 2300 + i * 20 + (i % 5) * 40), interaction_to_next_paint: s(i => 240 - i), cumulative_layout_shift: s(i => (.05 - i / 4000).toFixed(2)) }, collectionPeriods: Array.from({ length: n }, (_, i) => ({ firstDate: day(i), lastDate: day(i) })) } }) });
}
const IPV4 = '93.184.215.14';
function gpResult(body, i) {
  const ms = 12 + i * 47, t = body.type, mo = body.measurementOptions || {};
  const base = { status: 'finished', resolvedAddress: IPV4, resolvedHostname: body.target, rawOutput: 'mock output' };
  if (t === 'ping') return { ...base, stats: { min: ms - 1, avg: ms, max: ms + 2, total: 3, rcv: 3, drop: 0, loss: 0 }, timings: [{ rtt: ms }, { rtt: ms + 1 }, { rtt: ms - 1 }] };
  if (t === 'http' && /^\/robots\.txt$/.test(mo.request?.path || '')) return { ...base, statusCode: 200, truncated: false, headers: { 'content-type': 'text/plain' }, rawBody: ROBOTS, timings: { total: 90, dns: 5, tcp: 20, tls: 20, firstByte: 40, download: 1 } };
  if (t === 'http' && body.target === 'moved.example.com') return { ...base, statusCode: 301, headers: { location: 'https://www.example.com/' }, timings: { total: 80, dns: 5, tcp: 20, tls: 20, firstByte: 30, download: 1 } };
  if (t === 'http') return { ...base, statusCode: 200, statusCodeName: 'OK', headers: { server: 'mock', 'content-type': 'text/html' }, timings: { total: ms * 3, dns: 5, tcp: ms, tls: ms, firstByte: ms * 2, download: 2 },
    tls: { authorized: true, protocol: 'TLSv1.3', cipherName: 'TLS_AES_256_GCM_SHA384', createdAt: '2026-10-01T00:00:00Z', expiresAt: '2027-03-01T00:00:00Z', issuer: { C: 'US', O: "Let's Encrypt", CN: 'R11' }, subject: { CN: body.target, alt: 'DNS:' + body.target } } };
  if (t === 'dns') return { ...base, statusCode: 0, statusCodeName: 'NOERROR', resolver: '1.1.1.1', answers: [{ name: body.target + '.', type: (mo.query || {}).type || 'A', ttl: 300, class: 'IN', value: i === 4 ? '93.184.215.15' : IPV4 }], timings: { total: ms } };
  if (t === 'mtr' || t === 'traceroute') {
    const hops = [{ resolvedAddress: '10.0.0.1', resolvedHostname: 'gw.local', asn: [], stats: { min: 1, avg: 1, max: 2, loss: 0 }, timings: [{ rtt: 1 }] },
      { resolvedAddress: '198.51.100.1', resolvedHostname: 'core1.example.net', asn: [64500], stats: { min: ms / 2, avg: ms / 2, max: ms / 2 + 1, loss: 0 }, timings: [{ rtt: ms / 2 }] },
      { resolvedAddress: IPV4, resolvedHostname: body.target, asn: [15133], stats: { min: ms, avg: ms, max: ms + 1, loss: 0 }, timings: [{ rtt: ms }] }];
    return { ...base, hops };
  }
  return base;
}
function globalping(route, req) {
  const u = new URL(req.url());
  if (req.method() === 'POST') {
    const body = JSON.parse(req.postData() || '{}'); const id = 'mock' + (++nid);
    const rq = body.measurementOptions?.request; /* what Globalping does from February 22, 2027 */
    if (/signin/.test(body.target) && rq && ((rq.path && !/^\/($|robots\.txt$)/.test(rq.path)) || rq.query)) return route.fulfill({ status: 401, contentType: 'application/json', headers: cors, body: '{"error":{"type":"authentication_required","message":"Sign in"}}' });
    const n = body.locations?.[0]?.limit && body.locations.length === 1 ? Math.min(5, body.locations[0].limit) : Math.min(5, body.locations?.length || 3);
    store.set(id, { body, n, polls: 0 });
    return route.fulfill({ status: 202, contentType: 'application/json', headers: { 'x-ratelimit-remaining': '240', 'x-ratelimit-reset': '3000', 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' }, body: JSON.stringify({ id, probesCount: n }) });
  }
  const id = u.pathname.split('/').pop(); const s = store.get(id);
  if (!s) return route.fulfill({ status: 404, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ error: { message: 'Couldn\'t find the requested measurement.', type: 'not_found' } }) });
  s.polls++;
  const fin = s.polls >= 2;
  const results = PROBES.slice(0, s.n).map((p, i) => ({ probe: p, result: fin || i < 2 ? gpResult(s.body, i) : { status: 'in-progress', rawOutput: '' } }));
  return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ id, type: s.body.type, status: fin ? 'finished' : 'in-progress', target: s.body.target, probesCount: s.n, measurementOptions: s.body.measurementOptions, locations: s.body.locations, results }) });
}
const TYPES = { 1: 'A', 2: 'NS', 5: 'CNAME', 6: 'SOA', 12: 'PTR', 15: 'MX', 16: 'TXT', 28: 'AAAA', 43: 'DS', 48: 'DNSKEY', 257: 'CAA', 65: 'HTTPS' };
const NUM = Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [v, +k]));
function doh(route, req) {
  const u = new URL(req.url()); const name = (u.searchParams.get('name') || '').replace(/\.$/, '').toLowerCase();
  let type = u.searchParams.get('type') || 'A'; if (/^\d+$/.test(type)) type = TYPES[type] || type; type = type.toUpperCase();
  const ans = [];
  const add = (t, data, ttl = 300) => ans.push({ name: name + '.', type: NUM[t], TTL: ttl, data });
  if (type === 'A') add('A', IPV4);
  if (type === 'AAAA') add('AAAA', '2606:2800:21f:cb07:6820:80da:af6b:8b2c');
  if (type === 'MX' && !name.startsWith('_')) add('MX', '10 mail.' + name + '.');
  if (type === 'NS') { add('NS', 'a.iana-servers.net.'); add('NS', 'b.iana-servers.net.'); }
  if (type === 'SOA') add('SOA', 'ns.icann.org. noc.dns.icann.org. 2026121401 7200 3600 1209600 3600');
  if (type === 'CAA') add('CAA', '0 issue "letsencrypt.org"');
  if (type === 'DS') add('DS', '370 13 2 BE74359954660069D5C63D200C39F5603827D7DD02B56F120EE9F3A8 6764247C');
  if (type === 'DNSKEY') add('DNSKEY', '257 3 13 mdsswUyr3DPW132mOi8V9xESWE8jTo0dxCjjnopKl+GqJxpVXckHAeF+KkxLbxILfDLUT0rAK9iUzy1L53eKGQ==');
  if (type === 'PTR') add('PTR', 'host-203-0-113-7.example.net.');
  if (type === 'TXT') {
    if (name.startsWith('_dmarc.')) add('TXT', '"v=DMARC1; p=reject; rua=mailto:dmarc@' + name.slice(7) + '; adkim=s; aspf=s"');
    else if (name.includes('._domainkey.')) { if (name.startsWith('selector1.') || name.startsWith('google.') || name.startsWith('default.')) add('TXT', '"v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAzu8Jk1V2C6nQ" "rC8qPpY4wD0x0Kq7v2xYb0Yc1RkCwIDAQAB"'); }
    else if (name.startsWith('_spf.')) add('TXT', '"v=spf1 ip4:198.51.100.0/24 ip6:2001:db8::/32 -all"');
    else if (!name.startsWith('_')) { add('TXT', '"v=spf1 include:_spf.' + name + ' mx -all"'); add('TXT', '"google-site-verification=abc123"'); }
  }
  const body = { Status: ans.length || ['A', 'AAAA', 'NS', 'SOA'].includes(type) ? 0 : 0, TC: false, RD: true, RA: true, AD: true, CD: false, Question: [{ name: name + '.', type: NUM[type] || 1 }], Answer: ans.length ? ans : undefined };
  return route.fulfill({ status: 200, contentType: 'application/dns-json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
}
function ripe(route, req) {
  const u = new URL(req.url()); const call = u.pathname.split('/')[2]; const res = u.searchParams.get('resource') || '';
  const asn = (res.match(/\d+/) || ['13335'])[0];
  const D = {
    'network-info': { prefix: res.includes(':') ? '2001:db8::/32' : '203.0.113.0/24', asns: ['64500'] },
    'prefix-overview': { announced: true, resource: res, asns: [{ asn: 64500, holder: 'EXAMPLE-NET - Example Networks' }], block: { resource: '203.0.0.0/8', desc: 'APNIC', name: 'IANA' }, related_prefixes: ['203.0.112.0/23'] },
    'rpki-validation': { status: 'valid', validating_roas: [{ prefix: '203.0.113.0/24', max_length: 24, origin: '64500', validity: 'valid' }] },
    'as-overview': { holder: 'AS' + asn + ' Example holder', announced: true, block: { desc: 'Assigned by ARIN' } },
    'announced-prefixes': { prefixes: [{ prefix: '203.0.113.0/24' }, { prefix: '198.51.100.0/24' }, { prefix: '2001:db8::/32' }] },
    'asn-neighbours': { neighbours: [{ asn: 174, type: 'left', power: 40 }, { asn: 3356, type: 'left', power: 35 }, { asn: 64501, type: 'right', power: 3 }] },
    'maxmind-geo-lite': { located_resources: [{ resource: res, locations: [{ city: 'Amsterdam', country: 'NL', latitude: 52.37, longitude: 4.9 }] }] },
  };
  return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ status: 'ok', data: D[call] || {} }) });
}
function pdb(route, req) {
  const u = new URL(req.url()); const p = u.pathname.split('/').pop(); const a = +(u.searchParams.get('asn') || 13335);
  const D = {
    net: [{ id: a, asn: a, name: 'Net' + a, info_type: 'Content', info_traffic: '1-5Tbps', info_ratio: 'Balanced', info_scope: 'Global', policy_general: 'Open', info_prefixes4: 1000, info_prefixes6: 200, irr_as_set: 'AS-NET' + a, website: 'https://example.com' }],
    netixlan: [{ ix_id: 31, name: 'DE-CIX Frankfurt', speed: 100000, ipaddr4: '80.81.192.1', ipaddr6: '2001:7f8::1', is_rs_peer: true, operational: true, asn: a }, { ix_id: 26, name: 'AMS-IX', speed: 400000, ipaddr4: '80.249.208.1', ipaddr6: null, is_rs_peer: false, operational: true, asn: a }],
    netfac: [{ fac_id: 1, name: 'Equinix FR5', city: 'Frankfurt', country: 'DE' }, { fac_id: 2, name: 'Digital Realty AMS', city: 'Amsterdam', country: 'NL' }],
  };
  return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ data: D[p] || [] }) });
}
async function install(ctx) {
  await ctx.route('https://api.globalping.io/**', globalping);
  await ctx.route(/https:\/\/(cloudflare-dns\.com|dns\.google)\//, doh);
  await ctx.route('https://www.googleapis.com/**', psi);
  await ctx.route('https://chromeuxreport.googleapis.com/**', crux);
  await ctx.route('https://stat.ripe.net/**', ripe);
  await ctx.route('https://www.peeringdb.com/**', pdb);
  await ctx.route('https://api.ipify.org/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ip":"203.0.113.7"}' }));
  await ctx.route('https://api6.ipify.org/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ip":"2001:db8::7"}' }));
  await ctx.route(/goatcounter|gc\.zgo\.at/, r => r.abort());
}
module.exports = { install };
