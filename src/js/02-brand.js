/* ---------- the name, where people will need it next: address-bar shortcut, tab name, signed copies, result image ---------- */
const Brand = (() => {
  const HOST = HTTP && !/^(localhost|127\.|.*claude)/.test(location.hostname) ? location.host.replace(/^www\./, '') : 'tcping.com';
  /* shown until something has been tested, so the shortcut is there to learn from the start */
  const EXAMPLE = { 'tcp-ping': 'example.com:443', ping: 'ping/example.com', traceroute: 'trace/example.com', mtr: 'mtr/example.com', 'is-it-down': 'up/example.com', 'ssl-checker': 'ssl/example.com', 'port-checker': 'port/example.com:443',
    'website-speed-test': 'speed/example.com', 'ai-readiness-checker': 'ready/example.com', 'dns-propagation-checker': 'propagation/example.com', 'dns-lookup': 'dns/example.com', 'reverse-dns-lookup': 'dns/8.8.8.8', 'mx-lookup': 'mx/example.com', 'spf-checker': 'spf/example.com', 'dmarc-checker': 'dmarc/example.com',
    'what-is-my-ip': 'ip', 'ip-lookup': '8.8.8.8', 'asn-lookup': 'AS13335', 'mac-address-lookup': '00:1a:2b:3c:4d:5e', 'subnet-calculator': '10.0.0.0/22', 'ipv6-subnet-calculator': '2001:db8::/48' };
  const address = short => HOST + '/' + short;

  /* one line under the tool's input: the address that opens this tool with this target */
  function line(id) {
    const sec = document.getElementById('t-' + id); if (!sec) return null;
    let el = sec.querySelector('.again');
    if (!el) {
      el = document.createElement('p'); el.className = 'again';
      el.innerHTML = '<span></span> <a class="mono"></a> <button type="button" class="linkb" data-b="copy">Copy</button><button type="button" class="linkb" data-b="app" hidden>Install tcping as an app</button>';
      el.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.b === 'copy') copy(el.querySelector('a').href, 'Address copied');
        else install();
      });
      const form = sec.querySelector('form.cmd');
      if (form) form.after(el); else sec.querySelector('.wrap').append(el);
    }
    return el;
  }
  /* done = a test was run for q: name the tab after it too, the way you would type it */
  function show(id, q = {}, done = false) {
    if (id === 'home') return;
    const page = Router.page, own = shortFor(id, q, page), short = own || EXAMPLE[page?.slug] || (page ? page.slug : '');
    const el = line(id); if (!el || !short) return;
    const a = el.querySelector('a');
    el.querySelector('span').textContent = own && id !== 'myip' ? 'Next time, just type' : EXAMPLE[page?.slug] ? 'Shortcut: type' : 'Find this tool again at';
    a.textContent = address(short); a.href = (HTTP ? '/' : 'https://tcping.com/') + short;
    el.querySelector('[data-b=app]').hidden = !prompt;
    if (done && own) document.title = 'tcping ' + own.replace(/^([a-z]+)\//, (m, w) => SHORT[w] ? w + ' ' : m);
  }

  /* browsers that can install the site say so with this event; offer it quietly on the same line */
  let prompt = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; $$('.again [data-b=app]').forEach(b => b.hidden = false); });
  window.addEventListener('appinstalled', () => { prompt = null; $$('.again [data-b=app]').forEach(b => b.hidden = true); });
  async function install() { const p = prompt; if (!p) return; prompt = null; $$('.again [data-b=app]').forEach(b => b.hidden = true); try { await p.prompt(); } catch { } }

  /* last lines of a plain-text copy, so whoever reads it in a ticket or chat can check for themselves */
  const sign = short => ['', 'Checked with tcping. Run it yourself: https://' + (short ? address(short) : HOST)];

  /* ---------- a result as a 1200 x 675 picture ----------
     r = { title, sub, figs: [[value, label, colour?]], points: [{lat, lon, ms, state}], short } */
  const ARCS = [['M23.9 22.1A14 14 0 0 1 23.9 41.9', '#C9B8F5'], ['M31 15A24 24 0 0 1 31 49', '#9B7BEA'], ['M38 8A34 34 0 0 1 38 56', '#6A3FC4']];
  async function card(r) {
    const W = 1200, H = 675, c = document.createElement('canvas'); c.width = W * 2; c.height = H * 2;
    const g = c.getContext('2d'); g.scale(2, 2);
    const D = '"Red Hat Display",sans-serif', T = '"Red Hat Text",sans-serif', M = '"Red Hat Mono",monospace';
    await Promise.all([`800 40px ${D}`, `500 20px ${T}`, `500 34px ${M}`].map(f => document.fonts.load(f).catch(() => { })));
    /* write s in the space there is: shrink first, then cut */
    const text = (s, x, y, max, size, weight, face, colour, align = 'left') => {
      s = String(s); g.fillStyle = colour; g.textAlign = align;
      const set = n => { g.font = `${weight} ${n}px ${face}`; };
      let n = size; set(n);
      while (g.measureText(s).width > max && n > size * .6) set(--n);
      if (g.measureText(s).width > max) { while (s && g.measureText(s + '…').width > max) s = s.slice(0, -1); s += '…'; }
      g.fillText(s, x, y); return g.measureText(s).width;
    };
    g.fillStyle = '#1E1033'; g.fillRect(0, 0, W, H);
    g.save(); g.translate(40, 30); g.lineWidth = 4.5; g.lineCap = 'round';
    for (const [d, col] of ARCS) { g.strokeStyle = col; g.stroke(new Path2D(d)); }
    for (const [x, y, rad, col] of [[13, 32, 7, '#FF6B1A'], [56, 32, 3.5, '#FFA552']]) { g.fillStyle = col; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); }
    g.restore();
    g.letterSpacing = '-1px';
    const w = text('tc', 116, 76, 200, 42, 800, D, '#F4EFFF'); text('ping', 116 + w, 76, 200, 42, 800, D, '#FF6B1A');
    g.letterSpacing = '0px';
    text(r.when, W - 40, 72, 500, 18, 500, T, '#B8AADB', 'right');
    text(r.title, 40, 158, W - 80, 40, 500, M, '#F4EFFF');
    text(r.sub, 40, 194, W - 80, 21, 500, T, '#B8AADB');
    r.figs.slice(0, 4).forEach(([v, l, col], i) => { const y = 270 + i * 82; text(v, 40, y, 300, 38, 800, D, col || '#F4EFFF'); text(l, 40, y + 26, 300, 18, 500, T, '#B8AADB'); });
    const mw = 780, mh = mw * WORLD.H / WORLD.W, mx = W - 40 - mw, my = 222, cw = mw / WORLD.W, ch = mh / WORLD.H;
    g.fillStyle = '#3B2A63';
    for (let y = 0; y < WORLD.H; y++) for (let x = 0; x < WORLD.W; x++) if (WORLD.bits[y * WORLD.W + x]) { g.beginPath(); g.arc(mx + (x + .5) * cw, my + (y + .5) * ch, 1.9, 0, 7); g.fill(); }
    for (const p of [...r.points].sort((a, b) => (b.ms ?? 1e9) - (a.ms ?? 1e9))) {
      if (p.lat == null) continue;
      const x = mx + (p.lon + 180) / 360 * mw, y = my + (WORLD.top - Math.max(WORLD.bot, Math.min(WORLD.top, p.lat))) / (WORLD.top - WORLD.bot) * mh;
      if (p.state === 'ok') { g.beginPath(); g.arc(x, y, 7.5, 0, 7); g.fillStyle = latColor(p.ms); g.fill(); g.lineWidth = 2; g.strokeStyle = '#F4EFFF'; g.stroke(); }
      else { g.lineWidth = 4; g.strokeStyle = '#FF7062'; g.beginPath(); g.moveTo(x - 6, y - 6); g.lineTo(x + 6, y + 6); g.moveTo(x + 6, y - 6); g.lineTo(x - 6, y + 6); g.stroke(); }
    }
    g.fillStyle = '#FF6B1A'; g.fillRect(0, H - 76, W, 76);
    const lw = text('Run it yourself:', 40, H - 30, 300, 22, 700, T, '#1E1033');
    text(r.short ? address(r.short) : HOST, 52 + lw, H - 29, W - 92 - lw, 28, 500, M, '#1E1033');
    return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('no image')), 'image/png'));
  }
  /* phones: the share sheet; elsewhere: onto the clipboard, ready to paste into a chat or ticket; else a download */
  async function shareCard(r) {
    const name = 'tcping-' + r.title.replace(/^https?:\/\//, '').replace(/[^0-9a-z.-]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 80) + '.png';
    const made = card(r);
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare) {
      const file = new File([await made], name, { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
    } else if (navigator.clipboard?.write && window.ClipboardItem) {
      try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': made })]); toast('Image copied, ready to paste'); return; } catch { }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(await made); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000); toast('Image saved');
  }
  return { show, sign, card, shareCard };
})();
