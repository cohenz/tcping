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

![The global TCP ping tool on tcping.com](docs/screenshots/tcping.png)

## Tools

| Tool | What it does |
| --- | --- |
| **TCP ping** | TCP ping, ICMP ping, HTTP, DNS, MTR and traceroute from up to 50 probes worldwide, with a latency map and a link you can share |
| **ASN & peering** | Routing, RPKI and neighbours for an IP, prefix, host or AS. Give it two AS numbers to see the exchanges and buildings they share |
| **DNS** | Common record types from two DNS-over-HTTPS resolvers side by side, with DNSSEC status |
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

tcping is one static HTML file. It has no server code, accounts or database.

- The calculators, config tools and pcap viewer run only in your browser. Nothing you paste or open is sent anywhere.
- Network tests go straight from your browser to free public services:
  - [Globalping](https://globalping.io) by jsDelivr for probes around the world, at about 250 tests an hour for each visitor
  - [RIPEstat](https://stat.ripe.net) and [PeeringDB](https://www.peeringdb.com) for routing and peering data
  - Cloudflare and Google for DNS over HTTPS
- Rate limits apply to each visitor, not to the site, so the site costs nothing to run and never probes anything from its own server.

You can also type a command in the address bar on the live site: `tcping.com/example.com:443`, `tcping.com/AS13335` or `tcping.com/10.0.0.0/22`.

## Build and run it yourself

You need Python 3 and nothing else.

```sh
git clone https://github.com/cohenz/tcping.git
cd tcping
python3 build.py          # writes dist/
python3 -m http.server -d dist 8000
```

Then open http://localhost:8000. The offline tools also work when you open `dist/index.html` directly.

To host it, upload everything in `dist/` to any static web host, including the hidden `.htaccess` file. On Apache or LiteSpeed, `.htaccess` turns on HTTPS, the address-bar commands and a strict Content Security Policy. On other hosts, send every unknown path to `index.html` to keep the address-bar commands working.

## Project layout

```
build.py            joins the pieces below into dist/index.html
src/shell.html      page layout, styles and the header and footer
src/js/NN-*.js      one file per tool, joined in order (00-core.js holds shared helpers)
src/mask.hex        the dotted world map, as a bitmask
src/pages/          terms and privacy pages
src/static/         .htaccess, robots.txt, sitemap.xml and the social preview image
```

## Feedback and contributing

Bug reports, tool ideas and pull requests are welcome. [Open an issue](https://github.com/cohenz/tcping/issues/new) or email info@tcping.com.

Keep the rules that make tcping what it is:

- Everything runs in the browser. No backend and no build tools beyond `build.py`.
- No accounts, cookies or ad networks. Anonymous, cookie-free visit and tool-use counts via GoatCounter (no inputs or targets are sent).
- Only free public APIs that allow calls from a browser, and only ones that rate-limit each visitor.

## Licence

[MIT](LICENSE). Measurement data comes from the services above, under their own terms.
