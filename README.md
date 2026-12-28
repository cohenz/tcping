<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo-light.svg" width="72" height="72" alt="tcping logo">
  </picture>
</p>

<h1 align="center">tcping</h1>

<p align="center">
  <b>A free network toolbox that runs in your browser.</b><br>
  No sign-up, no cookies, no backend.<br>
  <a href="https://tcping.com"><b>tcping.com</b></a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/home-dark.png">
  <img src="docs/screenshots/home.png" alt="The tcping.com home page: every tool on one screen, grouped in drawers">
</picture>

![The global TCP ping tool on tcping.com](docs/screenshots/tcping.png)

## Tools

| Tool | What it does |
| --- | --- |
| **Website speed test** | Times a site from 12 cities and runs Google Lighthouse, then names the slow part: DNS, network, server or the page |
| **Google & AI readiness** | Can Google show the page, may AI crawlers read it, can AI agents use it, and is it fast worldwide? One plain list of fixes |
| **What is my IP** | Your public IPv4 and IPv6, provider, ASN, rough location and reverse DNS |
| **Open port checker** | Can the internet reach this port? Three outside probes try to connect |
| **TCP ping** | TCP ping, ICMP ping, HTTP, DNS, MTR and traceroute from up to 50 probes worldwide, with a latency map and a link you can share |
| **ASN & peering** | Routing, RPKI and neighbours for an IP, prefix, host or AS. Give it two AS numbers to see the exchanges and buildings they share |
| **DNS** | Common record types from two DNS-over-HTTPS resolvers side by side, with DNSSEC status. Also reverse DNS |
| **DNS propagation** | Resolve a name from up to 50 countries and see which answer each place gets |
| **Email DNS** | MX lookup, SPF checker (follows every include and counts the 10-lookup limit), DMARC and DKIM checkers, SPF and DMARC generators |
| **MAC address lookup** | Vendor of a MAC from the IEEE registry, searched in the browser; bulk lists, all formats, EUI-64 |
| **Subnets** | IPv4 and IPv6 subnet calculator in CIDR, mask or wildcard form. Resize it and watch the bits move, or split it into smaller subnets |
| **CIDR tools** | Aggregate, de-duplicate and compare prefix lists |
| **ACL tester** | Paste a Cisco-style access list or prefix-list and test packets or routes against it. Also flags lines that can never match |
| **Config diff** | Compares two configs in sections, so you see that an interface changed and not just a line |
| **MTU & MSS** | Stack up GRE, IPsec, VXLAN, MPLS and more to get the MTU and MSS that fit |
| **Throughput** | Bandwidth-delay product, TCP window and transfer-time math |
| **Pcap viewer** | Opens .pcap and .pcapng files in the page, with filters, TCP handshake times, retransmissions and resets. The capture is never uploaded |

| ACL tester | Pcap viewer |
| --- | --- |
| ![ACL tester](docs/screenshots/acl-tester.png) | ![Pcap viewer](docs/screenshots/pcap-viewer.png) |
| **Subnet calculator** | **MTU & MSS stack** |
| ![Subnet calculator](docs/screenshots/subnet.png) | ![MTU and MSS stack](docs/screenshots/mtu.png) |

## How it works

tcping is a set of static pages. It has no server code, accounts or database. Every tool has its own page (like `/dns-lookup/` or `/what-is-my-ip/`) with an explainer and FAQ, so search engines can find each one.

- The calculators, config tools and pcap viewer run only in your browser. Nothing you paste or open is sent anywhere.
- Network tests go straight from your browser to free public services:
  - [Globalping](https://globalping.io) by jsDelivr for probes around the world, at about 250 tests an hour for each visitor
  - [RIPEstat](https://stat.ripe.net) and [PeeringDB](https://www.peeringdb.com) for routing and peering data
  - Cloudflare and Google for DNS over HTTPS
  - Google PageSpeed Insights and the Chrome UX Report for the website checks. They need a free API key: `GOOGLE_KEY` in `src/catalog.py`. Use your own, limited to your website and those two APIs
  - [ipify](https://www.ipify.org) to show your own IP
- The MAC vendor list is the public IEEE registry, shipped with the site (`src/static/data/oui.txt`, refresh with `python3 tools/update_oui.py`).
- Rate limits apply to each visitor, not to the site, so the site costs nothing to run and never probes anything from its own server.

### For AI agents

- Every page is real HTML before any script runs (one H1, title, description, canonical, JSON-LD for Organization, WebSite, WebApplication, FAQ and breadcrumbs).
- `/llms.txt` and `/llms-full.txt` describe the site; every page has a Markdown copy at `<page>/index.md`, and `.htaccess` serves it to clients that send `Accept: text/markdown`. Pages send `Link` headers to both.
- `robots.txt` declares Content Signals (`search=yes, ai-input=yes, ai-train=yes`) and the sitemap.
- In browsers with [WebMCP](https://webmachinelearning.github.io/webmcp/), the page registers four tools on load (`src/webmcp.js`, a small script of its own that loads before the app): find tools, open a tool for an input, subnet calculator and DNS lookup. The home search box is also a declarative WebMCP form.
- Unknown paths get a real 404 (`404.html`); only paths that look like a command (`/AS13335`, `/8.8.8.8`, `/example.com:443` …) are answered by the app. There is no MCP server, because the site has no backend, so `/.well-known/mcp/server-card.json` is a 404.

You can also type a command in the address bar on the live site: `tcping.com/example.com:443`, `tcping.com/AS13335` or `tcping.com/10.0.0.0/22`. Short names pick the test: `/ping/example.com`, `/trace/…`, `/mtr/…`, `/up/…`, `/ssl/…`, `/port/example.com:443`, `/dns/…`, `/propagation/…`, `/speed/…`, `/ready/…`, `/mx/…`, `/spf/…`, `/dmarc/…` and `/ip` (the list is `SHORT` in `src/js/00-core.js` and must match `.htaccess`). Every tool shows its own shortcut under the input. Browsers can add tcping as a search engine (OpenSearch), and the home page box understands domains, IPs, AS numbers, subnets and MAC addresses.

## Build and run it yourself

You need Python 3 and nothing else.

```sh
git clone https://github.com/cohenz/tcping.git
cd tcping
python3 build.py          # writes dist/
python3 -m http.server -d dist 8000
```

Then open http://localhost:8000. The offline tools also work when you open `dist/index.html` directly.

To check that every tool still works after a change, run `tests/run.sh` (needs Node.js and Playwright). It runs each tool's main flow with the outside services mocked and the live CSP enforced, in light and dark mode, then tests navigation, search, the tool drawer, share links and every internal link.

To add a page or tool, add an entry to `src/catalog.py` (URL, title, explainer, FAQ) and, for a new tool, a file in `src/js/`. The build writes one page per entry plus `sitemap.xml`.

To host it, upload everything in `dist/` to any static web host, including the hidden `.htaccess` file. On Apache or LiteSpeed, `.htaccess` turns on HTTPS, the address-bar commands and a strict Content Security Policy. On other hosts, send every unknown path to `index.html` to keep the address-bar commands working.

## Project layout

```
build.py            writes one page per catalog entry, plus assets/app.<hash>.js and .css, sitemap.xml
src/catalog.py      every page: URL, title, description, explainer, FAQ, menu category
src/icons.py        the line icon of every tool and what kind it is (Worldwide, Live or Private)
src/shell.html      page layout: top bar, the tool drawer on the left (wide screens), footer
src/app.css         styles
src/js/NN-*.js      one file per tool, joined in order (00-core.js holds shared helpers)
src/mask.hex        the dotted world map, as a bitmask
src/pages/          terms and privacy pages
src/static/         .htaccess, robots.txt, opensearch.xml, manifest, social image, data/oui.txt
tests/              browser checks for every tool (tests/run.sh)
tools/update_oui.py refreshes the MAC vendor list from the IEEE registry
```

## Feedback and contributing

Bug reports, tool ideas and pull requests are welcome. [Open an issue](https://github.com/cohenz/tcping/issues/new) or email info@tcping.com.

Keep the rules that make tcping what it is:

- Everything runs in the browser. No backend and no build tools beyond `build.py`.
- No accounts, cookies or ad networks. Anonymous, cookie-free visit and tool-use counts via GoatCounter (no inputs or targets are sent).
- Only free public APIs that allow calls from a browser, and only ones that rate-limit each visitor.

## Licence

[MIT](LICENSE). Measurement data comes from the services above, under their own terms.
