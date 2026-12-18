/* ---------- hooks for the WebMCP tools in src/webmcp.js (registered by that script, which loads first) ---------- */
{
const go = (p, q) => { Router.show(p.tool, q, true, p); window.scrollTo({ top: 0 }); };
window.tcpingAgent = {
  /* open the right tool for an input (as the home box does), or a named tool, prefilled */
  open(input, slug) {
    const want = slug ? pageBySlug(slug.replace(/^\/+|\/+$/g, '')) : null;
    if (slug && !want) return `Unknown tool "${slug}". Call tcping_find_tools for the list.`;
    const options = input && homeSuggest ? homeSuggest(input) : [];
    const pick = want ? options.find(([s]) => s === want.slug) : options[0];
    const p = want || (pick && pageBySlug(pick[0]));
    if (!p) return 'Could not tell what to do with that input. Try a domain, IP, host:port, AS number, subnet or MAC address, or name a tool.';
    const q = Object.fromEntries(Object.entries({ ...(p.q || {}), ...(pick ? pick[1] : {}) }).map(([k, v]) => [k, String(v)]));
    if (!pick) q._p = '1';
    go(p, q);
    return { opened: p.name, url: location.href, started: !!q.run, note: q.run ? 'The test is running; read the results from the page.' : input && pick ? 'The tool is open with the input filled in; results are on the page.' : 'The tool is open; fill in the form on the page.' };
  },
  subnet(subnet) {
    const c = IP.cidr(subnet);
    if (!c) return `"${subnet}" is not a subnet. Use CIDR like 10.0.0.0/22, or an address and mask.`;
    const B = IP.bits(c.v), last = IP.last(c), size = 1n << BigInt(B - c.len), mask = IP.mask(c.len, c.v);
    const r = { subnet: IP.str(c), version: c.v, prefix_length: c.len, network: IP.fmt(c.v, c.n), last_address: IP.fmt(c.v, last), addresses: size.toString() };
    if (c.v === 4) {
      Object.assign(r, { netmask: IP.fmt4(mask), wildcard: IP.fmt4(~mask & 0xffffffffn), broadcast: c.len < 31 ? IP.fmt4(last) : null });
      if (c.len < 31) Object.assign(r, { first_host: IP.fmt4(c.n + 1n), last_host: IP.fmt4(last - 1n), usable_hosts: (size - 2n).toString() });
    }
    if (!c.exact) r.note = `${subnet} is a host inside ${IP.str(c)}.`;
    r.open_in_browser = location.origin + '/' + IP.str(c);
    return r;
  },
  /* ip6.arpa name of an IPv6 address */
  ptrName(s) { const ip = IP.parse(s); return ip && ip.v === 6 ? IP.full6(ip.n).replace(/:/g, '').split('').reverse().join('.') + '.ip6.arpa' : null; }
};
}
