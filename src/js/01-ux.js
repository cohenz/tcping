/* ---------- shared polish: activity pulse, share button, recent inputs, nav edges ---------- */
const UX = (() => {
  /* the logo's echo arcs pulse and a thin bar runs under the top bar while any live request is out */
  let live = 0;
  const _fetch = window.fetch.bind(window);
  const mark = d => { live = Math.max(0, live + d); document.documentElement.classList.toggle('net', live > 0); };
  window.fetch = (input, init) => {
    const u = String(input && input.url || input);
    if (/goatcounter|gc\.zgo\.at/.test(u) || !/^https?:/.test(u)) return _fetch(input, init);
    mark(1);
    return _fetch(input, init).finally(() => mark(-1));
  };

  /* Share: the address bar always holds the tool and its inputs, so sharing it reopens the same result */
  async function share() {
    const url = location.href.startsWith('http') ? location.href : Router.link(Router.cur || 'home');
    if (navigator.share && matchMedia('(pointer:coarse)').matches) {
      try { await navigator.share({ title: document.title, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    copy(url, 'Link copied');
  }
  const SHARE_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /* the last few things typed into a tool's main box come back as suggestions (stored only in this browser) */
  const KEEP = 8;
  const recentKey = id => 'recent:' + id;
  function remember(id, v) {
    v = String(v || '').trim(); if (!v || v.length > 200) return;
    const list = [v, ...store.get(recentKey(id), []).filter(x => x !== v)].slice(0, KEEP);
    store.set(recentKey(id), list); fill(id);
  }
  function fill(id) {
    const dl = document.getElementById('rc-' + id); if (!dl) return;
    dl.innerHTML = store.get(recentKey(id), []).map(v => `<option value="${esc(v)}"></option>`).join('');
  }
  function mainInput(sec) { return sec.querySelector('form.cmd input[type=text]'); }

  function decorate(id) {
    const sec = document.getElementById('t-' + id); if (!sec || id === 'home') return;
    const head = sec.querySelector('.head');
    if (head && !head.querySelector('.share')) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn small share';
      b.innerHTML = SHARE_ICON + '<span>Share</span>';
      b.title = 'Copy a link that opens this tool with what you typed';
      b.addEventListener('click', share);
      head.appendChild(b);
    }
    const inp = mainInput(sec);
    if (inp && id !== 'tcping' && !inp.getAttribute('list')) {
      const dl = document.createElement('datalist'); dl.id = 'rc-' + id;
      inp.after(dl); inp.setAttribute('list', dl.id); fill(id);
      inp.closest('form').addEventListener('submit', () => remember(id, inp.value));
    }
  }

  /* wide tables scroll sideways: let keyboards reach them too */
  new MutationObserver(() => {
    for (const s of document.querySelectorAll('.scroll:not([tabindex])')) { s.tabIndex = 0; s.setAttribute('role', 'region'); s.setAttribute('aria-label', 'Scrollable table'); }
    for (const s of document.querySelectorAll('main pre:not([tabindex])')) s.tabIndex = 0;
  }).observe(document.documentElement, { childList: true, subtree: true });

  /* fade the edge of the tool tabs where more tabs are hidden */
  function navEdges() {
    const n = document.getElementById('nav'); if (!n) return;
    const upd = () => { n.classList.toggle('fl', n.scrollLeft > 4); n.classList.toggle('fr', n.scrollLeft + n.clientWidth < n.scrollWidth - 4); };
    n.addEventListener('scroll', upd, { passive: true }); window.addEventListener('resize', upd); upd();
    return upd;
  }
  /* light by default; the moon button switches to dark and the choice stays in this browser (set early by shell.html) */
  {
    const b = document.getElementById('theme-b'), root = document.documentElement;
    const meta = document.querySelector('meta[name=theme-color]');
    const apply = dark => {
      if (dark) root.dataset.theme = 'dark'; else delete root.dataset.theme;
      if (b) { b.setAttribute('aria-pressed', String(dark)); }
      if (meta) meta.content = dark ? '#120a21' : '#fbf9ff';
    };
    apply(root.dataset.theme === 'dark');
    if (b) b.addEventListener('click', () => {
      const dark = root.dataset.theme !== 'dark'; apply(dark);
      try { if (dark) localStorage.setItem('tcp-theme', 'dark'); else localStorage.removeItem('tcp-theme'); } catch { }
    });
  }
  return { decorate, navEdges, share, remember };
})();
