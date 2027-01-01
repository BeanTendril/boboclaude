// The mobile gateway (Dec 26, 2026; docs/mobile-protocol.md): the phone app as a second client of the desktop's own hub, in the same process. It
// listens on 127.0.0.1 only; HTTPS comes from a reverse proxy in front. Only what is written here can be asked: nothing is passed on by name.
const http = require('http');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { createAuth, addrKey, writePrivate, readJson } = require('../auth');
const { createFcm } = require('./fcm');
const { CallError, bad, gone } = require('./errors');
const fileIds = require('../../src/mobile/files'); const items = require('../../src/mobile/items');
const { createFiles } = require('./files');
const { createMarks } = require('./marks');
const { createSends, tidy } = require('./sends'); const { MAX_ITEMS } = require('../../src/todo');
const { createChats } = require('./chats');
const { createChanges } = require('./changes');
const { createGuestDoor } = require('./guests'); const { createSettings } = require('./settings'); const { createProjects } = require('./projects');

const API = 1; const TEXT_MAX = 200000; const SOCKET_MAX = 1024 * 1024; const UNPROVED_BYTES = 4 * 1024;
const PROOF_MS = 15e3; const PING_MS = 25e3; const GONE_MS = 1000; const FOLLOW_MS = 800; const LIVE_MS = 200; const SLOW_BYTES = 8 * 1024 * 1024;
const PER_ADDRESS = 10; const UNPROVED = 50;
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

async function createGateway({ hub, dataDir, port = 7879, publicHost = '', log = () => {}, hostName = os.hostname() }) {
  const client = hub.client; client.begin(); const auth = createAuth({ dataDir }); const epoch = crypto.randomBytes(6).toString('hex');
  const secretFile = path.join(dataDir, 'mobile-ids.json'); let { secret } = readJson(secretFile, {}); if (!/^[\w-]{43}$/.test(secret || '')) { secret = crypto.randomBytes(32).toString('base64url'); writePrivate(secretFile, { secret }); } // file and folder ids stay the same after a restart
  const has = (id) => { try { return auth.has(id); } catch { return false; } };
  const files = createFiles({ dataDir, alive: has }); const marks = createMarks({ dataDir, log });
  // after a crash: is the message that was being sent in its chat, or waiting there?
  const sends = createSends({ dataDir, async find(rec) {
    const { shaOf } = require('./sends'); if (chats.queue(rec.key).some((q) => shaOf(q.text) === rec.sha)) return 'queued';
    const v = await client.reader.open(rec.key).catch(() => null);
    return v && items.fromHistory(v.items, { key: rec.key, fileId: () => null, live: null }).some((x) => x.type === 'user' && x.at >= rec.at - 5000 && shaOf(x.text) === rec.sha) ? 'sent' : null;
  } });
  const chats = createChats({ client, secret, files: fileIds.create({ secret, dataDir }), marks, sends });

  const changes = createChanges({ client, dataDir, secret });

  // ---------- connections ----------
  const conns = new Set(); // proved: { ws, device, key (the open chat), turn }
  const waiting = new Set(); // not proved yet: { ws, from }
  const text = (o) => JSON.stringify(o);
  function put(c, msg) { if (c.ws.readyState !== 1) return; if (c.ws.bufferedAmount > SLOW_BYTES) { end(c, 4413, 'too slow'); return; } try { c.ws.send(msg); } catch (e) { log('phone gateway: ' + e.message); } }
  function end(c, code, why) { conns.delete(c); waiting.delete(c); chats.leave(c); try { c.ws.close(code, why); } catch { /* closed */ } setTimeout(() => { try { c.ws.terminate(); } catch { /* closed */ } }, 2000).unref(); }
  function drop(device) { files.drop(device); for (const c of [...conns]) if (c.device === device) end(c, 4403, 'removed'); }
  const still = (c) => { if (has(c.device)) return true; drop(c.device); return false; };
  const tell = (list, ch, d) => { let t = null; for (const c of [...list]) if (conns.has(c) && still(c)) put(c, t = t || text({ t: 'ev', ch, d })); };
  auth.onRemoved(drop);
  const fcm = createFcm({ dataDir, has, log }); auth.onRemoved(fcm.forget);

  // ---------- events: whole pictures and upserts, worked out from the hub as it is now ----------
  let shown = new Map(); let accountsWere = ''; let listTimer = null;
  function listChanged() { if (!listTimer) listTimer = setTimeout(() => { listTimer = null; guard(sendList); }, 100); }
  function sendList() {
    if (!conns.size) { shown = new Map(); return; } // the next phone starts with sync
    const now = new Map(chats.list().map((c) => [c.key, text(c)])); const upsert = [...now].filter(([k, j]) => shown.get(k) !== j).map(([, j]) => JSON.parse(j)); const removed = [...shown.keys()].filter((k) => !now.has(k)); shown = now;
    if (upsert.length || removed.length) tell(conns, 'chats', { upsert, removed });
  }
  function sendProjects() { const to = [...conns].filter((c) => c.projects); if (to.length) tell(to, 'projects', { projects: projects.list() }); } // to the phones that asked for them (Dec 29, 2026)
  function look(key) { // new items of an open chat, to everybody who has it open
    const r = chats.look(key); if (r.reset) { for (const c of r.who) if (c.key === key) c.key = null; tell(r.who, 'reset', { key }); } else if (r.upsert.length) tell(r.who, 'items', { key, upsert: r.upsert }); return r.upsert ? r.upsert.length : 0;
  }
  const lives = new Map(); // key -> { timer, at, sent }
  function liveSoon(key) { const w = chats.views.get(key); if (!w) return; const l = lives.get(key) || { at: 0, sent: '' }; lives.set(key, l); if (!l.timer) l.timer = setTimeout(() => { l.timer = null; l.at = Date.now(); guard(() => sendLive(key, l)); }, Math.max(0, l.at + LIVE_MS - Date.now())); }
  // what waits, to each phone that has another picture of it (c.queue): a message sent into a reply is told by `live` alone in the hub (Dec 27, 2026)
  function sendQueue(key) { const w = chats.views.get(key); if (!w) return; const queue = chats.queue(key); const j = text(queue); const to = [...w.who].filter((c) => c.queue !== j); for (const c of to) c.queue = j; if (to.length) tell(to, 'queue', { key, queue }); }
  function sendLive(key, l) { look(key); const w = chats.views.get(key); if (!w) { lives.delete(key); return; } sendQueue(key); const d = { key, live: chats.live(key), background: client.background(key), memory: chats.memory(key), todo: w.todo.out() }; const j = text(d); if (j !== l.sent) { l.sent = j; tell(w.who, 'live', d); } } // the items first: words that just became a message are never gone in between
  const guard = (f) => { try { return f(); } catch (e) { log('phone gateway: ' + (e && e.stack || e)); return undefined; } };
  const unwatch = client.watch((ch, d) => guard(() => {
    if (ch === 'live') { const l = d.live; if (l && l.error && !d.key.startsWith('new')) { marks.put(d.key, { id: 'er:' + l.startedAt, at: Date.now(), type: 'error', text: String(l.error).slice(0, 2000) }); } liveSoon(d.key); return; }
    if (ch === 'background') { liveSoon(d.key); listChanged(); sendProjects(); return; } // a project names its lead's helpers
    if (ch === 'switch') { const m = d.moved; marks.put(d.key, { id: 'sw:' + m.at, at: m.at, type: 'switch', from: m.from, to: m.to, why: m.why, resumed: d.resumed }); liveSoon(d.key); listChanged(); return; }
    if (ch === 'queue') { sendQueue(d.key); listChanged(); return; }
    if (ch === 'accounts') { if (!conns.size) return; const a = chats.accounts(); const j = text(a); if (j !== accountsWere) { accountsWere = j; tell(conns, 'accounts', { accounts: a }); } return; }
    if (ch === 'projects') { sendProjects(); return; }
    if (ch === 'todo') { const w = chats.views.get(d.key); if (w) tell(w.who, 'my-todo', { key: d.key }); return; }
    if (ch === 'sessions' || ch === 'org' || ch === 'chat-prefs') listChanged();
  }));

  // ---------- the calls ----------
  const known = (key) => { const c = typeof key === 'string' && key.length <= 200 ? client.chat(key) : null; if (!c) throw gone('That chat is not in the list any more.'); return c; };
  const todoItem = (key, id) => { const x = client.guestTodo(key).items.find((y) => y.id === id); if (!x) throw gone('That one is not in the list any more.'); return x; };
  const words = (t) => { if (t !== undefined && typeof t !== 'string') throw bad('The text is not a text.'); if ((t || '').length > TEXT_MAX) throw new CallError('too-big', 'That message is too long.'); return tidy(t); };
  function pick(accountId, engine, { model, effort }) { // an account that may answer, and only models and levels it has
    const a = chats.accounts().find((x) => x.id === accountId); if (!a || !a.signedIn || a.off || (engine === 'claude' && a.engine !== 'claude')) throw bad('That account cannot answer this chat.');
    const only = a.engine === 'claude' && client.lock(); if (only && only !== a.id) throw new CallError('not-allowed', `Only the account ${(chats.accounts().find((x) => x.id === only) || { label: 'chosen on the PC' }).label} runs Claude on this PC now.`);
    if (model !== undefined && !a.models.some((m) => m.id === model)) throw bad('That account does not have this model.'); if (effort !== undefined && effort !== '' && !a.efforts.includes(effort)) throw bad('That is not an effort level of this account.'); return a;
  }
  const MODES = ['ask', 'plan', 'edit', 'full']; const modeOf = (m) => { if (!MODES.includes(m)) throw bad('mode is ask, plan, edit or full.'); return m; }; // all the window has (Dec 29, 2026, the owner's wish)
  const settings = createSettings({ client }); const projects = createProjects({ client, known, pick });
  // both kinds of sending: once per clientId. `ready` looks at the chat or folder as it is now, so only when this clientId is new: a repeated one gets
  // its old answer also when the chat has gone meanwhile. It and the attachments are checked before anything starts.
  function sendOnce(c, a, ready, start) {
    if (typeof a.clientId !== 'string' || !/^[0-9A-Za-z-]{16,64}$/.test(a.clientId)) throw bad('clientId is missing.'); const t = words(a.text); const n = Array.isArray(a.attachments) ? new Set(a.attachments).size : 0; if (!t && !n) throw bad('There is nothing to send.');
    return sends.once(a.clientId, t || `Look at the attached file${n > 1 ? 's' : ''}.`, async (keyIs) => { if (client.foreign(t)) throw bad('This is a message with a file from the PC. Write it in your own words.'); const to = ready(); const paths = files.pathsOf(c.device, a.attachments); const r = start(t, paths, keyIs, to); if (r.status !== 'refused') files.used(a.attachments); listChanged(); return r; });
  }
  async function open(c, key) {
    known(key); c.turn += 1; const { turn } = c; const page = await chats.open(key, c, look); if (!conns.has(c) || c.turn !== turn) { if (c.key !== key) { const w = chats.views.get(key); if (w && w.who.delete(c) && !w.who.size) chats.views.delete(key); } throw new CallError('busy', 'Another chat was opened meanwhile.'); }
    const l = lives.get(key); if (l) l.sent = ''; // this phone has the page's picture, not the last one sent
    chats.leave(c, key); c.key = key; c.queue = text(page.queue); client.read(key); page.chat.unread = false; return page;
  }
  let usageAt = 0;
  const CALLS = {
    async sync(c, a) { const page = a.open !== undefined && a.open !== null ? await open(c, a.open).catch((e) => { if (e.code === 'not-found') return undefined; throw e; }) : (CALLS['chat-close'](c), undefined); if (!shown.size) shown = new Map(chats.list().map((x) => [x.key, text(x)])); else if (listTimer === null) sendList(); const l = chats.list(); return { chats: l.filter((x, i) => i < 100 || x.pinned || x.state !== 'idle'), accounts: chats.accounts(), folders: [...chats.folders()].slice(0, 100).map(([id, cwd]) => ({ id, name: path.basename(cwd) || cwd })), ...(page ? { open: page } : {}) }; },
    async chats(_c, a) {
      const limit = Math.max(1, Math.min(100, Number(a.limit) || 50)); const l = chats.list(a.archived === true ? client.archived() : undefined); const q = typeof a.query === 'string' ? a.query.trim().slice(0, 200) : '';
      if (q) { const low = q.toLowerCase(); const hit = new Set(l.filter((x) => (x.title + ' ' + x.folder).toLowerCase().includes(low)).map((x) => x.key)); const r = await client.search(q).catch(() => null); for (const x of (r && r.results) || []) hit.add(x.key); return { chats: l.filter((x) => hit.has(x.key)).slice(0, limit), more: false }; }
      const from = Number.isFinite(a.before) ? l.filter((x) => x.updatedAt < a.before) : l; return { chats: from.slice(0, limit), more: from.length > limit };
    },
    'chat-open': (c, a) => open(c, a.key),
    'chat-more': (c, a) => { known(a.key); return chats.more(a.key, c, a.before); },
    'chat-close': (c) => { c.turn += 1; chats.leave(c); c.key = null; return {}; },
    'chat-new': (c, a) => {
      const mode = a.mode === undefined ? 'edit' : modeOf(a.mode);
      const ready = () => { const cwd = chats.folders().get(a.folderId); if (!cwd) throw gone('That folder has no chats any more.'); return { cwd, acct: pick(a.accountId, 'mixed', a) }; };
      return sendOnce(c, a, ready, (t, paths, keyIs, { cwd, acct }) => { const key = client.newChat({ cwd, accountId: acct.id, model: a.model, effort: a.effort, mode }, client.promptOf(t, paths)); if (!key) return { status: 'refused', key: '', reason: 'The chat could not be made.' }; keyIs(key); return { ...client.send(key, t, paths), key }; });
    },
    send: (c, a) => sendOnce(c, a, () => known(a.key), (t, paths, keyIs) => { keyIs(a.key); return { ...client.send(a.key, t, paths), key: a.key }; }),
    stop: (_c, a) => { client.stop(known(a.key).key); return {}; },
    // the person's own to-do list (Jan 1, 2027; src/todo.js), one change at a time: the whole list from a phone could be an old one. `todo` on a page is another thing, the AI's own list
    'my-todo': (_c, a) => client.guestTodo(known(a.key).key),
    'my-todo-set': (_c, a) => {
      const { key } = known(a.key); const { items } = client.guestTodo(key); const c = { op: a.op, id: a.id };
      const short = (k, max) => { const t = words(a[k]); if (t.length > max) throw new CallError('too-big', 'That is too long for the to-do list.'); return t; };
      if (a.op === 'add') { if (items.length >= MAX_ITEMS) throw bad('The to-do list is full.'); c.text = short('text', 2000); if (!c.text) throw bad('There is nothing to add.'); }
      else if (a.op === 'mode') { if (a.mode !== 'one' && a.mode !== 'agents') throw bad('mode is one or agents.'); c.mode = a.mode; }
      else if (a.op === 'edit') { if (a.text === undefined && a.prompt === undefined) throw bad('There is nothing to change.'); if (a.text !== undefined) { c.text = short('text', 2000); if (!c.text) throw bad('There is nothing in it.'); } if (a.prompt !== undefined) c.prompt = short('prompt', 8000); }
      else if (a.op === 'on') c.on = a.on === true; else if (a.op !== 'remove') throw bad('op is add, edit, on, remove or mode.');
      if (a.op !== 'add' && a.op !== 'mode') todoItem(key, a.id); return client.guestTodo(key, c);
    },
    'my-todo-prompt': async (_c, a) => { // written on the PC and kept there, also when the phone is gone by then; what was changed meanwhile stays
      const { key } = known(a.key); const x = todoItem(key, a.id); const r = await client.hub('todo-prompt', key, x.text); if (!r || !r.prompt) throw new CallError('failed', (r && r.error) || 'The prompt could not be written.');
      const now = client.guestTodo(key).items.find((y) => y.id === x.id); return now && now.text === x.text && now.prompt === x.prompt ? client.guestTodo(key, { op: 'edit', id: x.id, prompt: r.prompt }) : client.guestTodo(key);
    },
    'my-todo-run': (_c, a) => { const r = client.hub('todo-run', known(a.key).key); if (!r || r.error) throw new CallError('failed', (r && r.error) || 'That did not work on the PC.'); return {}; },
    unqueue: async (_c, a) => ({ removed: await client.takeBack(known(a.key).key, String(a.id)) }),
    answer: (_c, a) => {
      known(a.key); if (a.decision !== 'allow' && a.decision !== 'deny') throw bad('decision is allow or deny.'); if (a.answers !== undefined && !isObj(a.answers)) throw bad('answers is an object.');
      return { ok: client.answer(a.key, String(a.askId), { decision: a.decision, answers: Object.fromEntries(Object.entries(a.answers || {}).slice(0, 20).map(([q, v]) => [q, Array.isArray(v) ? v.join(', ') : String(v)])), message: words(a.message) }) };
    },
    'set-chat': (_c, a) => { const chat = known(a.key); const patch = {}; for (const k of ['accountId', 'model', 'effort']) if (a[k] !== undefined) { if (typeof a[k] !== 'string') throw bad(k + ' is a text.'); patch[k] = a[k]; } if (a.mode !== undefined) patch.mode = modeOf(a.mode); if (Object.keys(patch).some((k) => k !== 'mode')) pick(patch.accountId || chat.accountId, chat.engine, patch); client.set(a.key, patch); return { chat: chats.chatOut(known(a.key)) }; },
    // the switch on an account's row, and what the window shows around a chat's message box (Dec 27, 2026)
    'account-off': async (_c, a) => { if (typeof a.id !== 'string' || typeof a.off !== 'boolean') throw bad('Which account, and on or off?'); if (!await client.accountOff(a.id, a.off)) throw new CallError('failed', 'That did not work on the PC.'); return { accounts: chats.accounts() }; },
    'chat-around': (_c, a) => { known(a.key); return client.around(a.key); },
    'chat-organise': async (_c, a) => {
      const put = () => client.archived().find((x) => x.key === a.key); const chat = (a.archived === false && put()) || known(a.key); const op = {};
      if (a.title !== undefined) { op.title = words(a.title).replace(/[\s\p{Cc}\u202a-\u202e\u2066-\u2069]+/gu, ' ').trim(); if (!op.title) throw bad('A chat needs a name.'); } for (const k of ['pinned', 'archived']) if (a[k] !== undefined) { if (typeof a[k] !== 'boolean') throw bad(k + ' is true or false.'); op[k] = a[k]; }
      if (op.archived && chat.state !== 'idle') throw new CallError('busy', 'This chat is still working.');
      if (!await client.organise(a.key, op)) throw new CallError('failed', 'That did not work on the PC.'); listChanged(); const now = client.chat(a.key) || put(); if (!now) throw gone('That chat is not in the list any more.'); return { chat: chats.chatOut(now) };
    },
    commands: (_c, a) => ({ commands: chats.commands(known(a.key).key) }),
    compact: (_c, a) => { // as the PC's Compact button: Claude Code's own /compact
      if (!/^(idle|background)$/.test(known(a.key).state)) throw new CallError('busy', 'Wait until the reply is done.'); if (!chats.canCompact(a.key)) throw new CallError('not-allowed', 'Only when Claude answered last and answers next.');
      const r = client.send(a.key, '/compact', []); if (r.status === 'refused') throw new CallError('failed', r.reason || 'That did not work on the PC.'); return {};
    },
    'usage-refresh': () => { if (Date.now() - usageAt > 60e3) { usageAt = Date.now(); client.refreshUsage(); } return {}; },
    artifacts: async (_c, a) => { if (a.key !== undefined && a.key !== null) known(a.key); return { artifacts: await chats.artifacts(a.key) }; },
    helper: (_c, a) => chats.helper(known(a.key).key, a.id, a.before),
    'helper-stop': async (_c, a) => ({ ok: await client.stopHelper(known(a.key).key, a.id) }),
    changes: (_c, a) => changes.list(known(a.key).key, a.view),
    'change-file': (_c, a) => changes.file(known(a.key).key, a.view, a.id),
    'file-ticket': async (c, a) => { known(a.key); return files.fileTicket(c.device, await chats.found(a.key, String(a.fileId))); },
    'upload-ticket': (c, a) => files.uploadTicket(c.device, a),
    projects: (c) => { c.projects = true; return { projects: projects.list() }; }, project: (_c, a) => projects.change(a), settings: () => settings.rows(), setting: (_c, a) => settings.set(a),
    devices: (c) => ({ devices: auth.devices().map((d) => ({ ...d, current: d.id === c.device })) }),
    'push-app': () => ({ app: fcm.app() }),
    'push-token': (c, a) => { if (!fcm.register(c.device, a.token)) throw bad('That is not a notification token.'); return {}; },
    'device-remove': (_c, a) => ({ removed: auth.remove(String(a.id)) }),
  };

  // ---------- the socket ----------
  const wss = new WebSocketServer({ noServer: true, maxPayload: SOCKET_MAX, perMessageDeflate: { threshold: 1024 } });
  function connected(ws, socket, from) {
    const c = { ws, from, device: null, key: null, turn: 0, alive: true, nonce: auth.challenge(), room: 80, at: Date.now() }; waiting.add(c); let bytes = 0;
    const count = (d) => { bytes += d.length; if (bytes > UNPROVED_BYTES) socket.destroy(); }; socket.on('data', count); // before the proof: a few KB and no more
    const late = setTimeout(() => { if (waiting.has(c)) end(c, 4408, 'too slow'); }, PROOF_MS);
    ws.on('pong', () => { c.alive = true; }); ws.on('error', () => {}); ws.on('close', () => { clearTimeout(late); conns.delete(c); waiting.delete(c); chats.leave(c); });
    ws.on('message', (data) => { onMessage(c, data, () => { clearTimeout(late); socket.off('data', count); }).catch((e) => log('phone gateway: ' + (e && e.stack || e))); });
    put(c, text({ t: 'hello', nonce: c.nonce, api: API }));
  }
  async function onMessage(c, data, proved) {
    c.alive = true; let m; try { m = JSON.parse(String(data)); } catch { return; } if (!isObj(m)) return;
    if (waiting.has(c)) {
      if (m.t !== 'auth') return; const why = auth.check(String(m.device || ''), c.nonce, String(m.sig || ''), c.from);
      if (why !== 'ok') { const [code, w] = { locked: [4429, 'try later'], pending: [4425, 'confirm on the PC'], stale: [4408, 'try again'] }[why] || [4401, 'denied']; end(c, code, w); return; }
      proved(); waiting.delete(c); c.device = String(m.device); conns.add(c); guard(() => auth.touch(c.device)); put(c, text({ t: 'ready', epoch, host: hostName })); return;
    }
    if (!conns.has(c)) return; if (m.t === 'ping') { put(c, text({ t: 'pong', at: m.at })); return; } if (m.t !== 'call') return;
    const now = Date.now(); c.room = Math.min(80, c.room + (now - c.at) / 25); c.at = now; // 40 calls a second, 80 at once
    const ret = (o) => put(c, text({ t: 'ret', id: m.id, ...o }));
    try {
      if (!still(c)) return; if (c.room < 1) throw new CallError('rate', 'Too many calls.'); c.room -= 1;
      if (typeof m.m !== 'string' || !Object.prototype.hasOwnProperty.call(CALLS, m.m)) throw new CallError('not-allowed', 'There is no such call.'); if (!isObj(m.a)) throw bad('a is one object.');
      const v = await CALLS[m.m](c, m.a); if (conns.has(c) && still(c)) ret({ ok: true, v });
    } catch (e) { if (!(e instanceof CallError)) log(`phone gateway: ${m.m}: ` + (e && e.stack || e)); if (conns.has(c)) ret({ ok: false, e: e instanceof CallError ? { code: e.code, message: e.message } : { code: 'failed', message: 'That did not work on the PC.' } }); }
  }

  // ---------- HTTP ----------
  const guestDoor = createGuestDoor({ client, publicHost: String(publicHost || '').toLowerCase(), log });
  const hostOf = (h) => String(h || '').toLowerCase().replace(/:\d+$/, ''); const HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', ...(publicHost ? [hostOf(publicHost)] : [])]);
  const refused = (req) => (!HOSTS.has(hostOf(req.headers.host)) ? 400 : req.headers.origin !== undefined ? 403 : 0);
  const from = (req) => { const peer = req.socket.remoteAddress || ''; const fwd = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim(); return fwd && /^(127\.|::1$|::ffff:127\.)/.test(peer) ? fwd : peer; }; // only the proxy's own entry: what stands before it the caller may have made up
  const readBody = (req, max) => new Promise((ok, no) => { let b = ''; let n = 0; const t = setTimeout(() => { no(new CallError('bad-request')); req.destroy(); }, 10e3); req.on('data', (d) => { n += d.length; if (n > max) { clearTimeout(t); no(new CallError('too-big')); } else b += d; }); req.on('end', () => { clearTimeout(t); ok(b); }); req.on('error', (e) => { clearTimeout(t); no(e); }); });
  const close = { Connection: 'close' };
  async function onRequest(req, res) {
    if (/^\/m\/g\//.test(req.url) && HOSTS.has(hostOf(req.headers.host))) { await guestDoor(req, res, { from: addrKey(from(req)), readBody }); return; } // a browser: it sends an Origin, which that door checks itself
    const no = refused(req); if (no) { files.answer(res, no, null, close); return; } const p = String(req.url).split('?')[0]; const m = /^\/m\/(file|upload)\/([\w-]{43})$/.exec(p);
    if (p === '/m/health' && req.method === 'GET') { files.answer(res, 200, { ok: true, api: API }); return; }
    if (m && m[1] === 'file' && req.method === 'GET') { files.send(req, res, m[2]); return; } if (m && m[1] === 'upload' && req.method === 'POST') { files.receive(req, res, m[2]); return; }
    if (p !== '/m/pair' || req.method !== 'POST') { files.answer(res, 404, null, close); return; }
    if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) { files.answer(res, 415, null, close); return; }
    let b; try { b = JSON.parse(await readBody(req, 4096)); } catch (e) { files.answer(res, e.code === 'too-big' ? 413 : 400, { error: 'bad' }, close); return; }
    const r = isObj(b) && typeof b.cn === 'string' ? auth.pair(b.code, b.name, b.cn, from(req)) : { error: 'bad' }; // without the phone's own value there would be no digits to compare, and it would be trusted at once
    files.answer(res, r.error ? 403 : 200, r.error ? { error: r.error } : r);
  }
  const srv = http.createServer({ headersTimeout: 10e3, requestTimeout: 10 * 60e3, maxHeaderSize: 16 * 1024 }, (req, res) => { onRequest(req, res).catch((e) => { log('phone gateway: ' + (e && e.stack || e)); if (!res.headersSent) files.answer(res, 500, null, close); }); });
  srv.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {}); const say = (code, w) => { socket.end(`HTTP/1.1 ${code} ${w}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); }; const no = refused(req); if (no) { say(no, 'Refused'); return; } if (String(req.url).split('?')[0] !== '/m/ws') { say(404, 'Not Found'); return; }
    const who = addrKey(from(req)); if ([...waiting].filter((c) => addrKey(c.from) === who).length >= PER_ADDRESS) { say(429, 'Too Many Requests'); return; }
    if (waiting.size >= UNPROVED) { const oldest = waiting.values().next().value; waiting.delete(oldest); oldest.ws.terminate(); } // the oldest stranger goes, never the one who comes: that may be the paired phone
    wss.handleUpgrade(req, socket, head, (ws) => connected(ws, socket, from(req)));
  });
  await new Promise((ok, no) => { srv.once('error', no); srv.listen(port, '127.0.0.1', () => { srv.off('error', no); ok(); }); }).catch((e) => { unwatch(); throw e; });
  srv.on('error', (e) => log('phone gateway: ' + e.message));
  const timers = [
    setInterval(() => guard(() => { for (const id of new Set([...conns].map((c) => c.device))) if (!has(id)) drop(id); }), GONE_MS), // removed on the PC by server/mobile-cli.js
    setInterval(() => { for (const key of [...chats.views.keys()]) guard(() => { if (look(key)) liveSoon(key); }); }, FOLLOW_MS),
    setInterval(() => { for (const c of [...conns, ...waiting]) { if (!c.alive) { c.ws.terminate(); continue; } c.alive = false; try { c.ws.ping(); } catch { /* closing */ } } }, PING_MS),
  ];
  let over = false;
  return { port: srv.address().port, push: (m) => fcm.send({ title: m.title, body: m.body, key: m.key && client.chat(m.key) ? m.key : null }), close() { if (over) return; over = true; unwatch(); timers.forEach(clearInterval); clearTimeout(listTimer); files.close(); for (const c of [...conns, ...waiting]) end(c, 1001, 'the PC app closes'); srv.close(); srv.closeAllConnections(); } };
}
module.exports = { createGateway };
