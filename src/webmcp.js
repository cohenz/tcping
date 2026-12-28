/* WebMCP: tcping's tools for AI agents that run in the visitor's browser (https://webmachinelearning.github.io/webmcp/).
   This is its own small script, loaded before app.js, so the tools are registered even if the main app fails
   to load. It registers as soon as navigator.modelContext exists (some agents add it after the page starts).
   Tools that drive the page call window.tcpingAgent, which app.js sets up (src/js/98-webmcp.js). */
(function () {
  'use strict';
  var PAGES = {{AGENT_PAGES}};
  var origin = location.origin && location.origin !== 'null' ? location.origin : 'https://tcping.com';
  var text = function (x) { return { content: [{ type: 'text', text: typeof x === 'string' ? x : JSON.stringify(x, null, 2) }] }; };
  var app = function () { return window.tcpingAgent; };
  var notReady = 'The page has not finished loading. Wait a moment and try again, or open ' + origin + '/ in the browser.';

  var tools = [
    {
      name: 'tcping_find_tools',
      description: 'List the free network tools on tcping.com (ping, traceroute, DNS, email DNS, IP, port, subnet, config and capture tools), optionally filtered by words such as "dns", "mx" or "subnet". Returns each tool\'s name, page URL and what it does.',
      inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Optional words to filter by, e.g. "dns propagation"' } } },
      annotations: { readOnlyHint: true },
      execute: function (args) {
        var w = String((args && args.query) || '').toLowerCase().split(/\s+/).filter(Boolean);
        var hits = PAGES.filter(function (p) {
          var hay = (p.name + ' ' + p.blurb + ' ' + p.title + ' ' + p.slug).toLowerCase();
          return w.every(function (x) { return hay.indexOf(x) >= 0; });
        });
        return Promise.resolve(text(hits.map(function (p) { return { tool: p.slug, name: p.name, url: origin + '/' + p.slug + '/', does: p.blurb, about: p.lead || p.title }; })));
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
      execute: function (args) {
        args = args || {};
        var a = app();
        if (a) return Promise.resolve(text(a.open(String(args.input || ''), String(args.tool || ''))));
        var slug = String(args.tool || '').replace(/^\/+|\/+$/g, '');
        if (slug && !PAGES.some(function (p) { return p.slug === slug; })) return Promise.resolve(text('Unknown tool "' + slug + '". Call tcping_find_tools for the list.'));
        var url = origin + '/' + (slug ? slug + '/' : (args.input ? '?q=' + encodeURIComponent(args.input) : ''));
        location.href = url;
        return Promise.resolve(text({ opening: url }));
      }
    },
    {
      name: 'tcping_subnet_calculator',
      description: 'Calculate an IPv4 or IPv6 subnet: network, first and last address, netmask, wildcard and number of addresses. Accepts CIDR (10.0.0.0/22), an address with a netmask (10.0.0.1 255.255.252.0) or an IPv6 prefix (2001:db8::/48). Runs offline in the page.',
      inputSchema: { type: 'object', properties: { subnet: { type: 'string', description: 'e.g. 192.168.1.10/26 or 2001:db8::/48' } }, required: ['subnet'] },
      annotations: { readOnlyHint: true },
      execute: function (args) {
        var a = app();
        return Promise.resolve(text(a ? a.subnet(String((args && args.subnet) || '')) : notReady));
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
      execute: function (args) {
        args = args || {};
        var n = String(args.name || '').trim().replace(/^https?:\/\//i, '').replace(/[/:].*$/, '');
        var type = String(args.type || 'A').toUpperCase();
        var v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(n);
        if (v4) { type = 'PTR'; n = [v4[4], v4[3], v4[2], v4[1]].join('.') + '.in-addr.arpa'; }
        else if (type === 'PTR' && n.indexOf(':') >= 0 && app()) n = app().ptrName(n) || n;
        if (!n) return Promise.resolve(text('Give a domain name.'));
        var ask = function (base) {
          return fetch(base + '?name=' + encodeURIComponent(n) + '&type=' + type, { headers: { accept: 'application/dns-json' } })
            .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
        };
        return ask('https://cloudflare-dns.com/dns-query').catch(function () { return ask('https://dns.google/resolve'); }).then(function (j) {
          var status = { 0: 'NOERROR', 2: 'SERVFAIL', 3: 'NXDOMAIN', 5: 'REFUSED' }[j.Status] || 'rcode ' + j.Status;
          return text({ name: n, type: type, status: status, dnssec_validated: !!j.AD, answers: (j.Answer || []).map(function (x) { return { name: x.name, type: x.type, ttl: x.TTL, data: x.data }; }) });
        }, function (e) { return text('Lookup failed: ' + (e && e.message || e)); });
      }
    }
  ];

  var done = false;
  function register() {
    if (done) return true;
    var mc = navigator.modelContext;
    if (!mc) return false;
    done = true;
    if (typeof mc.registerTool === 'function') {
      tools.forEach(function (t) { try { mc.registerTool(t); } catch (e) { if (window.console) console.warn('WebMCP: could not register ' + t.name, e); } });
    } else if (typeof mc.provideContext === 'function') {
      try { mc.provideContext({ tools: tools }); } catch (e) { if (window.console) console.warn('WebMCP', e); }
    }
    return true;
  }
  if (!register()) {
    var tries = 0;
    var timer = setInterval(function () { if (register() || ++tries > 40) clearInterval(timer); }, 250);
    document.addEventListener('DOMContentLoaded', register);
    window.addEventListener('load', register);
  }
})();
