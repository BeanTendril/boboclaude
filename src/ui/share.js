// "Work together" (Dec 28, 2026; docs/guests.md): invite somebody to a folder of this PC, let them in for as long as you choose, and
// join a PC you were invited to: its chats are then on the Remote tab, top left. Desktop only (src/main.js). Rules: src/guests.js.
(function () {
  const root = document.getElementById('sharedlg'); const M = window.multi || {};
  if (!root || !M.shareStatus) return;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
  const sec = (title, ...kids) => { const s = el('section', 'rc-sec'); s.append(el('h3', 'rc-h', title), ...kids.filter(Boolean)); return s; };
  const row = (...kids) => { const r = el('div', 'rc-row'); r.append(...kids.filter(Boolean)); return r; };
  const field = (tag, label, value) => { const i = el(tag, 'rc-in'); i.setAttribute('aria-label', label); if (value !== undefined) i.value = value; return i; };
  const folders = (label, value, fn) => { const s = field('select', label); for (const f of new Set([...(value ? [value] : []), ...st.folders])) { const o = el('option', '', `${base(f)}  (${f})`); o.value = f; s.append(o); } if (value) s.value = value; s.onchange = () => fn(s.value); return s; };
  const body = root.querySelector('.rc-body'); let st = null; let msg = ''; let folder = ''; let hours = 24; let shown = ''; // shown: the guest whose permissions are open
  const TIMES = [[1, '1 hour'], [8, '8 hours'], [24, '1 day'], [168, '1 week'], [720, '30 days'], [0, 'No end']];
  const times = (label, value, fn) => { const s = field('select', label); for (const [h, t] of TIMES) { const o = el('option', '', t); o.value = h; s.append(o); } s.value = value; s.style.flex = '0 0 auto'; s.onchange = () => fn(Number(s.value)); return s; };
  const base = (p) => String(p).split(/[\\/]/).filter(Boolean).pop() || p;

  // what this guest may do: everything until you switch it off; it holds from their next click on
  const rights = (g) => {
    const on = st.rights.length - g.off.length; const b = btn('ghost-btn', on === st.rights.length ? 'Permissions: all' : `Permissions: ${on} of ${st.rights.length}`, () => { shown = shown === g.id ? '' : g.id; draw(); }); b.setAttribute('aria-expanded', String(shown === g.id)); return b;
  };
  const manager = (g) => {
    if (shown !== g.id) return null; const box = el('div', 'sh-rights'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', `What ${g.name} may do`);
    for (const [name, text] of st.rights) { const l = el('label', 'sh-right'); const c = el('input'); c.type = 'checkbox'; c.checked = !g.off.includes(name); c.dataset.right = name; c.onchange = async () => { take(await M.shareRight({ id: g.id, name, on: c.checked })); const again = body.querySelector(`[data-right="${name}"]`); if (again) again.focus(); }; l.append(c, el('span', '', text)); box.append(l); }
    return box;
  };
  const take = (r) => { if (r && r.error) msg = r.error; else if (r) { st = { ...st, ...r }; msg = ''; } draw(); };
  function draw() {
    if (root.hidden || !st) return;
    const pick = folders('Folder to share', st.folders.includes(folder) ? folder : '', (f) => { folder = f; }); folder = pick.value;
    const link = btn('ghost-btn', 'Copy an invite link', async () => { const r = await M.shareInvite({ cwd: folder, hours }); if (r.error) { take(r); return; } await navigator.clipboard.writeText(r.url); await look(); msg = 'Copied. The link works once, for a day. You still let them in here.'; draw(); }); link.disabled = !folder;
    const waiting = st.guests.filter((g) => g.pending).flatMap((g) => [row(el('span', 'rc-say', `"${g.name}" wants to join ${base(g.cwd)}`), btn('upd-btn', 'Let in', async () => take(await M.shareConfirm(g.id))), rights(g), btn('ghost-btn', 'No', async () => take(await M.shareRemove(g.id)))), manager(g)]).filter(Boolean);
    const people = st.guests.filter((g) => !g.pending).flatMap((g) => [row(el('span', 'rc-say', g.name), el('span', 'rc-fine', !g.ends ? '' : g.ends > Date.now() ? 'until ' + new Date(g.ends).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : 'time is over'), folders(`The folder ${g.name} sees`, g.cwd, async (f) => take(await M.shareFolder({ id: g.id, cwd: f }))), times(`How long ${g.name} may come in, from now`, g.hours, async (h) => take(await M.shareAccess({ id: g.id, hours: h }))), rights(g), btn('ghost-btn', 'Remove', async () => { if (window.confirm(`Remove ${g.name}? They are out at once.`)) take(await M.shareRemove(g.id)); })), manager(g)]).filter(Boolean);
    const url = field('input', 'Invite link'); url.placeholder = 'https://.../m/g/#...'; const name = field('input', 'Your name'); name.placeholder = 'Your name'; name.maxLength = 30; name.style.flex = '0 1 130px';

    body.replaceChildren(
      ...(st.ready ? [] : [sec('First, give this PC an address', el('p', 'rc-say', 'Guests come in the same way as your phone. Switch it on under Phone > Set up.'), btn('ghost-btn', 'Open Phone', () => { close(); window.openPhone(); }))]),
      ...(waiting.length ? [sec('Waiting for you', ...waiting)] : []),
      sec('Invite somebody', el('p', 'rc-fine', 'They see every chat in this folder, old ones too, and can do there what you can: write, answer, change the mode, use the terminal, delete. That lets them run anything on this PC, so invite only people you trust. What one of them may not do you switch off under Permissions.'), row(pick, times('How long they may come in', hours, (h) => { hours = h; }), link),
        st.links ? row(el('span', 'rc-fine', `${st.links} unused link${st.links === 1 ? '' : 's'}`), btn('ghost-btn', 'Cancel them', async () => take(await M.shareNoLinks()))) : null),
      sec('Who can come in', ...(people.length ? people : [el('p', 'rc-fine', 'Nobody yet.')])),
      sec('Join somebody else', row(url, name, btn('ghost-btn', 'Join', async () => { const r = await M.shareJoin({ url: url.value, name: name.value }); take(r); if (!r.error) close(); })),
        ...st.remote.list.map((j) => row(el('span', 'rc-say', j.name), el('span', 'rc-fine', j.host), btn('ghost-btn', 'Open', () => { M.shareGo(j.id); close(); }), btn('ghost-btn', 'Forget', async () => take(await M.shareForget(j.id)))))));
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
  // The tabs, top left: Local is this PC, each other one a PC you were invited to
  const tabs = document.getElementById('pc-tabs'); const SAID = { opening: 'opening', waiting: 'waiting for the host', offline: 'not reachable now', ended: 'the host has to let you in again', old: 'needs a newer Bobo Claude there' };
  function remote(r) {
    window.tmRemote = r; tabs.hidden = !r.list.length; if (r.toast && window.tmUI) window.tmUI.toast(r.toast);
    const tab = (id, text, title) => { const b = btn(id && r.on === id && r.state !== 'ok' ? 'off' : '', text, () => { if (r.on !== id) M.shareGo(id); }); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(r.on === id)); b.title = title; return b; };
    tabs.replaceChildren(tab('', 'Local', 'The chats of this PC'), ...r.list.map((j) => tab(j.id, r.list.length > 1 ? j.name : 'Remote', `${j.name} on ${j.host}${r.on === j.id && SAID[r.state] ? ': ' + SAID[r.state] : ''}`)));
  }
  if (M.onRemote) { M.onRemote(remote); M.shareStatus().then((s) => remote(s.remote)); }
  root.querySelector('.rc-close').onclick = close;
  root.addEventListener('mousedown', (e) => { if (e.target === root) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !root.hidden) { e.preventDefault(); e.stopPropagation(); close(); } }, true);
})();
