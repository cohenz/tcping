/* ---------- WebMCP: tools for AI agents that run in the visitor's browser ----------
   https://webmachinelearning.github.io/webmcp/ . Registered on page load where the browser offers
   navigator.modelContext. Everything runs in this page, exactly as if the visitor used the site. */
{
const text = x => ({ content: [{ type: 'text', text: typeof x === 'string' ? x : JSON.stringify(x, null, 2) }] });
const full = p => location.origin + pagePath(p);
const go = (p, q) => { Router.show(p.tool, q, true, p); window.scrollTo({ top: 0 }); };
const agentTools = [
  {
    name: 'tcping_find_tools',
    description: 'List the free network tools on tcping.com (ping, traceroute, DNS, email DNS, IP, port, subnet, config and capture tools), optionally filtered by words such as "dns", "mx" or "subnet". Returns each tool\'s name, page URL and what it does.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Optional words to filter by, e.g. "dns propagation"' } } },
    annotations: { readOnlyHint: true },
    async execute({ query = '' } = {}) {
      const w = String(query).toLowerCase().split(/\s+/).filter(Boolean);
      const hits = PAGES.filter(p => p.slug && w.every(x => (p.name + ' ' + p.blurb + ' ' + p.title + ' ' + p.slug).toLowerCase().includes(x)));
      return text(hits.map(p => ({ tool: p.slug, name: p.name, url: full(p), does: p.blurb, about: p.lead || p.title })));
    }
  },
  {
    name: 'tcping_open_tool',
    description: 'Open a tcping tool in this page for the user. Give "input" (a domain, IP, host:port, AS number, subnet or MAC address) and tcping picks the best tool and starts it, or also give "tool" (a slug from tcping_find_tools, e.g. "dns-propagation-checker") to choose one. Network tests run from Globalping probes worldwide; results appear on the page and in a shareable link.',
    inputSchema: {
      type: 'object',
      properties: {
        input: { type: 'string', description: 'What to test, e.g. example.com, example.com:443, 8.8.8.8, AS13335, 10.0.0.0/22' },
        tool: { type: 'string', description: 'Optional tool slug, e.g. tcp-ping, ping, traceroute, dns-lookup, mx-lookup, port-checker, subnet-calculator' }
      }
    },
    async execute({ input = '', tool: slug = '' } = {}) {
      const want = slug ? pageBySlug(String(slug).replace(/^\/+|\/+$/g, '')) : null;
      if (slug && !want) return text(`Unknown tool "${slug}". Call tcping_find_tools for the list.`);
      const options = input && homeSuggest ? homeSuggest(String(input)) : [];
      const pick = want ? options.find(([s]) => s === want.slug) : options[0];
      const p = want || (pick && pageBySlug(pick[0]));
      if (!p) return text('Could not tell what to do with that input. Try a domain, IP, host:port, AS number, subnet or MAC address, or name a tool.');
      const q = Object.fromEntries(Object.entries({ ...(p.q || {}), ...(pick ? pick[1] : {}) }).map(([k, v]) => [k, String(v)]));
      if (!pick) q._p = '1';
      go(p, q);
      return text({ opened: p.name, url: location.href, started: !!q.run, note: q.run ? 'The test is running; read the results from the page.' : input && pick ? 'The tool is open with the input filled in; results are on the page.' : 'The tool is open; fill in the form on the page.' });
    }
  },
  {
    name: 'tcping_subnet_calculator',
    description: 'Calculate an IPv4 or IPv6 subnet: network, first and last address, netmask, wildcard and number of addresses. Accepts CIDR (10.0.0.0/22), an address with a netmask (10.0.0.1 255.255.252.0) or an IPv6 prefix (2001:db8::/48). Runs offline in the page.',
    inputSchema: { type: 'object', properties: { subnet: { type: 'string', description: 'e.g. 192.168.1.10/26 or 2001:db8::/48' } }, required: ['subnet'] },
    annotations: { readOnlyHint: true },
    async execute({ subnet = '' } = {}) {
      const c = IP.cidr(String(subnet));
      if (!c) return text(`"${subnet}" is not a subnet. Use CIDR like 10.0.0.0/22, or an address and mask.`);
      const B = IP.bits(c.v), last = IP.last(c), size = 1n << BigInt(B - c.len), mask = IP.mask(c.len, c.v);
      const r = { subnet: IP.str(c), version: c.v, prefix_length: c.len, network: IP.fmt(c.v, c.n), last_address: IP.fmt(c.v, last), addresses: size.toString() };
      if (c.v === 4) {
        Object.assign(r, { netmask: IP.fmt4(mask), wildcard: IP.fmt4(~mask & 0xffffffffn), broadcast: c.len < 31 ? IP.fmt4(last) : null });
        if (c.len < 31) Object.assign(r, { first_host: IP.fmt4(c.n + 1n), last_host: IP.fmt4(last - 1n), usable_hosts: (size - 2n).toString() });
      }
      if (!c.exact) r.note = `${subnet} is a host inside ${IP.str(c)}.`;
      r.open_in_browser = location.origin + '/' + IP.str(c);
      return text(r);
    }
  },
  {
    name: 'tcping_dns_lookup',
    description: 'Look up DNS records for a domain over DNS-over-HTTPS (Cloudflare, falling back to Google). Types: A, AAAA, CNAME, MX, NS, TXT, SOA, CAA, PTR (give an IP for PTR). Returns the answers with TTLs and whether DNSSEC validated.',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string', description: 'Domain, or an IP address for a PTR lookup' }, type: { type: 'string', enum: ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SOA', 'CAA', 'PTR'], description: 'Record type (default A)' } },
      required: ['name']
    },
    annotations: { readOnlyHint: true },
    async execute({ name = '', type = 'A' } = {}) {
      let n = String(name).trim().replace(/^https?:\/\//i, '').replace(/[/:].*$/, '');
      type = String(type || 'A').toUpperCase();
      const ip = IP.parse(n);
      if (ip && type !== 'PTR') type = 'PTR';
      if (type === 'PTR' && ip) n = ip.v === 4 ? IP.fmt4(ip.n).split('.').reverse().join('.') + '.in-addr.arpa' : IP.full6(ip.n).replace(/:/g, '').split('').reverse().join('.') + '.ip6.arpa';
      if (!n) return text('Give a domain name.');
      try {
        const j = await doh(n, type);
        const status = { 0: 'NOERROR', 2: 'SERVFAIL', 3: 'NXDOMAIN', 5: 'REFUSED' }[j.Status] || 'rcode ' + j.Status;
        return text({ name: n, type, status, dnssec_validated: !!j.AD, answers: (j.Answer || []).map(a => ({ name: a.name, type: a.type, ttl: a.TTL, data: a.data })) });
      } catch (e) { return text('Lookup failed: ' + netError(e)); }
    }
  }
];
const mc = navigator.modelContext;
if (mc) {
  if (typeof mc.registerTool === 'function') { for (const t of agentTools) { try { mc.registerTool(t); } catch (e) { console.warn('WebMCP', t.name, e); } } }
  else if (typeof mc.provideContext === 'function') { try { mc.provideContext({ tools: agentTools }); } catch (e) { console.warn('WebMCP', e); } }
}
}
