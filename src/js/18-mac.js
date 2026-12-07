/* ---------- MAC address lookup: vendor from the IEEE registry, offline in the browser ---------- */
{
let db = null, dbP = null;
function load() {
  return dbP ||= fetch('/data/oui.txt').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).then(t => {
    db = new Map(); for (const line of t.split('\n')) { const i = line.indexOf('\t'); if (i > 0) db.set(line.slice(0, i), line.slice(i + 1)); } return db;
  }).catch(e => { dbP = null; throw e; });
}
const SAMPLE = '3c:22:fb:12:34:56\n00-1A-11-AA-BB-CC\nf0d5.bf00.1122\nda:a1:19:00:00:01';
tool({
  id: 'mac', title: 'MAC address lookup',
  html: `
<div class="head"><div><h1 id="h-mac">MAC address lookup</h1>
<p>Find the manufacturer of a device from its MAC address. Paste one or a whole list in any format.</p></div></div>
<div class="split"><div><label for="mc-q">MAC addresses or prefixes, one per line (or paste a whole ARP or DHCP table)</label><textarea id="mc-q" spellcheck="false" style="min-height:150px"></textarea>
<div class="row" style="margin-top:8px"><button class="btn go" id="mc-go" type="button">Look up</button><button class="btn small" id="mc-ex" type="button">Example</button></div></div>
<div id="mc-one"></div></div>
<div id="mc-out" aria-live="polite"></div>
<p class="note" style="margin-top:18px">Vendor data: the public IEEE MA-L, MA-M and MA-S registries (via <a href="https://github.com/silverwind/oui-data" rel="noopener">oui-data</a>). The list is downloaded once and searched in your browser; the addresses you paste are never sent anywhere.</p>`,
  init(root) {
    let t; $('#mc-q', root).addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 250); });
    $('#mc-go', root).addEventListener('click', run);
    $('#mc-ex', root).addEventListener('click', () => { $('#mc-q').value = SAMPLE; run(); });
    root.addEventListener('click', e => { const b = e.target.closest('button[data-cp]'); if (b) copy(b.dataset.cp, 'Copied'); });
  },
  open(q) { if (q.q) $('#mc-q').value = q.q.replace(/[,;\s]+/g, '\n'); if (!$('#mc-q').value) $('#mc-q').value = SAMPLE; run(); }
});
/* every MAC-looking token in the text: 6 groups, Cisco dots, bare 12 hex, or a 6+ digit prefix on its own line */
function extract(text) {
  const out = [], seen = new Set();
  const add = (raw, hex) => { hex = hex.toUpperCase(); if (hex.length < 6 || seen.has(hex)) return; seen.add(hex); out.push({ raw, hex }); };
  for (const line of text.split('\n')) {
    let found = false;
    for (const m of line.matchAll(/\b([0-9a-f]{1,2}([:-])[0-9a-f]{1,2}(\2[0-9a-f]{1,2}){4})\b|\b([0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4})\b|\b([0-9a-f]{12})\b/gi)) {
      const t = m[0]; const hex = m[1] ? t.split(/[:-]/).map(x => x.padStart(2, '0')).join('') : t.replace(/\./g, ''); add(t, hex); found = true;
    }
    if (!found) { const s = line.trim(); if (/^[0-9a-f]{2}([:.-]?[0-9a-f]{2}){2,4}[:.-]?[0-9a-f]?$/i.test(s)) add(s, s.replace(/[^0-9a-f]/gi, '')); }
  }
  return out;
}
const vendor = hex => db.get(hex.slice(0, 9)) ?? db.get(hex.slice(0, 7)) ?? db.get(hex.slice(0, 6));
const fmt = (hex, sep, n = 2) => hex.match(new RegExp(`.{1,${n}}`, 'g')).join(sep);
let seq = 0;
async function run() {
  const my = ++seq, list = extract($('#mc-q').value);
  if (list.length && list.length <= 20 && $('#mc-q').value !== SAMPLE) Router.set('mac', { q: list.map(x => x.raw).join(',') });
  if (!list.length) { $('#mc-out').innerHTML = $('#mc-q').value.trim() ? `<div class="err" role="alert">No MAC addresses found. Try 00:1A:2B:3C:4D:5E, 001a.2b3c.4d5e or just the first six digits.</div>` : ''; $('#mc-one').innerHTML = ''; return; }
  if (!db) { $('#mc-out').innerHTML = `<p class="muted" style="margin-top:16px">Loading the IEEE vendor list (about 600 KB, once)…</p>`; try { await load(); } catch (e) { if (my === seq) $('#mc-out').innerHTML = `<div class="err" role="alert">Could not load the vendor list: ${esc(e.message)}. Check your connection and try again.</div>`; return; } }
  if (my !== seq) return;
  const rows = list.map(({ raw, hex }) => {
    const b0 = parseInt(hex.slice(0, 2), 16), local = !!(b0 & 2), multi = !!(b0 & 1);
    const v = vendor(hex); const [org, country] = v ? v.split('\t') : [];
    return { raw, hex, org, country, local, multi };
  });
  $('#mc-out').innerHTML = `<div class="scroll" style="margin-top:18px"><table class="stack"><thead><tr><th>MAC</th><th>Vendor</th><th>Country</th><th>Notes</th></tr></thead><tbody>${rows.map(r => `<tr><td class="mono small">${esc(r.hex.length === 12 ? fmt(r.hex, ':').toLowerCase() : r.raw)}</td><td>${r.org ? esc(r.org) : `<span class="muted">${r.local ? 'none: random or locally set address' : 'not in the IEEE registry'}</span>`}</td><td>${esc(r.country || '')}</td><td class="small">${[r.local ? '<span class="pill warn">locally administered</span>' : '', r.multi ? '<span class="pill">multicast</span>' : ''].join(' ')}</td></tr>`).join('')}</tbody></table></div>`;
  const one = rows.length === 1 && rows[0].hex.length === 12 ? rows[0] : null;
  if (!one) { $('#mc-one').innerHTML = rows.length > 1 ? `<div class="figs" style="margin-top:0"><div><b>${rows.length}</b><span>addresses</span></div><div><b>${new Set(rows.filter(r => r.org).map(r => r.org)).size}</b><span>vendors</span></div><div><b>${rows.filter(r => r.local).length}</b><span>random / local</span></div></div>` : ''; return; }
  const h = one.hex.toLowerCase();
  const eui = (parseInt(h.slice(0, 2), 16) ^ 2).toString(16).padStart(2, '0') + h.slice(2, 6) + 'fffe' + h.slice(6);
  const ll = IP.fmt6(IP.parse6('fe80::' + fmt(eui, ':', 4)));
  const forms = [['Colon', fmt(h, ':')], ['Hyphen', fmt(h, '-').toUpperCase()], ['Cisco', fmt(h, '.', 4)], ['Bare', h], ['IPv6 link-local (EUI-64)', ll]];
  $('#mc-one').innerHTML = `<div class="panel"><h3>${one.org ? esc(one.org) : 'Unknown vendor'}</h3><table><tbody>${forms.map(([k, v]) => `<tr><th scope="row">${k}</th><td class="mono small">${esc(v)}</td><td><button class="btn small" data-cp="${esc(v)}">Copy</button></td></tr>`).join('')}</tbody></table></div>`;
}
}
