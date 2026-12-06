/* ---------- what is my IP: your public IPv4 / IPv6, network, rough location, reverse DNS ---------- */
{
let shown = false;
tool({
  id: 'myip', title: 'What is my IP address?',
  html: `
<div class="head"><div><h1 id="h-myip">What is my IP address?</h1>
<p>Your public IP address as the internet sees it, with your provider, network and approximate location.</p></div></div>
<div class="ipcards" id="mi-cards" aria-live="polite">
 <div class="ipcard"><span>Your IPv4</span><b id="mi-v4" class="mono">…</b><button class="btn small" data-copy="v4" hidden>Copy</button></div>
 <div class="ipcard"><span>Your IPv6</span><b id="mi-v6" class="mono">…</b><button class="btn small" data-copy="v6" hidden>Copy</button></div>
</div>
<div id="mi-out"></div>
<div class="grid2" style="margin-top:18px"><div class="panel"><h2 class="h3">This browser</h2><div id="mi-br" class="small"></div></div>
<div class="panel"><h2 class="h3">Next steps</h2><div class="row" id="mi-next"></div></div></div>
<p class="note" style="margin-top:18px">Your addresses come from <a href="https://www.ipify.org" rel="noopener">ipify</a>; network and location from the <a href="https://stat.ripe.net/docs/data_api" rel="noopener">RIPEstat Data API</a>, which uses MaxMind GeoLite2 data; reverse DNS from Cloudflare DNS. tcping does not store them.</p>`,
  init(root) {
    root.addEventListener('click', e => { const b = e.target.closest('button[data-copy]'); if (b) copy($('#mi-' + b.dataset.copy).textContent, 'Address copied'); });
    const ua = navigator.userAgent, br = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Unknown';
    const os = /Windows/.test(ua) ? 'Windows' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS X/.test(ua) ? 'macOS' : /Android/.test(ua) ? 'Android' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'Unknown';
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const rows = [['Browser', br + ' on ' + os], ['Language', navigator.languages?.join(', ') || navigator.language], ['Time zone', tz], ['Screen', `${screen.width} × ${screen.height} at ${devicePixelRatio}x`], ['Cookies', navigator.cookieEnabled ? 'on' : 'off'], ['Do Not Track', navigator.doNotTrack === '1' ? 'on' : 'off'], ['User agent', ua]];
    $('#mi-br', root).innerHTML = `<table><tbody>${rows.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td class="${k === 'User agent' ? 'mono small' : ''}" style="overflow-wrap:anywhere">${esc(v)}</td></tr>`).join('')}</tbody></table>`;
  },
  open() { if (!shown) { shown = true; run(); } }
});
async function run() {
  let ips;
  try { ips = await myIPs(); } catch { ips = {}; }
  const set = (v, ip) => { $('#mi-' + v).textContent = ip || (v === 'v6' ? 'No IPv6 connection' : 'Not detected'); $('#mi-' + v).classList.toggle('muted', !ip); $(`button[data-copy="${v}"]`).hidden = !ip; };
  set('v4', ips.v4); set('v6', ips.v6);
  const main = ips.v4 || ips.v6;
  if (!main) { $('#mi-out').innerHTML = `<div class="err" role="alert">${esc(netError(new TypeError()))}</div>`; return; }
  $('#mi-next').innerHTML = `<a class="btn small" href="/port-checker/#port?t=${encodeURIComponent(main)}">Check if a port is open on it</a><a class="btn small" href="/ip-lookup/#lookup?q=${encodeURIComponent(main)}">Full IP lookup</a><a class="btn small" href="/ping/#tcping?t=${encodeURIComponent(main)}&type=ping&run=1">Ping it from 20 countries</a><a class="btn small" href="/traceroute/#tcping?t=${encodeURIComponent(main)}&type=traceroute&run=1">Trace to it</a>`;
  const list = [ips.v4, ips.v6].filter(Boolean);
  const out = await Promise.all(list.map(async ip => {
    const [ni, geo, ptr] = await Promise.all([
      ripeStat('network-info', { resource: ip }).catch(() => null),
      ripeStat('maxmind-geo-lite', { resource: ip }).catch(() => null),
      doh(IP.ptrName(IP.parse(ip).v, IP.parse(ip).n), 'PTR').then(j => dohAns(j, 'PTR')[0]).catch(() => null)
    ]);
    const asn = ni?.asns?.[0];
    const holder = asn ? await ripeStat('as-overview', { resource: 'AS' + asn }).then(d => d.holder).catch(() => '') : '';
    const loc = geo?.located_resources?.[0]?.locations?.[0];
    return { ip, asn, holder, prefix: ni?.prefix, loc, ptr };
  }));
  const place = l => l ? [l.city, l.country && (new Intl.DisplayNames(['en'], { type: 'region' }).of(l.country) || l.country)].filter(Boolean).join(', ') : 'Unknown';
  const fig = (b, s) => `<div><b style="white-space:normal;font-size:clamp(18px,2.2vw,24px)">${b}</b><span>${s}</span></div>`;
  const first = out[0];
  const pts = out.filter(o => o.loc?.latitude != null).map(o => ({ lat: o.loc.latitude, lon: o.loc.longitude, ms: 20, state: 'ok', title: o.ip }));
  $('#mi-out').innerHTML = `<div class="figs">${fig(esc(first.holder || 'Unknown'), 'internet provider or network')}${fig(first.asn ? `<a href="/asn-lookup/#lookup?q=AS${first.asn}">AS${first.asn}</a>` : '–', 'network number (ASN)')}${fig(esc(place(first.loc)), 'approximate location')}${fig(`<span class="mono" style="font-size:.8em">${esc(first.ptr || 'none')}</span>`, 'reverse DNS name')}</div>
${out.length > 1 && out[1].asn !== first.asn ? `<p class="small">Your IPv6 goes through <b>${esc(out[1].holder || 'AS' + out[1].asn)}</b> (AS${esc(out[1].asn)}), a different network from your IPv4.</p>` : ''}
${pts.length ? `<div class="fig mapbox" style="max-width:760px"><svg id="mi-map" role="img" aria-label="Approximate location on a world map"></svg></div>` : ''}
<div class="scroll"><table><thead><tr><th>Address</th><th>Network</th><th>Announced prefix</th><th>Location</th><th>Reverse DNS</th></tr></thead><tbody>${out.map(o => `<tr><td class="mono small">${esc(o.ip)}</td><td>${o.asn ? `<a href="/asn-lookup/#lookup?q=AS${o.asn}">AS${o.asn}</a> ` : ''}${esc(o.holder || '')}</td><td class="mono small">${o.prefix ? `<a href="/subnet-calculator/#subnet?q=${encodeURIComponent(o.prefix)}">${esc(o.prefix)}</a>` : '–'}</td><td>${esc(place(o.loc))}</td><td class="mono small">${esc(o.ptr || '–')}</td></tr>`).join('')}</tbody></table></div>`;
  const svg = $('#mi-map'); if (svg) drawWorld(svg, pts, {});
}
}
