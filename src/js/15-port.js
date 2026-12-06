/* ---------- open port checker: can the internet reach this port? (Globalping TCP from outside) ---------- */
{
const GP = 'https://api.globalping.io/v1/measurements';
const COMMON = [[22, 'SSH'], [80, 'HTTP'], [443, 'HTTPS'], [3389, 'RDP'], [8080, 'HTTP alt'], [25565, 'Minecraft'], [32400, 'Plex'], [1194, 'OpenVPN'], [25, 'SMTP'], [21, 'FTP'], [5900, 'VNC'], [8443, 'HTTPS alt']];
const FROM = [{ magic: 'Europe', limit: 1 }, { magic: 'North America', limit: 1 }, { magic: 'Asia', limit: 1 }];
const PRIV = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '127.0.0.0/8', '169.254.0.0/16', '100.64.0.0/10', '0.0.0.0/8', '::1/128', 'fc00::/7', 'fe80::/10'].map(c => IP.cidr(c));
let busy = false;
tool({
  id: 'port', title: 'Open port checker',
  html: `
<div class="head"><div><h1 id="h-port">Open port checker</h1>
<p>Check whether a port is reachable from the internet, tested from outside your network. Your public IP is filled in for you.</p></div></div>
<form class="cmd portcmd" id="po-form" autocomplete="off"><input type="text" id="po-h" aria-label="Host name or IP address" placeholder="your public IP" spellcheck="false" autocapitalize="off"><input type="number" id="po-p" aria-label="Port" placeholder="port" min="1" max="65535" value="443"><button class="btn go" id="po-go" type="submit">Check port</button></form>
<div class="chips" id="po-common" style="margin-top:12px" role="group" aria-label="Common ports">${COMMON.map(([p, n]) => `<button type="button" class="chip" data-port="${p}">${p} <span class="muted">${n}</span></button>`).join('')}</div>
<div id="po-out" aria-live="polite"></div>
<p class="note" style="margin-top:18px">Three probes, in Europe, North America and Asia, each try to open a TCP connection to the port through <a href="https://globalping.io" rel="noopener">Globalping</a>. Only check addresses you own or have permission to test.</p>`,
  init(root) {
    $('#po-form', root).addEventListener('submit', e => { e.preventDefault(); run(); });
    $('#po-common', root).addEventListener('click', e => { const b = e.target.closest('button[data-port]'); if (!b) return; $('#po-p').value = b.dataset.port; sync(); run(); });
    $('#po-p', root).addEventListener('input', sync);
    myIPs().then(ips => { if (!$('#po-h').value && (ips.v4 || ips.v6)) { $('#po-h').value = ips.v4 || ips.v6; $('#po-h').dataset.mine = '1'; } });
    sync();
  },
  open(q) {
    let t = q.t || '';
    const m = /^\[([0-9a-f:.]+)\]:(\d{1,5})$/i.exec(t) || ((t.match(/:/g) || []).length === 1 && /^(.+):(\d{1,5})$/.exec(t));
    if (m) { t = m[1]; $('#po-p').value = m[2]; }
    if (t) { $('#po-h').value = t.replace(/^\[|\]$/g, ''); delete $('#po-h').dataset.mine; }
    if (q.p) $('#po-p').value = q.p;
    sync();
    if (q.run && t) run();
  }
});
function sync() { $$('#po-common button').forEach(b => b.setAttribute('aria-pressed', b.dataset.port === $('#po-p').value)); }
const show = h => { $('#po-out').innerHTML = h; };
async function run() {
  if (busy) return;
  let host = $('#po-h').value.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^\[|\]$/g, '');
  const port = +$('#po-p').value;
  if (!host) { const ips = await myIPs(); host = ips.v4 || ips.v6 || ''; $('#po-h').value = host; }
  if (!host) return show(`<div class="err" role="alert">Type a host name or IP address to check.</div>`);
  if (!(port >= 1 && port <= 65535)) return show(`<div class="err" role="alert">Ports go from 1 to 65535.</div>`);
  const ip = IP.parse(host);
  if (ip && PRIV.some(c => c.v === ip.v && IP.contains(c, { v: ip.v, n: ip.n, len: IP.bits(ip.v) }))) return show(`<div class="err" role="alert">${esc(host)} is a private address that only works inside your own network, so nobody on the internet can reach it. Check your public IP instead${$('#po-h').dataset.mine ? '' : ' (see <a href="/what-is-my-ip/">what is my IP</a>)'}.</div>`);
  if (!ip && !/^[a-z0-9_-]+(\.[a-z0-9_-]+)*\.[a-z]{2,}$/i.test(host)) return show(`<div class="err" role="alert">That doesn’t look like a host name or IP address.</div>`);
  Router.set('port', { t: host, p: port, run: '1' });
  busy = true; $('#po-go').disabled = true;
  const label = (host.includes(':') ? `[${host}]` : host) + ':' + port;
  show(`<p class="muted" style="margin-top:20px">Connecting to ${esc(label)} from three continents…</p>`);
  try {
    const r = await fetch(GP, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'ping', target: host, locations: FROM, measurementOptions: { protocol: 'TCP', port, packets: 3 } }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (r.status === 429) throw new Error('You have used this hour’s free tests from this network. Try again a bit later.');
      throw new Error((j?.error?.message || 'The check was refused') + (j?.error?.params ? ': ' + Object.values(j.error.params).join(' ') : ''));
    }
    let m; const t0 = Date.now();
    do { await sleep(800); m = await getJSON(GP + '/' + j.id); } while (m.status === 'in-progress' && Date.now() - t0 < 40000);
    render(m, label);
  } catch (e) { show(`<div class="err" role="alert">${esc(netError(e))}</div>`); }
  finally { busy = false; $('#po-go').disabled = false; }
}
function render(m, label) {
  const R = (m.results || []).map(r => ({ where: [r.probe?.city, r.probe?.country].filter(Boolean).join(', '), net: r.probe?.network || '', asn: r.probe?.asn, ok: (r.result?.stats?.rcv || 0) > 0, ms: r.result?.stats?.avg, raw: r.result?.rawOutput || '', st: r.result?.status }));
  const open = R.filter(r => r.ok).length;
  const verdict = open ? `<span class="ok">Open</span>` : R.length ? `<span class="bad">Closed or filtered</span>` : `<span class="warn">No answer</span>`;
  const resolveErr = R.length && R.every(r => /resolve|unknown host|not known/i.test(r.raw));
  show(`<div class="portverdict"><span class="mono">${esc(label)}</span><b>${verdict}</b><span class="muted">${open} of ${R.length} outside probes could connect</span></div>
${resolveErr ? '<div class="err">The probes could not resolve that host name. Check the spelling, or use the IP address.</div>' : ''}
<div class="scroll"><table class="stack"><thead><tr><th>Probe</th><th>Network</th><th>Result</th><th class="n">Connect time</th></tr></thead><tbody>${R.map(r => `<tr><td>${esc(r.where)}</td><td>${esc(r.net)} <span class="muted small">AS${esc(r.asn)}</span></td><td>${r.ok ? '<span class="ok">connected</span>' : '<span class="bad">no connection</span>'}</td><td class="n">${r.ok ? fmtMs(r.ms) : '–'}</td></tr>`).join('')}</tbody></table></div>
${!open ? `<div class="panel" style="margin-top:16px"><h3>Why could it be closed?</h3><ul class="small" style="margin:0;padding-left:20px"><li>Nothing is listening: check that the app or server is running and bound to this port.</li><li>A firewall on the device or in the cloud (security group) blocks it.</li><li>The router has no port-forwarding rule to the device, or forwards to an old local IP.</li><li>Your provider uses CGNAT: if your router's WAN address is not your public IP, inbound connections can't reach you.</li><li>Your provider blocks the port (25 and 80 are often blocked on home lines).</li></ul></div>` : ''}`);
}
}
