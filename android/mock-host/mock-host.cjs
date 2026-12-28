// A pretend PC for the Android app (Dec 26, 2026): the mobile gateway of docs/mobile-protocol.md with made-up chats, and ways to
// misbehave. Pairing and proof are the PC's real server/auth.js, on a folder of its own in the temp directory.
//   node mock-host.cjs [--port 7899] [--speed 1]     the contract on --port, the control on the port after it, both on 127.0.0.1
// Control: POST /pair -> { code } | /confirm | /remove | /drop | /offline?on=1 | /deaf?on=1 | /next?do=lose|lose-long|uncertain|refuse|slow|ask|steer|locked|words|late-answer|lose-answer|drop-answer | /act?do=... (activity.cjs) | /stats | /reset
const http = require('http'); const fs = require('fs'); const os = require('os'); const path = require('path'); const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { createAuth } = require('../../server/auth.js');
const makeData = require('./data.cjs'); const makeActivity = require('./activity.cjs');

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 7899)); const SPEED = Number(arg('speed', 1));
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-mock-'));
const epoch = crypto.randomBytes(4).toString('hex');
let auth = createAuth({ dataDir }); let db = makeData();
let sends = new Map(); let runs = []; let queues = {}; let tickets = new Map(); let uploads = new Map(); let running = new Map(); let alias = new Map();
let offline = false; let deaf = false; let next = new Set(); let refusedOrigin = 0; let calls = []; let answered = []; let act; let files = 0;
const conns = new Set();
const wait = (ms) => new Promise((r) => setTimeout(r, ms / SPEED));
const id = (p) => p + crypto.randomBytes(5).toString('hex');
const take = (x) => next.delete(x);

class No extends Error { constructor(code, message) { super(message || code); this.code = code; } }
const real = (key) => alias.get(key) || key;
const chatOf = (key) => { const c = db.chats.find((x) => x.key === real(key)); if (!c) throw new No('not-found', 'No such chat'); return c; };
const itemsOf = (key) => (db.items[key] ||= []);
const page = (key, before) => { const all = itemsOf(key); const end = before == null ? all.length : Number(before); const from = Math.max(0, end - 40); return { items: all.slice(from, end), more: from > 0, before: from > 0 ? from : null }; };
const chatPage = (c, p) => { p.open = c.key; return { chat: c, ...page(c.key), live: db.live[c.key] || null, queue: queues[c.key] || [], background: db.background[c.key] || [], ...more(c.key) }; };
const more = (key) => ({ memory: db.memory?.[key] || null, todo: db.todo?.[key] || null });
const ev = (ch, d, key) => { for (const c of conns) if (c.ready && (!key || c.open === key)) c.ws.send(JSON.stringify({ t: 'ev', ch, d })); };
const touch = (c, more) => { Object.assign(c, more); ev('chats', { upsert: [c], removed: [] }); };
const push = (key, item) => { const l = itemsOf(key); const i = l.findIndex((x) => x.id === item.id); if (i < 0) l.push(item); else l[i] = item; ev('items', { key, upsert: [item] }, key); };
const live = (key, l) => { if (l) db.live[key] = l; else delete db.live[key]; ev('live', { key, live: l || null, background: db.background[key] || [], ...more(key) }, key); };
const queueEv = (key) => ev('queue', { key, queue: queues[key] || [] }, key);

const freshActs = () => { act = makeActivity({ db, push, live, touch, id, ev, wait }); }; freshActs();

async function run(c, m) { // one answer, streamed
  const slow = take('slow') ? 6 : 1; const asks = take('ask');
  const me = { stopped: false }; running.set(c.key, me); runs.push({ clientId: m.clientId, text: m.text, key: c.key });
  push(c.key, { id: id('u'), at: Date.now(), type: 'user', text: m.text, files: m.files, clientId: m.clientId });
  touch(c, { state: 'working', updatedAt: Date.now() });
  const acc = db.accounts.find((a) => a.id === c.accountId);
  const l = { runId: id('r'), phase: 'thinking', accountId: acc.id, account: acc.label, startedAt: Date.now(), text: '', steps: [], ask: null };
  live(c.key, l); await wait(400 * slow);
  const step = { id: 't:' + id('s'), at: Date.now(), type: 'step', kind: 'read', name: 'Read', detail: 'docs/notes.md', state: 'running' };
  if (!me.stopped) { l.phase = 'tool'; l.steps = [step]; live(c.key, l); await wait(400 * slow); }
  if (asks && !me.stopped) {
    l.phase = 'waiting'; l.ask = { id: id('ask'), kind: 'permission', tool: 'Bash', detail: 'npm test' }; live(c.key, l); touch(c, { state: 'waiting' });
    await new Promise((r) => { me.answered = r; }); l.ask = null; touch(c, { state: 'working' });
  }
  Object.assign(step, { state: me.stopped ? 'interrupted' : 'ok', endedAt: Date.now() }); push(c.key, step); l.steps = [];
  const words = ('Here is the answer to "' + m.text.slice(0, 60) + '". It comes **word by word**, as it does from the PC, and it ends with `done`.\n\n```js\nconsole.log("done");\n```').split(/(?<= )/);
  l.phase = 'writing';
  for (const w of words) { if (me.stopped) break; l.text += w; live(c.key, l); await wait(60 * slow); }
  const into = (queues[c.key] || []).filter((x) => x.into); if (into.length) { queues[c.key] = queues[c.key].filter((x) => !x.into); queueEv(c.key); }
  for (const { m: x } of into) push(c.key, { id: id('u'), at: Date.now(), type: 'user', text: x.text, files: [], clientId: x.clientId });
  if (l.text) push(c.key, { id: id('a'), at: Date.now(), type: 'assistant', text: l.text });
  if (me.stopped) push(c.key, { id: id('n'), at: Date.now(), type: 'note', text: 'Stopped' });
  running.delete(c.key); live(c.key, null); touch(c, { state: 'idle', updatedAt: Date.now(), unread: ![...conns].some((x) => x.open === c.key) });
  const q = queues[c.key]?.shift(); if (q) { queueEv(c.key); run(c, q.m); }
}
function start(c, m) {
  if (!running.has(c.key)) { run(c, m); return { status: 'sent', key: c.key }; }
  if (take('steer')) { (queues[c.key] ||= []).push({ id: id('q'), text: m.text, at: Date.now(), by: 'phone', m, into: true }); queueEv(c.key); return { status: 'sent-in', key: c.key }; } // Claude reads it in this answer; until then it waits and can be taken back
  (queues[c.key] ||= []).push({ id: id('q'), text: m.text, at: Date.now(), by: 'phone', m }); queueEv(c.key); return { status: 'queued', key: c.key };
}
const filesOf = (a) => (a.attachments || []).map((x) => { const u = uploads.get(typeof x === 'string' ? x : x?.id); if (!u) throw new No('not-found', 'The upload is gone'); return { id: x.id || x, name: u.name, mime: u.mime, size: u.bytes.length, kind: u.mime.startsWith('image/') ? 'image' : 'other' }; });

const api = {
  sync: (a, p) => { const out = { chats: db.chats.slice().sort((x, y) => y.updatedAt - x.updatedAt).slice(0, 20), accounts: db.accounts, folders: db.folders }; if (a.open) out.open = chatPage(chatOf(a.open), p); return out; },
  chats: (a) => {
    const q = String(a.query || '').toLowerCase(); const all = db.chats.slice().sort((x, y) => y.updatedAt - x.updatedAt)
      .filter((c) => (!q || c.title.toLowerCase().includes(q) || itemsOf(c.key).some((i) => (i.text || '').toLowerCase().includes(q))) && (a.before == null || c.updatedAt < a.before));
    const n = Math.min(a.limit || 100, 100); return { chats: all.slice(0, n), more: all.length > n };
  },
  'chat-open': (a, p) => { const c = chatOf(a.key); if (c.unread) touch(c, { unread: false }); return chatPage(c, p); },
  'chat-more': async (a) => { if (!db.quick) await wait(300); return page(chatOf(a.key).key, a.before); },
  'chat-close': (a, p) => { p.open = null; return {}; },
  send: (a) => once(a, () => { const c = chatOf(a.key); return start(c, { clientId: a.clientId, text: a.text, files: filesOf(a) }); }),
  'chat-new': (a) => once(a, () => {
    const f = db.folders.find((x) => x.id === a.folderId); const acc = db.accounts.find((x) => x.id === a.accountId); if (!f || !acc) throw new No('bad-request', 'Folder or account');
    const files = filesOf(a); const c = { key: 'claude:' + id(''), title: a.text.slice(0, 60), folder: f.name, engine: 'claude', accountId: acc.id, model: a.model || 'opus', effort: a.effort || 'high', mode: a.mode || 'edit', updatedAt: Date.now(), unread: false, pinned: false, state: 'working' };
    db.chats.unshift(c); start(c, { clientId: a.clientId, text: a.text, files }); // the real key at once; `chat-key` is never sent in API 1
    return { status: 'sent', key: c.key };
  }),
  stop: (a) => { const c = chatOf(a.key); const r = running.get(c.key); if (r) { r.stopped = true; r.answered?.(); } delete db.background[c.key]; if (!r) { live(c.key, null); touch(c, { state: 'idle' }); } return {}; },
  unqueue: (a) => { const q = queues[real(a.key)] || []; const i = q.findIndex((x) => x.id === a.id); if (i >= 0) q.splice(i, 1); queueEv(real(a.key)); return { removed: i >= 0 }; },
  answer: async (a) => {
    const c = chatOf(a.key); const cut = () => { for (const x of conns) x.ws.terminate(); offline = true; setTimeout(() => { offline = false; }, 1500); return new Promise(() => {}); };
    if (take('drop-answer')) return cut(); if (take('late-answer')) await wait(1200); const lost = take('lose-answer');
    const l = db.live[c.key]; const ok = !!l?.ask && l.ask.id === a.askId; answered.push({ ...a, ok }); if (!ok) return { ok };
    act.settle(c.key, a); const r = running.get(c.key); if (r) r.answered(); else { live(c.key, null); touch(c, { state: 'idle' }); push(c.key, { id: id('n'), at: Date.now(), type: 'note', text: a.decision === 'allow' ? 'Allowed from the phone' : 'Not allowed' }); } return lost ? cut() : { ok };
  },
  'set-chat': (a) => { locked(); const c = chatOf(a.key); for (const k of ['accountId', 'model', 'effort', 'mode']) if (a[k]) c[k] = a[k]; touch(c, {}); return { chat: c }; },
  'usage-refresh': () => { for (const x of db.accounts) if (x.signedIn) x.checkedAt = Date.now(); ev('accounts', { accounts: db.accounts }); return {}; },
  artifacts: (a) => ({ artifacts: db.artifacts(a.key && chatOf(a.key).key) }),
  'file-ticket': (a) => { const all = itemsOf(chatOf(a.key).key).flatMap((i) => [...(i.files || []), ...(i.file ? [i.file] : [])]); const f = all.find((x) => x.id === a.fileId && !x.missing); if (!f) throw new No('not-found', 'No such file'); const t = id('f'); tickets.set(t, { file: f }); return { path: '/m/file/' + t, name: f.name, mime: f.mime, size: f.size }; },
  'upload-ticket': (a) => { if (a.size > 25 * 1024 * 1024) throw new No('too-big', 'More than 25 MB'); const t = id('up'); tickets.set(t, { up: a }); return { path: '/m/upload/' + t }; },
  devices: (a, p) => ({ devices: auth.devices().map((d) => ({ ...d, current: d.id === p.device })) }),
  'device-remove': (a) => ({ removed: auth.remove(a.id) }),
};
const locked = () => { if (take('locked')) throw new No('not-allowed', 'Only the account main@example.com runs Claude on this PC now.'); };
async function once(a, go) { // the same clientId: the same answer, and nothing starts
  if (!/^[0-9a-f-]{36}$/i.test(a.clientId || '')) throw new No('bad-request', 'clientId');
  if (sends.has(a.clientId)) return sends.get(a.clientId);
  if (take('uncertain')) { const r = { status: 'uncertain', key: a.key }; sends.set(a.clientId, r); return r; }
  locked(); if (take('words')) throw new No('bad-request', 'This is a message with a file from the PC. Write it in your own words.');
  if (take('refuse')) { const r = { status: 'refused', key: a.key, reason: 'The account is not signed in' }; sends.set(a.clientId, r); return r; }
  const r = go(); sends.set(a.clientId, r);
  if (take('lose-long')) { for (const c of conns) c.ws.terminate(); offline = true; return new Promise(() => {}); } // until /offline?on=0
  if (take('lose')) { for (const c of conns) c.ws.terminate(); offline = true; setTimeout(() => { offline = false; }, 1500); return new Promise(() => {}); }
  return r;
}

const body = (req) => new Promise((res, rej) => { const b = []; req.on('data', (d) => b.push(d)); req.on('end', () => res(Buffer.concat(b))); req.on('error', rej); });
const json = (res, code, v) => { res.writeHead(code, { 'content-type': 'application/json', 'x-content-type-options': 'nosniff' }); res.end(JSON.stringify(v)); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const okHost = (req) => /^(127\.0\.0\.1|localhost|10\.0\.2\.2)(:\d+)?$/.test(req.headers.host || '');
const server = http.createServer(async (req, res) => {
  if (offline) return req.socket.destroy();
  if (!okHost(req)) return json(res, 400, {});
  if (req.headers.origin) { refusedOrigin++; return json(res, 403, {}); }
  if (req.url === '/m/health' && req.method === 'GET') return json(res, 200, { ok: true, api: 1 });
  if (req.url === '/m/pair' && req.method === 'POST') {
    let b; try { b = JSON.parse(await body(req)); } catch { return json(res, 403, { error: 'bad' }); }
    if (!b.cn) return json(res, 403, { error: 'bad' });
    const r = auth.pair(b.code, b.name, b.cn); return json(res, r.error ? 403 : 200, r);
  }
  const t = req.url.match(/^\/m\/(file|upload)\/(\w+)$/); const k = t && tickets.get(t[2]);
  if (k?.up && t[1] === 'upload' && req.method === 'POST') { tickets.delete(t[2]); const u = id('at'); uploads.set(u, { ...k.up, bytes: await body(req) }); return json(res, 200, { id: u }); }
  if (k?.file && t[1] === 'file' && req.method === 'GET') { res.writeHead(200, { 'content-type': k.file.mime, 'content-disposition': 'attachment' }); const b = db.bytes.get(k.file.id); if (b && b.length > 1e6) { files++; for (let i = 0; i < b.length && !res.destroyed; i += 5e4) { res.write(b.subarray(i, i + 5e4)); await wait(60); } return res.end(); } files++; return res.end(b || (k.file.kind === 'image' ? PNG : 'made-up file\n')); }
  json(res, 404, {});
});
const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, sock, head) => {
  if (offline || !okHost(req) || req.headers.origin || req.url !== '/m/ws') { if (req.headers.origin) refusedOrigin++; return sock.destroy(); }
  wss.handleUpgrade(req, sock, head, (ws) => {
    const p = { ws, ready: false, open: null, device: null }; conns.add(p); ws.on('close', () => conns.delete(p)); ws.on('error', () => {});
    const nonce = auth.challenge(); ws.send(JSON.stringify({ t: 'hello', nonce, api: 1 }));
    ws.on('message', async (raw) => {
      if (deaf) return; // the line stands and nobody listens
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (!p.ready) {
        if (m.t !== 'auth') return ws.close(4401);
        const why = auth.check(m.device, nonce, m.sig);
        if (why !== 'ok') return ws.close({ pending: 4425, locked: 4429, stale: 4408, unknown: 4403, bad: 4401 }[why]);
        p.ready = true; p.device = m.device; auth.touch(m.device); return ws.send(JSON.stringify({ t: 'ready', epoch, host: 'Demo PC' }));
      }
      if (m.t === 'ping') return ws.send(JSON.stringify({ t: 'pong', at: m.at }));
      if (m.t !== 'call') return;
      calls.push(m.m); const say = (x) => { if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'ret', id: m.id, ...x })); };
      try { if (!Object.hasOwn(api, m.m)) throw new No('not-allowed'); const v = await api[m.m](m.a || {}, p); say({ ok: true, v }); } catch (e) { if (!e.code) console.error(e); say({ ok: false, e: { code: e.code || 'failed', message: e.message } }); }
    });
  });
});
const watch = () => auth.onRemoved((d) => { for (const c of conns) if (c.device === d) c.ws.close(4403); });
watch();
http.createServer((req, res) => { // the test's own hand, never part of the contract
  const u = new URL(req.url, 'http://x'); const q = u.searchParams;
  const out = {
    '/pair': () => auth.newPairing(), '/confirm': () => ({ confirmed: auth.pending().map((d) => { auth.confirm(d.id); return d.check; }) }), '/pending': () => auth.pending(),
    '/remove': () => ({ removed: auth.devices().map((d) => auth.remove(d.id)).length }), '/drop': () => { for (const c of conns) c.ws.terminate(); return {}; },
    '/offline': () => { offline = q.get('on') === '1'; if (offline) for (const c of conns) c.ws.terminate(); return { offline }; }, '/deaf': () => { deaf = q.get('on') === '1'; return { deaf }; }, '/next': () => { next.add(q.get('do')); return { next: [...next] }; },
    '/stats': () => ({ runs, sends: sends.size, uploads: [...uploads.values()].map((x) => ({ name: x.name, bytes: x.bytes.length })), refusedOrigin, files, conns: conns.size, devices: auth.devices().length, calls, answered }),
    '/act': () => act.act(q),
    '/reset': () => { for (const r of running.values()) { r.stopped = true; r.answered?.(); } db = makeData(); sends = new Map(); runs = []; queues = {}; uploads = new Map(); running = new Map(); alias = new Map(); next = new Set(); calls = []; answered = []; files = 0; freshActs(); offline = false; deaf = false; for (const c of conns) c.ws.terminate(); return {}; },
  }[u.pathname];
  if (!out || req.method !== 'POST') return json(res, 404, {}); json(res, 200, out());
}).listen(PORT + 1, '127.0.0.1');
server.listen(PORT, '127.0.0.1', () => console.log(`mock host on 127.0.0.1:${PORT}, control on ${PORT + 1}`));
process.on('exit', () => fs.rmSync(dataDir, { recursive: true, force: true })); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit());
