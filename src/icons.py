"""Line icons for the toolbox (24x24, drawn with currentColor strokes), plus what kind of tool each page is.

build.py puts them in the sidebar and in app.js (home grid). Keep them simple: one idea per icon.
"""

ICONS = {
    # website checks
    'website-speed-test': '<path d="M3.5 18a8.5 8.5 0 1 1 17 0"/><path d="m12 18 4.5-6.5M7 18h0M12 6v2.5M5.5 10.5l1.8 1.2"/>',
    'ai-readiness-checker': '<path d="M11 3.5 13 9l5.5 2-5.5 2-2 5.5L9 13l-5.5-2L9 9zM19 16v5M16.5 18.5h5"/>',
    # ping & reachability
    'tcp-ping': '<circle cx="6" cy="12" r="2.5"/><path d="M11 8.5a5 5 0 0 1 0 7M14.5 5.5a9.5 9.5 0 0 1 0 13M18 2.5a14 14 0 0 1 0 19"/>',
    'ping': '<path d="M2 12h4l3-7 5 14 3-7h5"/>',
    'traceroute': '<circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/><path d="M7 19h8.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H17"/>',
    'mtr': '<path d="M3 21h18M6 21v-7M10.5 21V9M15 21v-5M19.5 21V5"/>',
    'is-it-down': '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    'ssl-checker': '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5M12 14.5v2.5"/>',
    'port-checker': '<path d="M9 2.5v5M15 2.5v5M6 7.5h12v4a6 6 0 0 1-12 0zM12 17.5v4"/>',
    # dns & email
    'dns-lookup': '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>',
    'dns-propagation-checker': '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3.6 8.5h16.8M3.6 15.5h16.8"/>',
    'reverse-dns-lookup': '<path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/>',
    'mx-lookup': '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 7 8.5 6 8.5-6"/>',
    'spf-checker': '<path d="M12 3 20 6v6c0 4.6-3.4 7.9-8 9-4.6-1.1-8-4.4-8-9V6z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
    'dmarc-checker': '<path d="M3 10 12 4l9 6v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="m3.5 10.5 8.5 6 8.5-6"/>',
    'dkim-checker': '<circle cx="8" cy="15" r="4.5"/><path d="M11.2 11.8 20 3M16 7l3 3M18.5 4.5l2 2"/>',
    'spf-generator': '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    'dmarc-generator': '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M12 11v6M9 14h6"/>',
    # ip & routing
    'what-is-my-ip': '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    'ip-lookup': '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.5"/><path d="M12 1.5v3.5M12 19v3.5M1.5 12H5M19 12h3.5"/>',
    'asn-lookup': '<circle cx="5" cy="6" r="2.2"/><circle cx="19" cy="6" r="2.2"/><circle cx="12" cy="18.5" r="2.2"/><path d="M7.2 6h9.6M6.1 8l4.8 8.6M17.9 8l-4.8 8.6"/>',
    'mac-address-lookup': '<rect x="6" y="6" width="12" height="12" rx="1.5"/><path d="M9.5 2.5V6M14.5 2.5V6M9.5 18v3.5M14.5 18v3.5M2.5 9.5H6M2.5 14.5H6M18 9.5h3.5M18 14.5h3.5"/>',
    # calculators
    'subnet-calculator': '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 12h18M12 3v18"/>',
    'ipv6-subnet-calculator': '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
    'cidr-aggregator': '<path d="M6 3v5a6 6 0 0 0 6 6v7M18 3v5a6 6 0 0 1-6 6M9 18l3 3 3-3"/>',
    'mtu-calculator': '<path d="m12 3 9 4.5-9 4.5-9-4.5z"/><path d="m3 12 9 4.5 9-4.5M3 16.5 12 21l9-4.5"/>',
    'bandwidth-delay-calculator': '<path d="M3.5 18a8.5 8.5 0 1 1 17 0"/><path d="m12 18 4.5-6.5M7 18h0"/>',
    # configs & captures
    'acl-tester': '<path d="M3 4h18l-7 8.5V19l-4 2v-8.5z"/>',
    'config-diff': '<rect x="3" y="4" width="8" height="16" rx="1.5"/><rect x="13" y="4" width="8" height="16" rx="1.5"/><path d="M5.5 9h3M5.5 13h3M15.5 9h3M15.5 13h3"/>',
    'pcap-viewer': '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M7.5 14.5h2l1.5-3 2 5.5 1.5-2.5h2"/>',
}

CAT_ICONS = {
    'web': ICONS['website-speed-test'],
    'reach': ICONS['tcp-ping'],
    'dns': ICONS['is-it-down'],
    'ip': ICONS['what-is-my-ip'],
    'calc': '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8.5 11.5h0M12 11.5h0M15.5 11.5h0M8.5 15h0M12 15h0M15.5 15h0M8.5 18h0M12 18h0M15.5 18h0"/>',
    'files': ICONS['config-diff'],
}

# what each page does with your input: tested from probes around the world, looked up live, or kept in the browser
KINDS = [
    ('world', 'Worldwide', 'Tested from probes in 50+ countries'),
    ('live', 'Live', 'Looks up public DNS and routing data'),
    ('local', 'Private', 'Runs in your browser, nothing is sent'),
]
_TOOL_KIND = {'tcping': 'world', 'port': 'world', 'speed': 'world', 'ready': 'world', 'dns': 'live', 'mail': 'live', 'myip': 'live', 'lookup': 'live'}
_SLUG_KIND = {'spf-generator': 'local', 'dmarc-generator': 'local'}


def kind(p):
    return _SLUG_KIND.get(p['slug']) or _TOOL_KIND.get(p['tool'], 'local')


def svg(inner, cls='ic'):
    return (f'<svg class="{cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" '
            f'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">{inner}</svg>')
