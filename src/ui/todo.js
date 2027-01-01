// The to-do side panel (Dec 28, 2026): src/todo.js has the rules. Hidden where the app cannot run it (the demo, the phone).
(() => {
  const btn = document.getElementById('todo-btn'); const panel = document.getElementById('todo');
  if (!btn || !window.multi || !window.multi.todoGet) return;
  const M = window.multi; let key = null; let list = { mode: 'one', items: [] }; let open = false; let timer = null; const shown = new Set(); const busy = new Set(); let note = ''; let known = new Map(); // known: the ids this window has read or saved; the hub keeps one it does not know (a guest's)
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const button = (text, label, click, cls = 'td-btn') => { const b = el('button', cls, text); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.onclick = click; return b; };
  const words = (x) => JSON.stringify([x.text, x.prompt, x.on]); const asRead = (l) => new Map(l.items.map((x) => [x.id, words(x)]));
  let saving = Promise.resolve(); // one save after the other, and an id counts as known only once it is stored: the hub drops a known one it no longer has (Jan 1, 2027)
  const flush = () => {
    if (!timer) return saving; clearTimeout(timer); timer = null; const k = key; const l = list; const ids = known;
    saving = saving.catch(() => {}).then(async () => {
      // a line changed elsewhere and not here (the phone had its prompt written) is taken over first: this save holds the whole list (Jan 1, 2027)
      const there = await M.todoGet(k).catch(() => ({ items: [] })); let took = false;
      for (const y of there.items) { const x = l.items.find((z) => z.id === y.id); if (x && ids.get(x.id) === words(x) && words(y) !== words(x)) { Object.assign(x, { text: y.text, prompt: y.prompt, on: y.on }); took = true; } }
      if (took && k === key && open) draw();
      const now = asRead(l); if (await M.todoSave(k, l, [...ids.keys()])) for (const [id, w] of now) ids.set(id, w);
    });
    return saving;
  };
  const save = () => { clearTimeout(timer); timer = setTimeout(flush, 400); };

  async function load() { const k = key; const l = await M.todoGet(k); if (k === key) { list = l; known = asRead(l); shown.clear(); note = ''; draw(); } }
  async function write({ id }) {
    const find = () => list.items.find((y) => y.id === id); let x = find(); if (!x) return; // the list may have been read again meanwhile
    if (busy.has(x.id) || !x.text.trim()) return;
    const k = key; busy.add(x.id); draw(); const r = await M.todoPrompt(k, x.text); busy.delete(x.id);
    if (k !== key) return;
    x = find(); if (!x) return draw();
    if (r.prompt) { x.prompt = r.prompt; shown.add(x.id); note = ''; save(); } else note = r.error || 'The prompt could not be written.';
    draw();
  }
  const seen = new Set(); let dragged = null; // seen: only a card that is new slides in, not every redraw
  const icon = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', d); s.append(p); return s; };
  const PATH = { spark: 'M8 2l1.5 4.5L14 8l-4.500 1.5L8 14l-1.500-4.500L2 8l4.500-1.500z', x: 'M4 4l8 8M12 4l-8 8', up: 'M8 13V3.500M4 7.500L8 3.500l4 4', play: 'M5 3.500l8 4.500-8 4.500z', grip: 'M6 4h.01M10 4h.01M6 8h.01M10 8h.01M6 12h.01M10 12h.01', check: 'M3.500 8.500l3 3 6-7' };
  const chip = (x) => (busy.has(x.id) ? ['writing', 'Writing'] : x.prompt ? ['ready', 'Ready'] : ['draft', 'Draft']);

  function move(from, to) { const i = list.items.indexOf(from); const j = list.items.indexOf(to); if (i < 0 || j < 0 || i === j) return; list.items.splice(j, 0, ...list.items.splice(i, 1)); save(); draw(); }

  function row(x, n) {
    const [state, word] = chip(x);
    const li = el('li', `td-item ${state}` + (x.on ? '' : ' off') + (seen.has(x.id) ? '' : ' new')); seen.add(x.id); li.dataset.id = x.id;
    li.ondragover = (e) => { if (dragged && dragged !== x) { e.preventDefault(); li.classList.add('over'); } };
    li.ondragleave = () => li.classList.remove('over');
    li.ondrop = (e) => { e.preventDefault(); if (dragged) move(dragged, x); };
    const head = el('div', 'td-row');
    const on = el('input', 'td-check'); on.type = 'checkbox'; on.checked = x.on; on.setAttribute('aria-label', 'Run this one'); on.onchange = () => { x.on = on.checked; save(); draw(); };
    const text = el('textarea', 'td-text'); text.value = x.text; text.rows = 1; text.setAttribute('aria-label', 'What you want'); text.oninput = () => { x.text = text.value; grow(text); save(); };
    head.append(on, text, button('', 'Delete', () => { list.items = list.items.filter((y) => y !== x); save(); draw(); }, 'td-del'));
    head.lastChild.append(icon(PATH.x));
    const acts = el('div', 'td-acts');
    const grip = el('span', 'td-grip'); grip.append(icon(PATH.grip)); grip.title = 'Drag to change the order'; grip.draggable = true;
    grip.ondragstart = (e) => { dragged = x; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setDragImage(li, 20, 20); li.classList.add('drag'); };
    grip.ondragend = () => { dragged = null; li.classList.remove('drag'); };
    const write_ = button(x.prompt ? 'Write again' : 'Write prompt', 'Claude writes the prompt from this and the chat', () => write(x), 'td-btn td-write'); write_.prepend(icon(PATH.spark)); write_.disabled = busy.has(x.id);
    acts.append(grip, el('span', 'td-num', String(n + 1)), el('span', `td-chip ${state}`, word), el('span', 'td-gap'), write_);
    if (x.prompt) acts.append(button(shown.has(x.id) ? 'Hide' : 'Prompt', 'See and edit the prompt', () => { if (!shown.delete(x.id)) shown.add(x.id); draw(); }));
    li.append(head, acts);
    if (shown.has(x.id)) { const p = el('textarea', 'td-prompt'); p.value = x.prompt; p.rows = 7; p.setAttribute('aria-label', 'The prompt'); p.oninput = () => { x.prompt = p.value; save(); }; li.append(p); }
    return li;
  }
  const grow = (t) => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };

  function draw() {
    if (!open) return;
    const at = panel.querySelector('.td-list')?.scrollTop || 0; const typed = panel.querySelector('.td-add')?.value || '';
    const a = panel.contains(document.activeElement) ? document.activeElement : null; const spot = a && { id: a.closest('.td-item')?.dataset.id, cls: a.className, from: a.selectionStart, to: a.selectionEnd };
    panel.textContent = '';
    const chosen = list.items.filter((x) => x.on); const ready = chosen.filter((x) => x.prompt).length; const without = chosen.filter((x) => !x.prompt);
    const head = el('header', 'td-head');
    const ring = el('span', 'td-ring'); ring.style.setProperty('--p', chosen.length ? ready / chosen.length : 0); ring.append(el('b', null, `${ready}/${chosen.length}`));
    const title = el('div', 'td-title'); title.append(el('h2', null, 'To-do'), el('p', null, !list.items.length ? 'Write what you want, run it all at once' : !chosen.length ? 'Nothing is chosen' : ready === chosen.length ? 'All chosen ones are ready to run' : `${without.length} still need a prompt`));
    const x = button('', 'Close', close, 'td-del'); x.append(icon(PATH.x));
    head.append(ring, title, x);

    let body;
    if (list.items.length) { body = el('ul', 'td-list'); body.append(...list.items.map(row)); }
    else {
      body = el('ol', 'td-list td-empty');
      for (const [t, d] of [['Write it down', 'One line for each thing you want'], ['Make it a prompt', 'Claude writes it from what this chat already knows'], ['Run', 'It plans, asks at the start, then works on its own']]) { const li = el('li'); li.append(el('strong', null, t), el('span', null, d)); body.append(li); }
    }

    const adder = el('div', 'td-adder');
    const add = el('textarea', 'td-add'); add.rows = 1; add.value = typed; add.placeholder = 'What do you want?'; add.setAttribute('aria-label', 'New to-do');
    const push = () => { if (!add.value.trim()) return; list.items.push({ id: crypto.randomUUID(), text: add.value.trim(), prompt: '', on: true }); add.value = ''; save(); draw(); const l = panel.querySelector('.td-list'); l.scrollTop = l.scrollHeight; panel.querySelector('.td-add').focus(); };
    add.oninput = () => grow(add); add.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); push(); } };
    const plus = button('', 'Add it (Enter)', push, 'td-plus'); plus.append(icon(PATH.up));
    adder.append(add, plus);

    const foot = el('footer', 'td-foot');
    if (without.length) { const all = button(`Write the prompts (${without.length})`, 'For every chosen one that has none', async () => { for (const y of without) await write(y); }, 'td-all'); all.prepend(icon(PATH.spark)); all.disabled = busy.size > 0; foot.append(all); }
    const seg = el('div', 'td-seg'); seg.setAttribute('role', 'radiogroup'); seg.setAttribute('aria-label', 'How to run them');
    for (const [v, t, d] of [['one', 'One by one', 'in this order'], ['agents', 'Subagents', 'at the same time']]) { const o = button('', `${t}, ${d}`, () => { list.mode = v; save(); draw(); }, 'td-opt'); o.setAttribute('role', 'radio'); o.setAttribute('aria-checked', String(list.mode === v)); o.append(el('strong', null, t), el('span', null, d)); seg.append(o); }
    const run = button(ready ? `Run ${ready} ${ready === 1 ? 'task' : 'tasks'}` : 'Run', 'Send the chosen ones that have a prompt to this chat', async () => { run.disabled = true; await flush(); const r = await M.todoRun(key); note = r.error || 'Sent to the chat.'; draw(); }, 'td-run'); run.disabled = !ready; run.prepend(icon(PATH.play));
    foot.append(seg, run);

    panel.append(head, body, adder, el('p', 'td-note', note), foot);
    body.scrollTop = at; for (const t of panel.querySelectorAll('.td-text')) grow(t);
    // a redraw while you type (Jan 1, 2027: finished ones leave by themselves) keeps the cursor where it was
    const back = spot && [...panel.querySelectorAll('textarea, button, input')].find((e) => e.className === spot.cls && e.closest('.td-item')?.dataset.id === spot.id);
    if (back) { back.focus({ preventScroll: true }); if (spot.from != null) back.setSelectionRange(spot.from, spot.to); }
  }
  function close() { flush(); open = false; panel.hidden = true; document.getElementById('shell').classList.remove('td-on'); btn.setAttribute('aria-expanded', 'false'); }
  btn.addEventListener('click', () => {
    if (open) return close();
    // the same place as the other panels: one at a time
    for (const p of [window.TMChanges, window.TMTerm, window.TMProjects]) if (p && p.isOpen()) p.close();
    if (window.closeSidePanel && document.querySelector('#sidechat:not([hidden])')) window.closeSidePanel(true);
    open = true; panel.hidden = false; document.getElementById('shell').classList.add('td-on'); btn.setAttribute('aria-expanded', 'true'); draw(); load();
  });
  for (const id of ['changes-btn', 'term-btn']) document.getElementById(id)?.addEventListener('click', () => { if (open) close(); });
  window.TMTodo = { close: () => { if (open) close(); } };
  // shortcut: a list is kept by the chat's key; a Claude chat that becomes a shared one starts an empty list, move it in the hub if that bites
  // changed elsewhere (a guest, the phone, a run that finished some): what was typed here is stored first, then the list is read again
  if (M.onTodo) M.onTodo(async ({ key: k }) => { let l; do { if (k !== key || !open) return; await flush(); l = await M.todoGet(k); } while (timer && k === key); if (k === key && JSON.stringify(l) !== JSON.stringify(list)) { list = l; known = asRead(l); draw(); } });
  M.onView((v) => { const k = v && v.key && v.key !== 'new' ? v.key : null; btn.hidden = !k; if (k === key) return; flush(); key = k; list = { mode: 'one', items: [] }; if (!k) { if (open) close(); } else if (open) load(); });
})();
