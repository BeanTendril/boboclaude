// "Work together" (Dec 28, 2026; docs/guests.md): invite somebody to a folder of this PC, let them in, and say which key account pays;
// and open a PC you were invited to. Desktop only (src/main.js). Rules: src/guests.js.
(function () {
  const root = document.getElementById('sharedlg'); const M = window.multi || {};
  if (!root || !M.shareStatus) return;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
  const sec = (title, ...kids) => { const s = el('section', 'rc-sec'); s.append(el('h3', 'rc-h', title), ...kids.filter(Boolean)); return s; };
  const row = (...kids) => { const r = el('div', 'rc-row'); r.append(...kids.filter(Boolean)); return r; };
  const field = (tag, label, value) => { const i = el(tag, 'rc-in'); i.setAttribute('aria-label', label); if (value !== undefined) i.value = value; return i; };
  const body = root.querySelector('.rc-body'); let st = null; let msg = ''; let folder = '';
  const base = (p) => String(p).split(/[\\/]/).filter(Boolean).pop() || p;

  const take = (r) => { if (r && r.error) msg = r.error; else if (r) { st = { ...st, ...r }; msg = ''; } draw(); };
  function draw() {
    if (root.hidden || !st) return;
    const pick = field('select', 'Folder to share'); for (const f of st.folders) { const o = el('option', '', `${base(f)}  (${f})`); o.value = f; pick.append(o); } if (st.folders.includes(folder)) pick.value = folder; folder = pick.value; pick.onchange = () => { folder = pick.value; };
    const link = btn('ghost-btn', 'Copy an invite link', async () => { const r = await M.shareInvite(folder); if (r.error) { take(r); return; } await navigator.clipboard.writeText(r.url); await look(); msg = 'Copied. The link works once, for a day. You still let them in here.'; draw(); }); link.disabled = !folder;
    const waiting = st.guests.filter((g) => g.pending).map((g) => row(el('span', 'rc-say', `"${g.name}" wants to join ${base(g.cwd)}`), btn('upd-btn', 'Let in', async () => take(await M.shareConfirm(g.id))), btn('ghost-btn', 'No', async () => take(await M.shareRemove(g.id)))));
    const people = st.guests.filter((g) => !g.pending).map((g) => row(el('span', 'rc-say', g.name), el('span', 'rc-fine', base(g.cwd) + (g.lastSeen ? ', last here ' + new Date(g.lastSeen).toLocaleString() : '')), btn('ghost-btn', 'Remove', async () => { if (window.confirm(`Remove ${g.name}? They are out at once.`)) take(await M.shareRemove(g.id)); })));
    const acct = field('select', 'Account for guests'); for (const a of [{ id: '', name: 'Nobody: guests can only read and use the to-do' }, ...st.accounts]) { const o = el('option', '', a.name); o.value = a.id; acct.append(o); } acct.value = st.account;
    const limit = field('input', 'Dollars a month', st.limit); limit.type = 'number'; limit.min = 0; limit.max = 1000;
    const url = field('input', 'Invite link'); url.placeholder = 'https://.../m/g/#...';

    body.replaceChildren(
      ...(st.ready ? [] : [sec('First, give this PC an address', el('p', 'rc-say', 'Guests come in the same way as your phone. Switch it on under Phone > Set up.'), btn('ghost-btn', 'Open Phone', () => { close(); window.openPhone(); }))]),
      ...(waiting.length ? [sec('Waiting for you', ...waiting)] : []),
      sec('Invite somebody', el('p', 'rc-fine', 'They see every chat in this folder, old ones too, and can write in them. Claude works on this PC; what needs a permission is asked from you, never from them.'), row(pick, link),
        st.links ? row(el('span', 'rc-fine', `${st.links} unused link${st.links === 1 ? '' : 's'}`), btn('ghost-btn', 'Cancel them', async () => take(await M.shareNoLinks()))) : null),
      sec('Who can come in', ...(people.length ? people : [el('p', 'rc-fine', 'Nobody yet.')])),
      sec('Who pays for guests', el('p', 'rc-fine', 'Guests run on an Anthropic API key, never on your plan: its terms do not let others use it. Add a key under Accounts. The limit is an estimate; set one at Anthropic too.'), row(acct), row(limit, el('span', 'rc-fine', `$ a month, ${st.spent.toFixed(2)} used`), btn('ghost-btn', 'Save', async () => { const r = await M.shareSetup({ account: acct.value, limit: limit.value }); take(r); if (!r.error) { msg = 'Saved.'; draw(); } }))),
      sec('Join somebody else', row(url, btn('ghost-btn', 'Open', async () => { take(await M.shareOpen(url.value)); })), ...st.joined.map((u) => row(el('span', 'rc-say', new URL(u).host), btn('ghost-btn', 'Open', () => M.shareOpen(u)), btn('ghost-btn', 'Forget', async () => take(await M.shareForget(u)))))));
    const m = root.querySelector('.rc-msg'); m.textContent = msg; m.hidden = !msg;
  }
  const look = async () => { st = await M.shareStatus(); draw(); };
  function close() { root.hidden = true; }
  window.openShare = () => { msg = ''; root.hidden = false; look(); };
  const asked = new Set();
  M.onShare(async () => {
    const s = await M.shareStatus(); for (const g of s.guests) if (g.pending && !asked.has(g.id)) { asked.add(g.id); if (root.hidden) window.openShare(); }
    const typing = root.contains(document.activeElement) && /^(INPUT|SELECT)$/.test(document.activeElement.tagName); st = s; if (!typing) draw(); // no redraw under the person's typing
  });
  root.querySelector('.rc-close').onclick = close;
  root.addEventListener('mousedown', (e) => { if (e.target === root) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !root.hidden) { e.preventDefault(); e.stopPropagation(); close(); } }, true);
})();
