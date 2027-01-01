// What a second client of this hub may do and see (Dec 26, 2026): the phone's gateway (server/mobile/, docs/mobile-protocol.md). The window's own
// open chat (the hub's `view`), its new-chat box and its lists stay untouched: nothing here goes through the window's calls `open`, `more` or `act`.
// Only the chats the window lists count (Claude Code's and the app's own), and every function takes the chat's key and looks it up again.
const fs = require('fs');
const { createAttached } = require('./mobile/attached');

const LISTED = new Set(['claude', 'mixed']);
// the app's own settings the phone may read and change (server/mobile/settings.js); none of these opens anything on the PC (Dec 29, 2026)
const APP = new Set(['organise', 'auto-switch', 'checkpoint-mode', 'unattended', 'unattended-set', 'notes', 'notes-set', 'learn-settings', 'learn-auto', 'schedules', 'schedule-pause']);
const ENDED = { completed: 'ok', failed: 'error', killed: 'stopped', stopped: 'stopped' };

function createMobileHub(d) {
  const watchers = new Set();
  const tell = (ch, x) => { for (const f of watchers) { try { f(ch, x); } catch (e) { d.log('phone gateway: ' + (e && e.stack || e)); } } }; // a listener's trouble never reaches a run
  const meta = (key) => d.prefs().meta[key] || {};
  const away = (s) => !!(s.archived || s.archivedFile || meta(s.key).archived); const known = (s) => LISTED.has(s.engine) && !d.isSideKey(s.key); const ours = (s) => known(s) && !d.facts(s.key).worker; const listed = (s) => ours(s) && !away(s);
  const find = (key) => (typeof key === 'string' && d.sessions().find((s) => s.key === key && known(s) && !away(s))) || null; // a worker's chat too: it is in no list, but a guest's window has it under its lead (Dec 30, 2026)

  // ---------- what a message holds: words, and the files this app attached to it ----------
  const attached = createAttached({ root: d.root, log: d.log }); const FULL = { full: true }; // only the phone reads results and call ids; the window's reading stays as it is
  const marked = (items) => items.map((x) => (x && x.role === 'user' ? { ...x, attached: attached.of(x.text, Date.parse(x.ts || '')) } : x));

  // ---------- background tasks: what runs, and how the last ones ended (kept in memory only) ----------
  const stopped = new Set(); // ids the phone stopped: Claude Code may say how a task ended only after it left the list
  const tasks = new Map(); // chat key -> Map(task id -> { id, type, title, state, startedAt, endedAt })
  function onBackground(key, list, { statusOf = () => '', over = false } = {}) {
    const mine = tasks.get(key) || new Map(); tasks.set(key, mine); const now = Date.now();
    for (const t of list) if (!mine.has(t.id) || mine.get(t.id).state !== 'running') mine.set(t.id, { id: String(t.id), type: String(t.type || ''), title: String(t.description || ''), state: 'running', startedAt: now });
    for (const t of mine.values()) if (t.state === 'running' && !list.some((x) => x.id === t.id)) { t.state = stopped.delete(t.id) ? 'stopped' : ENDED[statusOf(t.id)] || (over ? 'stopped' : 'ok'); t.endedAt = now; }
    for (const [id, t] of mine) if (mine.size > 20 && t.state !== 'running') mine.delete(id);
    tell('background', { key });
  }

  // the helper agents that work now, by name, for the phone's lists (Dec 29, 2026)
  const helpers = (key) => [...(tasks.get(key) || new Map()).values()].filter((t) => t.state === 'running' && t.type === 'local_agent').map((t) => t.title.replace(/\s+/g, ' ').trim().slice(0, 120) || 'Helper agent');
  function state(s) {
    const r = d.runs.get(s.key); if (r) return r.live && r.live.ask ? 'waiting' : 'working';
    if (Date.now() - (s.mtime || 0) < 60000 && d.busyElsewhere(s)) return 'working'; // the Claude app or a terminal is at it
    return d.queueOf(s.key).length ? 'queued' : d.helpersOf(s.key) ? 'background' : 'idle';
  }
  function chat(s, only = d.lock()) { // only: the one Claude account that may run, read once for a whole list
    const p = d.chatPrefs(s.key, s.engine); const set = d.getAcct(p.accountId); const help = helpers(s.key); const acct = (only && set && set.engine === 'claude' && d.getAcct(only)) || set; // one Claude account only: the next reply runs there, whatever the chat is set to
    return { key: s.key, title: d.titleFor(s.key), cwd: s.cwd || '', engine: s.engine, accountId: acct ? acct.id : p.accountId, model: p.model, effort: d.effortFor(p, acct), mode: p.mode, updatedAt: Math.round(s.updated || 0), unread: !!(d.prefs().unread || {})[s.key], pinned: !!meta(s.key).pin, state: state(s), ...(help.length ? { helpers: help } : {}), ...(away(s) ? { archived: true } : {}) };
  }

  // ---------- reading a chat for somebody else than the window: the caller keeps `v` and asks what is new ----------
  // Read up to the last whole line: one that is being written right now is read when it is complete.
  function lastLineEnd(file) {
    const fd = fs.openSync(file, 'r');
    try { const buf = Buffer.alloc(64 * 1024); let end = fs.fstatSync(fd).size; while (end > 0) { const from = Math.max(0, end - buf.length); const n = fs.readSync(fd, buf, 0, end - from, from); const i = buf.subarray(0, n).lastIndexOf(10); if (i >= 0) return from + i + 1; end = from; } return 0; } finally { fs.closeSync(fd); }
  }
  const reader = {
    // how: what to read of a step. The phone needs results and call ids; a guest's app draws the window's own items (PLAIN, Dec 28, 2026).
    async open(key, how = FULL) {
      if (!find(key)) return null; const s = await d.withFiles(find(key));
      if (s.engine === 'mixed') { const r = d.readMixed(s, how); return { key, how, items: marked(r.items), start: 0, files: r.files.map((f) => ({ ...f, leaf: d.leafOf(f.engine, f.file) })) }; }
      const end = lastLineEnd(s.file); const r = d.history.readBefore(s.engine, s.file, end, how); return { key, how, items: marked(r.items), start: r.start, files: [{ engine: s.engine, file: s.file, end, leaf: d.leafOf(s.engine, s.file) }] };
    },
    older(v) { if (!v.start) return []; const r = d.history.readBefore(v.files[0].engine, v.files[0].file, v.start, v.how); v.start = r.start; return marked(r.items); },
    // -> the new items, or null when the chat went another way (taken back): it must be opened again
    newer(v) {
      const s = find(v.key); if (!s) return []; const m = s.engine === 'mixed' ? d.mixedOf(v.key) : null; const out = [];
      if (m) { for (const part of s.parts || []) if (!v.files.some((f) => f.file === part.file)) v.files.push({ engine: part.engine, file: part.file, end: 0, leaf: null }); } else if (s.file !== v.files[0].file) return null;
      for (const f of v.files) {
        let size = 0; try { size = fs.statSync(f.file).size; } catch { continue; } if (size < f.end) return null; if (size === f.end) continue;
        const b = d.branchOf(f.engine, f.file); if (b && f.leaf && b.wentAnotherWay(f.leaf)) return null; if (b) f.leaf = b.leaf;
        try { const r = d.history.readAfter(f.engine, f.file, f.end, v.how); f.end = r.end; out.push(...(m ? d.mixedItems(m, f.engine, r.items) : r.items)); } catch { /* busy: the next look reads it */ }
      }
      return marked(m ? d.byTime(out) : out);
    },
    async all(key) { const s = find(key) && await d.withFiles(find(key)); if (!s) return []; return marked(s.engine === 'mixed' ? d.readMixed(s, FULL).items : await d.history.readAll(s.engine, s.file, FULL)); },
  };

  const full = new Map(); // chat key -> { sig, c }: the last reading of its memory
  const client = {
    rows: () => d.rows().filter((r) => find(r.key)).map((r) => ({ ...r, title: d.titleFor(r.key) })), // the window's list as it was last drawn
    get guests() { return d.guests(); }, guestTodo: (key, change) => d.guestTodo(key, change), runTodo: (key, go) => d.runTodo(key, true, go), // Dec 28, 2026: server/mobile/guests.js
    // for a guest's window (Dec 28, 2026): the hub's own calls about one chat (which ones: server/mobile/guests.js), what a window hears when it opens one, a fork and a deletion without this PC's window
    hub: (name, key, ...args) => (find(key) ? d.handlers[name](null, key, ...args) : null), opened: (key) => { if (find(key)) d.opened(key); }, saveFile: (name, bytes) => d.handlers['save-attachment'](null, name, bytes),
    fork: (key) => d.forkChat(key, { quiet: true }), remove: (key) => d.dropChat(find(key)), withReview: (send) => d.review().wrapSend(send),
    projects: () => d.projects(), project: (name, ...args) => d.handlers['project-' + name](null, ...args),
    app: (name, ...args) => (APP.has(name) ? d.handlers[name](null, ...args) : null), settings: () => d.settings(),
    begin: () => attached.begin(), // before the first phone can write
    foreign: (text) => d.history.readAs(text).some(attached.has), // the very words of a message the app attached files to
    lock: () => d.lock(), // the one Claude account that may run now, or ''
    watch(f) { watchers.add(f); return () => watchers.delete(f); },
    chats: () => { const only = d.lock(); return d.sessions().filter(listed).map((s) => chat(s, only)); },
    chat: (key) => { const s = find(key); return s && chat(s); },
    archived: () => { const only = d.lock(); return d.sessions().filter((s) => ours(s) && away(s)).map((s) => chat(s, only)); },
    // rename, pin, archive: the window's own change (organise), without its Undo and without a box on the PC. false: it did not work
    async organise(key, { title, pinned, archived }) {
      const s = d.sessions().find((x) => x.key === key && ours(x)); if (!s || (s.engine === 'claude' && !fs.existsSync(s.file))) return false; // a new name is written into the chat's file, and would make a deleted one again
      if (title !== undefined && !await d.organise({ kind: 'rename', key, title, quiet: true })) return false;
      if (pinned !== undefined && pinned !== !!meta(key).pin) await d.organise({ kind: 'pin', key, on: pinned });
      return archived === undefined || archived === away(s) || d.organise({ kind: 'archive', key, on: archived, quiet: true });
    },
    accounts: () => d.accounts(),
    accountOff: (id, off) => d.organise({ kind: 'account-off', id, on: !off }),
    // the branch of the chat's folder, and ponytail's numbers for the one who answers next (Dec 27, 2026): asked for the open chat only
    async around(key) { const s = find(key); if (!s) return { branch: '', pony: null }; const pony = await d.handlers['pony-band'](null, key, chat(s).accountId); return { branch: await d.handlers['folder-branch'](null, s.cwd || ''), pony: pony ? { level: pony.level, cost: pony.cost, minutes: pony.minutes } : null }; },
    // how full the chat's memory is ({ tokens, window } or null), read again only when its file grew; the window's own reading stays as it is
    memory(key) {
      const s = find(key); if (!s) return null; const sig = [d.chatPrefs(key, s.engine).model, ...(s.engine === 'mixed' ? s.parts || [] : [s]).map((x) => { try { const t = fs.statSync(x.file); return t.size + ':' + t.mtimeMs; } catch { return ''; } })].join('|');
      const was = full.get(key); if (was && was.sig === sig) return was.c; let c = null; try { c = d.contextOf(key); } catch { /* busy: at the next look */ } full.set(key, { sig, c }); return c;
    },
    commands: () => d.commands(),
    // does a slash command reach the one who answers next as one? Not when he is first told what another agent did meanwhile
    engineOf: (key) => { const s = find(key); const acct = s && d.getAcct(chat(s).accountId); return acct ? acct.engine : ''; }, asTyped: (key, engine) => d.asTyped(key, engine),
    run: (key) => { const r = d.runs.get(key); return r && r.acct && !r.done ? { live: r.live, accountId: r.acct.id } : null; },
    // what waits: messages for the next reply, and the ones sent into this reply that Claude has not read yet
    waiting: (key) => { const r = d.runs.get(key); return [...((r && !r.done && r.live.said) || []).filter((x) => !x.taken).map((x) => ({ id: x.id, prompt: x.text, at: x.at, by: 'you' })), ...d.queueOf(key).map((x) => ({ id: x.id, prompt: x.prompt, at: x.at, by: x.by }))].map(({ prompt, ...x }) => ({ ...x, text: attached.of(prompt, x.at).text })); },
    background: (key) => [...(tasks.get(key) || new Map()).values()].map((t) => ({ ...t })),
    // what one helper agent of this chat did (raw items), or null; and stopping that one: false when it does not run (any more)
    async helper(key, id) { const s = find(key) && await d.withFiles(find(key)); if (!s || typeof id !== 'string') return null; for (const x of s.engine === 'mixed' ? s.parts || [] : [s]) { const l = x.engine === 'claude' && x.file ? d.history.agentItems(x.file, id) : null; if (l) return l; } return null; },
    async stopHelper(key, id) { const t = find(key) && (tasks.get(key) || new Map()).get(id); if (!t || t.state !== 'running') return false; stopped.add(id); const ok = await d.stopTask(key, id); if (!ok) stopped.delete(id); return ok; },
    reader,
    // -> { status: 'sent' | 'sent-in' | 'queued' | 'refused', reason? }. One runner and one queue for every client: the window's own send ends in the same function.
    send(key, text, files) { if (!find(key)) return { status: 'refused', reason: 'That chat is not in the list any more.' }; const r = d.sendTo(key, d.promptOf(text, files), 'remote'); if (r.status !== 'refused') d.saveNow(); return r; }, // saved at once: "queued" must be true also when the PC dies in the next moment
    promptOf: (text, files) => d.promptOf(text, files),
    // a new chat of the app's own kind (Claude and GPT can both answer it), as the window makes them, without the window's new-chat box
    newChat: ({ cwd, accountId, model, effort, mode }, prompt) => d.newChat(prompt, { cwd, accountId, model: model || '', effort: effort || '', mode }),
    stop: (key) => { if (find(key)) d.handlers.stop(null, key); },
    async takeBack(key, id) { if (!find(key)) return false; return d.handlers.unqueue(null, key, id) !== null || await d.handlers['take-back'](null, key, id) !== null; },
    answer(key, id, reply) { const r = find(key) && d.runs.get(key); return !!(r && r.live && r.live.ask && r.live.ask.id === id && d.handlers.answer(null, key, id, reply)); },
    set(key, patch) { if (!find(key)) return false; const p = d.prefs(); const last = { ...p.lastAccount }; const ok = d.handlers['set-prefs']({ remote: true }, key, patch); p.lastAccount = last; return ok; }, // the default for the window's new chats stays
    read: (key) => { if (find(key)) d.markRead(key); },
    refreshUsage: () => { d.handlers['refresh-usage'](); },
    search: (q) => d.search(q, 50),
    // what changed in the chat's folder, as the window's Changes panel reads it; nothing here can change a file
    changes: (key, view) => (find(key) ? d.review().changesOf(key, view) : null),
    changedFile: (key, view, rel, from) => (find(key) ? d.review().changedFile(key, view, rel, from) : null),
  };
  return { client, tell, onBackground, attached: attached.add };
}
module.exports = { createMobileHub };
