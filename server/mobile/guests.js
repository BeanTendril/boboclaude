// The guests' door (Dec 28, 2026; docs/guests.md): one page and one POST under /m/g/, beside the phone's gateway but with no way into it. Only what
// CALLS lists can be asked, and only about chats in the folder the guest was invited to.
// It only relays: a message goes the way the phone's does, on the chat's own account and in its own mode. What a guest may do there is the host's choice
// (RIGHTS in src/guests.js): everything until a switch is off, and each call is checked against it.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const I = require('../../src/mobile/items');
const { CallError, bad, gone } = require('./errors');
const { applyDelta } = require('../../src/ui/term-core');

const TEXT_MAX = 6000; const ITEMS = 80; const PER_SECOND = 20; const VIEW_MS = 60e3; const FILE_MAX = 10 * 1024 * 1024; const PARTS_PER_SECOND = 60;
// the hub's own calls about one chat that a guest's window may make, and the right each needs
const HUB = new Map([['write', ['unqueue', 'queue-send-now', 'read-now', 'take-back']], ['terminal', ['term-open', 'term-new', 'term-buffer', 'term-run', 'term-input', 'term-eof', 'term-stop', 'term-close', 'term-clear']],
  ['changes', ['changes', 'changes-file', 'changes-refresh', 'changes-commit', 'changes-push', 'changes-pr-create', 'changes-pr', 'changes-draft', 'review-add', 'review-remove', 'review-clear', 'pr-watch', 'pr-watch-dismiss', 'checkpoints', 'checkpoint-info', 'checkpoint-now', 'rewind', 'rewind-redo']]].flatMap(([r, l]) => l.map((n) => [n, r])));
const EVENTS = { term: 'terminal', 'term-status': 'terminal', 'changes-count': 'changes', checkpoints: 'changes', review: 'changes', 'pr-watch': 'changes' };
const PICTURES = { '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg', '.gif': 'gif', '.webp': 'webp', '.bmp': 'bmp', '.svg': 'svg+xml' };
const sha = (s) => crypto.createHash('sha256').update(s).digest('base64');

function createGuestDoor({ client, publicHost, log }) {
  const html = fs.readFileSync(path.join(__dirname, 'guest.html'), 'utf8').replace(/\r\n/g, '\n');
  const inside = (tag) => sha(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(html)[1]);
  // this address may also serve other things (Home Assistant): nothing but this page's own script may ever run in it
  const HEAD = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
  const CSP = `default-src 'none'; script-src 'sha256-${inside('script')}'; style-src 'sha256-${inside('style')}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
  const views = new Map(); // chat key -> { v, raw, at }: read once for everybody, then only what is new
  async function itemsOf(key) {
    for (const [k, w] of views) if (Date.now() - w.at > VIEW_MS) views.delete(k);
    let w = views.get(key); const more = w && client.reader.newer(w.v);
    if (!more) { const v = await client.reader.open(key); if (!v) throw gone(); w = { v, raw: v.items }; views.set(key, w); } else if (more.length) w.raw = [...w.raw, ...more];
    w.at = Date.now(); const out = []; let steps = 0;
    const flush = () => { if (steps) out.push({ who: '', text: `${steps} step${steps === 1 ? '' : 's'}` }); steps = 0; };
    // words only: what a step read or ran stays on the PC
    for (const x of I.fromHistory(w.raw, { key })) {
      if (x.type === 'step') { steps += 1; continue; } if (!['user', 'assistant', 'error', 'plan', 'question'].includes(x.type)) continue; flush();
      out.push({ who: x.type === 'user' ? x.from || 'Host' : 'Claude', text: x.type === 'question' ? (x.questions || []).map((q) => q.question).join('\n') : String(x.text || '') });
    }
    flush(); return out.slice(-ITEMS);
  }
  const only = (o, names) => Object.fromEntries(names.filter((n) => o[n] !== undefined).map((n) => [n, o[n]]));
  // The guest's own app (Dec 28, 2026; src/remote.js) draws the chat as the window does, so it gets the window's items, steps too: first all, then what is new.
  // Items are counted from the first one read (0): older ones go below it. A chat that was taken back gets a new `gen`, and is sent whole.
  const plain = new Map(); const PLAIN = {}; // chat key -> { v, items, low, gen, at }
  // The host's accounts as a guest sees them (Dec 28, 2026): limits and models, but a login's address never leaves the PC.
  const RANK = { ask: 0, plan: 0, edit: 1, full: 2 };
  const shown = () => { const n = {}; return client.accounts().filter((x) => ['claude', 'codex'].includes(x.engine) && x.signedIn && !x.off).map((x) => { n[x.engine] = (n[x.engine] || 0) + 1; const kind = x.engine === 'claude' ? 'Claude' : 'Codex'; return { of: x.label, id: x.id, engine: x.engine, label: x.name && !x.name.includes('@') ? x.name : `${kind} ${n[x.engine]}`, usage: x.usage ? only(x.usage, ['at', 'windows', 'failedAt']) : null, models: only(x.models || {}, ['default', 'defaultLabel', 'options', 'efforts']) }; }); };
  const picks = (p) => { p = p && typeof p === 'object' ? p : {}; if (p.accountId !== undefined && !shown().some((x) => x.id === p.accountId)) throw bad('That account cannot be used.'); if (p.mode !== undefined && !Object.hasOwn(RANK, p.mode)) throw bad('No such mode.'); return Object.fromEntries(['accountId', 'model', 'effort', 'mode'].filter((k) => typeof p[k] === 'string').map((k) => [k, p[k].slice(0, 100)])); };
  const newest = (g) => client.chats().filter((c) => client.guests.within(c.cwd, g.cwd)).sort((x, y) => y.updatedAt - x.updatedAt)[0];
  // what a new chat of a guest runs with: as the newest one in the folder; in an empty folder it asks first
  const fresh = (g) => { const near = newest(g); return near ? only(near, ['accountId', 'model', 'effort', 'mode']) : { accountId: (shown()[0] || {}).id || '', model: '', effort: '', mode: 'ask' }; };
  const unnamed = (x) => { if (!x.who || !x.who.account) return x; const a = client.accounts().find((y) => y.label === x.who.account) && shown().find((y) => y.of === x.who.account); return { ...x, who: { ...x.who, account: a ? a.label : '' } }; };
  const forWindow = (items) => items.map(unnamed).map(({ attached, ...x }) => (attached && attached.paths.length ? { ...x, text: `${attached.text}\n\n[${attached.paths.length} file${attached.paths.length === 1 ? '' : 's'}]`.trim() } : x));
  async function plainOf(key) {
    for (const [k, w] of plain) if (Date.now() - w.at > VIEW_MS) plain.delete(k);
    let w = plain.get(key); const more = w && client.reader.newer(w.v);
    if (!more) { const v = await client.reader.open(key, PLAIN); if (!v) throw gone(); w = { v, items: forWindow(v.items), low: 0, gen: crypto.randomBytes(6).toString('hex') }; plain.set(key, w); } else w.items.push(...forWindow(more));
    w.at = Date.now(); return w;
  }
  // What the hub says about an open chat besides its words (Dec 28, 2026): the app asks once a second, so of each kind only the newest is kept, and of a
  // terminal its lines with the place each change began. n counts the changes; the app says up to where it knows them.
  let evN = 0; const said = new Map(); // chat key -> Map(kind, or kind and terminal -> { n, ch, d, copy, froms })
  client.watch((ch, d) => {
    if (!Object.hasOwn(EVENTS, ch) || !d || !plain.has(d.key)) return; if (!said.has(d.key)) said.set(d.key, new Map());
    const of = said.get(d.key); const id = ch === 'term' ? `term ${d.id}` : ch; evN += 1; if (ch !== 'term') { of.set(id, { n: evN, ch, d }); return; }
    const { lines, from, dropped, total, ...rest } = d; const was = of.get(id) || { copy: { base: from, lines: [] }, froms: [] }; applyDelta(was.copy, { lines, from, dropped, total });
    of.set(id, { n: evN, ch, d: rest, copy: was.copy, froms: [...was.froms, { n: evN, from }].slice(-500) });
  });
  function news(g, key, since) {
    for (const k of said.keys()) if (!plain.has(k)) said.delete(k); const list = [];
    for (const e of (said.get(key) || new Map()).values()) {
      if (e.n <= since || g.off.includes(EVENTS[e.ch])) continue; if (e.ch !== 'term') { list.push({ ch: e.ch, d: e.d }); continue; }
      const c = e.copy; const missed = e.froms.filter((f) => f.n > since); const from = e.froms[0].n > since + 1 && e.froms.length === 500 ? c.base : Math.max(c.base, Math.min(...missed.map((f) => f.from)));
      list.push({ ch: 'term', d: { ...e.d, from, lines: c.lines.slice(from - c.base), dropped: c.dropped, total: c.total } });
    }
    return { n: evN, list };
  }
  const ROW = ['key', 'engine', 'title', 'updated', 'running', 'active', 'waiting', 'asking', 'askKind', 'limited', 'agents', 'helpers', 'project', 'worker', 'parent'];
  const LIVE = ['user', 'userAt', 'text', 'thinking', 'phase', 'prep', 'setup', 'engine', 'startedAt', 'step', 'running', 'sub', 'steps', 'subSteps', 'said'];
  const mine = (g, key) => { const c = typeof key === 'string' && key.length <= 200 ? client.chat(key) : null; if (!c || !client.guests.within(c.cwd, g.cwd)) throw gone('That chat is not shared with you.'); return c; };
  const words = (t, max = TEXT_MAX) => { if (typeof t !== 'string' || !t.trim()) throw bad('There is nothing to send.'); if (t.length > max) throw new CallError('too-big', 'That is too long.'); return t.trim(); };
  // the projects led by a chat of the shared folder (one that has no lead yet: in the folder), without where things are on this PC
  const near = (g, dir) => path.join(path.basename(g.cwd), path.relative(g.cwd, dir));
  const projectsOf = (g) => {
    const names = shown(); const open = (key) => { const c = key && client.chat(key); return !!c && client.guests.within(c.cwd, g.cwd); };
    return client.projects().filter((p) => client.guests.within(p.folder, g.cwd) && (!p.leadKey || open(p.leadKey))).map((p) => ({ ...p, folder: near(g, p.folder), tasks: p.tasks.map((t) => {
      const r = t.asking && t.key && !g.off.includes('answer') ? client.run(t.key) : null;
      return { ...t, who: (names.find((a) => a.id === t.accountId) || { label: '' }).label, key: open(t.key) ? t.key : '', copy: t.copy ? { branch: t.copy.branch } : null, ...(r && r.live.ask ? { ask: r.live.ask } : {}) };
    }) }));
  };
  const need = (g, right) => { if (g.off.includes(right)) throw new CallError('not-allowed', 'The host has switched that off for you.'); };
  // files come in parts, for a proxy may take only small requests: guest id -> Map(the app's name for it -> { name, parts, size, path, at })
  const files = new Map(); const filesOf = (g) => { if (!files.has(g.id)) files.set(g.id, new Map()); const l = files.get(g.id); for (const [k, f] of l) if (Date.now() - f.at > 10 * 60e3) l.delete(k); return l; };
  // the head is the one the app knows from other chats: the window, the phone and this page show the name from it
  const relay = (g, key, t, sent) => {
    const l = filesOf(g); const ids = Array.isArray(sent) ? sent.filter((x) => l.has(x) && l.get(x).path) : []; if (ids.length) need(g, 'files'); let r = null;
    client.withReview((_e, k, text, paths) => { r = client.send(k, `[Tasmeer Multi: message from the chat "${g.name} (guest)" (guest)]\n\n${text}`, paths); return r.status; })(null, key, t, ids.map((x) => l.get(x).path)); for (const x of ids) l.delete(x);
    return r.status === 'refused' ? { error: r.reason || 'That did not work on the PC.' } : { status: r.status };
  };
  const textOf = (a) => (Array.isArray(a.files) && a.files.length && !String(a.text || '').trim() ? 'Look at the attached files.' : words(a.text));
  // what was picked, if the host lets this guest pick it: a stricter mode always, a looser one with its own right
  const allowed = (g, p, mode) => { if (['accountId', 'model', 'effort'].some((k) => k in p)) need(g, 'pick'); if (RANK[p.mode] > RANK[mode]) need(g, 'mode'); return p; };
  const CALLS = {
    async state(g, a) {
      const all = client.chats().filter((c) => client.guests.within(c.cwd, g.cwd)).sort((x, y) => y.updatedAt - x.updatedAt); const chats = all.slice(0, 100).map((c) => ({ key: c.key, title: c.title, state: c.state })); let open = null;
      if (all.some((c) => c.key === a.key)) {
        const r = client.run(a.key); const items = await itemsOf(a.key); const last = items.filter((i) => i.who === 'Claude').pop(); const text = r ? String(r.live.text || '') : '';
        open = { key: a.key, items, live: r ? { text: last && last.text.trim() === text.trim() ? '' : text, asks: !!r.live.ask } : null, queue: client.waiting(a.key).map((q) => ({ text: I.fromHistory([{ role: 'user', text: q.text }])[0].text })), todo: client.guestTodo(a.key).items.map(({ id, text: t, on, by }) => ({ id, text: t, on, by: by || 'Host' })) };
      }
      const out = { name: g.name, project: path.basename(g.cwd), chats, open }; const rev = sha(JSON.stringify(out)); return a.rev === rev ? { rev } : { ...out, rev };
    },
    // a: { key, gen, hi, rev, ev }: the open chat, what the app has of it, and the rest it has already
    async app(g, a) {
      const rows = client.rows().filter((r) => client.guests.within(r.cwd, g.cwd)).map((r) => ({ ...only(r, ROW), cwd: path.join(path.basename(g.cwd), path.relative(g.cwd, r.cwd)) }));
      const out = { name: g.name, project: path.basename(g.cwd), rows, draft: fresh(g), off: g.off }; let open = null; let ev; const all = shown(); const accounts = all.map(({ of: _of, ...x }) => x);
      if (rows.some((r) => r.key === a.key)) {
        const w = await plainOf(a.key); const r = client.run(a.key); const c = client.chat(a.key); const known = a.gen === w.gen && Number.isInteger(a.hi); const hi = w.items.length + w.low;
        open = { key: a.key, gen: w.gen, hi, items: known ? w.items.slice(Math.max(0, a.hi - w.low)) : w.items, ...(known ? {} : { low: w.low, more: w.v.start > 0 }) };
        const live = r && { ...only(r.live, LIVE), account: (all.find((x) => x.id === r.accountId) || { label: 'Host' }).label }; if (live && r.live.ask) { if (g.off.includes('answer')) { live.phase = 'setup'; live.setup = 'Waiting for the host to answer...'; } else live.ask = r.live.ask; }
        if (!known) client.opened(a.key); ev = news(g, a.key, known && Number.isInteger(a.ev) ? a.ev : 0); if (!known) ev.list = ev.list.filter((e) => e.ch !== 'term'); // a terminal is read whole when its panel opens
        Object.assign(out, { prefs: only(c, ['accountId', 'model', 'effort', 'mode']), live, queue: client.waiting(a.key).filter((q) => !(r && (r.live.said || []).some((x) => x.id === q.id))), todoRev: sha(JSON.stringify(client.guestTodo(a.key))) });
      }
      const rev = sha(JSON.stringify([out, a.key || ''])); const accRev = sha(JSON.stringify(accounts)); const projects = projectsOf(g); const projRev = sha(JSON.stringify(projects)); return { projRev, ...(a.projRev === projRev ? {} : { projects }), rev, open, ev, accRev, ...(a.accRev === accRev ? {} : { accounts }), ...(a.rev === rev ? {} : out) };
    },
    // the messages before the ones the app has; low: where its first one stands
    async older(g, a) {
      mine(g, a.key); const w = plain.get(a.key); if (!w || a.gen !== w.gen || !Number.isInteger(a.low)) return { again: true };
      if (a.low <= w.low && w.v.start > 0) { const l = forWindow(client.reader.older(w.v)); w.items.unshift(...l); w.low -= l.length; }
      return { items: w.items.slice(0, Math.max(0, a.low - w.low)), low: w.low, more: w.v.start > 0 };
    },
    // a picture the chat itself showed (Dec 30, 2026): only a path that stands in it as a shown file, so nothing else on this PC can be asked for
    async picture(g, a) {
      mine(g, a.key); const w = await plainOf(a.key); const type = typeof a.path === 'string' && PICTURES[path.extname(a.path).toLowerCase()];
      if (!type || !w.items.some((i) => i.role === 'files' && i.files.includes(a.path))) throw gone('That picture is not in this chat.');
      let b; try { if ((await fs.promises.stat(a.path)).size > FILE_MAX) throw new CallError('too-big', 'That picture is too big.'); b = await fs.promises.readFile(a.path); } catch (e) { if (e instanceof CallError) throw e; throw gone('That picture is not on the PC any more.'); }
      return { picture: `data:image/${type};base64,${b.toString('base64')}` };
    },
    start(g, a) {
      need(g, 'write'); const text = textOf(a); const base = fresh(g); const p = { ...base, ...allowed(g, picks(a.pick), base.mode) };
      const lead = a.project ? projectsOf(g).find((x) => x.id === a.project && !x.leadKey) : null; const key = p.accountId && client.newChat({ ...p, cwd: g.cwd }, text); if (key && lead) client.project('lead', lead.id, key);
      return key ? { ...relay(g, key, text, a.files), key } : { error: 'The chat could not be made on the PC.' };
    },
    set(g, a) {
      const c = mine(g, a.key); const p = allowed(g, picks(a.patch), c.mode);
      return client.set(a.key, p) ? {} : { error: 'That cannot be changed in this chat.' };
    },
    stop(g, a) { mine(g, a.key); need(g, 'write'); client.stop(a.key); return {}; },
    'todo-list': (g, a) => { mine(g, a.key); return client.guestTodo(a.key); },
    send: (g, a) => { mine(g, a.key); need(g, 'write'); return relay(g, a.key, textOf(a), a.files); },
    answer(g, a) {
      mine(g, a.key); need(g, 'answer'); const r = a.reply && typeof a.reply === 'object' ? a.reply : {}; const s = (x) => (typeof x === 'string' ? x : '');
      return { ok: client.answer(a.key, s(a.id), { decision: r.decision === 'allow' ? 'allow' : 'deny', answers: r.answers && typeof r.answers === 'object' ? r.answers : {}, answer: s(r.answer), message: s(r.message) }) };
    },
    async call(g, a) {
      const right = HUB.get(a.name); if (!right) throw bad('There is no such call.'); mine(g, a.key); need(g, right);
      const args = Array.isArray(a.args) ? a.args.slice(0, 4) : []; if (a.name === 'rewind') args[2] = true; const r = await client.hub(a.name, a.key, ...args); return { r: r === undefined ? null : r };
    },
    upload(g, a) {
      need(g, 'files'); const l = filesOf(g); if (typeof a.id !== 'string' || a.id.length > 60 || typeof a.part !== 'string') throw bad('That is no file.');
      if (!l.has(a.id)) { if (l.size >= 20) throw bad('At most 20 files at a time.'); l.set(a.id, { name: String(a.name || 'file').slice(-80), parts: [], size: 0, path: '' }); }
      const f = l.get(a.id); f.at = Date.now(); const b = Buffer.from(a.part, 'base64'); f.size += b.length; if (f.path || f.size > FILE_MAX) { l.delete(a.id); throw new CallError('too-big', 'A file can be 10 MB at most.'); }
      f.parts.push(b); if (a.last === true) { f.path = client.saveFile(f.name, Buffer.concat(f.parts)); f.parts = []; } return {};
    },
    async organise(g, a) {
      mine(g, a.key); need(g, 'organise'); const p = {}; if (typeof a.title === 'string' && a.title.trim()) p.title = a.title.trim().slice(0, 200); if (typeof a.archived === 'boolean') p.archived = a.archived;
      return await client.organise(a.key, p) === false ? { error: 'That did not work on the PC.' } : {};
    },
    // a project of the shared folder: its tasks, its settings, a new one
    async project(g, a) {
      need(g, 'write'); const x = Array.isArray(a.args) ? a.args : []; const o = x[0] && typeof x[0] === 'object' ? x[0] : {}; const done = async (...l) => { const r = await client.project(...l); return { r: r === undefined ? null : r }; };
      if (a.op === 'create') {
        const folder = path.resolve(path.dirname(g.cwd), String(o.folder || '') || g.cwd); if (!client.guests.within(folder, g.cwd)) throw bad('Only the shared folder can be the folder of a project here.'); if (o.leadKey) mine(g, o.leadKey);
        return done('create', { name: o.name, goal: o.goal, where: o.where, folder, leadKey: o.leadKey || '' });
      }
      const p = projectsOf(g).find((y) => y.id === a.id); if (!p) throw gone('That project is not shared with you.');
      if (a.op === 'task') return done('task', p.id, String(x[0]), String(x[1]), x[2]); if (a.op === 'remember' || a.op === 'forget') return done(a.op, p.id, x[0]); if (a.op === 'remove') return done('remove', p.id); if (a.op !== 'update') throw bad('No such change.');
      const w = o.worker && typeof o.worker === 'object' ? o.worker : null; if (w) { const was = p.worker || {}; if (['accountId', 'model', 'effort'].some((k) => (w[k] || '') !== (was[k] || ''))) { need(g, 'pick'); if (w.accountId) picks({ accountId: w.accountId }); } if ((w.mode || '') !== (was.mode || '') && w.mode !== 'ask') need(g, 'mode'); }
      return done('update', p.id, only(o, ['name', 'goal', 'where', 'worker', 'archived'])); // never cloudOk: that yes is the host's
    },
    async fork(g, a) { mine(g, a.key); need(g, 'organise'); const r = await client.fork(a.key); return r.error ? { error: r.error } : { key: r.key }; },
    async delete(g, a) { mine(g, a.key); need(g, 'delete'); const error = await client.remove(a.key); plain.delete(a.key); views.delete(a.key); return error ? { error } : {}; },
    async todo(g, a) {
      mine(g, a.key); need(g, 'write'); if (a.op === 'run') { const r = client.runTodo(a.key, (text) => relay(g, a.key, text)); if (!r) throw bad('Tick at least one first.'); return r; }
      if (a.op === 'prompt') { const r = await client.hub('todo-prompt', a.key, words(a.text, 2000)); return r.prompt ? { prompt: r.prompt } : { error: r.error }; } // it has no tools, it only writes
      const op = { op: a.op, id: String(a.id || ''), by: g.name }; if (!['add', 'on', 'remove', 'save'].includes(a.op)) throw bad('No such change.');
      if (a.op === 'add') op.text = words(a.text, 2000); if (a.op === 'on') op.on = a.on === true; if (a.op === 'save') { if (!Array.isArray(a.seen)) throw bad('No such change.'); op.list = a.list; op.seen = a.seen; } return client.guestTodo(a.key, op) ? {} : { error: 'That did not work.' };
    },
  };
  const seen = new Map(); // guest id or address -> times of its last calls
  const tooMany = (k, max = PER_SECOND) => { const t = Date.now(); const l = (seen.get(k) || []).filter((x) => t - x < 1000); const over = l.length >= max; if (!over) l.push(t); seen.delete(k); seen.set(k, l); while (seen.size > 5000) seen.delete(seen.keys().next().value); return over; }; // a refused one does not count, or an app that waits and asks again would never get in
  const say = (res, status, o, head = {}) => { const b = JSON.stringify(o); res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...HEAD, ...head }); res.end(b); };

  const cookie = (v) => ({ 'Set-Cookie': `tmg=${v}; Path=/m/g/; Max-Age=${400 * 86400}; HttpOnly; Secure; SameSite=Strict` }); // renewed at each call: how long somebody may come in is the host's choice, not the browser's
  return async function handle(req, res, { from, readBody }) {
    const p = String(req.url).split('?')[0]; const origin = req.headers.origin; const ours = `https://${publicHost}`;
    if (p === '/m/g/' && req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': CSP, ...HEAD }); res.end(html); return; }
    if (p !== '/m/g/api' || req.method !== 'POST') { say(res, 404, { error: 'Not found.' }); return; }
    if (!publicHost || origin !== ours || !/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) { say(res, 403, { error: 'Refused.' }); return; } // no other site can call it with a guest's cookie
    let b; try { b = JSON.parse(await readBody(req, 16 * 1024)); } catch { say(res, 400, { error: 'That is too long.' }); return; }
    const a = b && b.a && typeof b.a === 'object' && !Array.isArray(b.a) ? b.a : {}; const m = b && b.m;
    if (m === 'join') {
      if (tooMany('a:' + from)) { say(res, 429, { error: 'Slow down.' }); return; }
      const r = client.guests.join(a.token, a.name); if (r.error) { say(res, 403, r); return; }
      say(res, 200, {}, cookie(`${r.id}.${r.key}`)); return;
    }
    const c = /(?:^|;\s*)tmg=([0-9a-f]{16})\.([\w-]{43})(?:;|$)/.exec(String(req.headers.cookie || '')); const g = c && client.guests.who(c[1], c[2]);
    if (!g) { say(res, 401, { error: 'You need an invite link.' }); return; } if (m === 'upload' ? tooMany('u:' + g.id, PARTS_PER_SECOND) : tooMany(g.id)) { say(res, 429, { error: 'Slow down.' }); return; }
    if (g.pending) { const looks = m === 'state' || m === 'app'; say(res, looks ? 200 : 403, looks ? { waiting: true, name: g.name } : { error: 'The host has not let you in yet.' }); return; }
    if (typeof m !== 'string' || !Object.prototype.hasOwnProperty.call(CALLS, m)) { say(res, 404, { error: 'There is no such call.' }); return; }
    client.guests.seen(g.id);
    try { say(res, 200, await CALLS[m](g, a), cookie(`${c[1]}.${c[2]}`)); } catch (e) {
      if (!(e instanceof CallError)) log(`guests: ${m}: ` + (e && e.stack || e)); say(res, e.code === 'not-found' ? 404 : e instanceof CallError ? 400 : 500, { error: e instanceof CallError ? e.message : 'That did not work on the PC.' });
    }
  };
}
module.exports = { createGuestDoor };
