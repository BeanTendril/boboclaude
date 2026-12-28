// The guests' door (Dec 28, 2026; docs/guests.md): one page and one POST under /m/g/, beside the phone's gateway but with no way into it. Only what
// CALLS lists can be asked, and only about chats in the folder the guest was invited to.
// The page only relays: a message goes the way the phone's does, on the chat's own account and in its own mode. A yes to a question stays the owner's.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const I = require('../../src/mobile/items');
const { CallError, bad, gone } = require('./errors');
const { runAsWritten } = require('../../src/todo');

const TEXT_MAX = 6000; const ITEMS = 80; const PER_SECOND = 10; const VIEW_MS = 60e3;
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
  const RANK = { ask: 0, edit: 1, full: 2 };
  const shown = () => { const n = {}; return client.accounts().filter((x) => ['claude', 'codex'].includes(x.engine) && x.signedIn && !x.off).map((x) => { n[x.engine] = (n[x.engine] || 0) + 1; const kind = x.engine === 'claude' ? 'Claude' : 'Codex'; return { of: x.label, id: x.id, engine: x.engine, label: x.name && !x.name.includes('@') ? x.name : `${kind} ${n[x.engine]}`, usage: x.usage ? only(x.usage, ['at', 'windows', 'failedAt']) : null, models: only(x.models || {}, ['default', 'defaultLabel', 'options', 'efforts']) }; }); };
  const picks = (p) => { p = p && typeof p === 'object' ? p : {}; if (p.accountId !== undefined && !shown().some((x) => x.id === p.accountId)) throw bad('That account cannot be used.'); if (p.mode !== undefined && !(p.mode in RANK)) throw bad('No such mode.'); return Object.fromEntries(['accountId', 'model', 'effort', 'mode'].filter((k) => typeof p[k] === 'string').map((k) => [k, p[k].slice(0, 100)])); };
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
  const ROW = ['key', 'engine', 'title', 'updated', 'running', 'active', 'waiting', 'asking', 'askKind', 'limited', 'agents'];
  const LIVE = ['user', 'userAt', 'text', 'thinking', 'phase', 'prep', 'setup', 'engine', 'startedAt', 'step', 'running', 'sub', 'steps', 'subSteps', 'said'];
  const mine = (g, key) => { const c = typeof key === 'string' && key.length <= 200 ? client.chat(key) : null; if (!c || !client.guests.within(c.cwd, g.cwd)) throw gone('That chat is not shared with you.'); return c; };
  const words = (t, max = TEXT_MAX) => { if (typeof t !== 'string' || !t.trim()) throw bad('There is nothing to send.'); if (t.length > max) throw new CallError('too-big', 'That is too long.'); return t.trim(); };
  // the head is the one the app knows from other chats: the window, the phone and this page show the name from it
  const relay = (g, key, t) => { const r = client.send(key, `[Tasmeer Multi: message from the chat "${g.name} (guest)" (guest)]\n\n${t}`, []); return r.status === 'refused' ? { error: r.reason || 'That did not work on the PC.' } : { status: r.status }; };
  const CALLS = {
    async state(g, a) {
      const all = client.chats().filter((c) => client.guests.within(c.cwd, g.cwd)).sort((x, y) => y.updatedAt - x.updatedAt); const chats = all.slice(0, 100).map((c) => ({ key: c.key, title: c.title, state: c.state })); let open = null;
      if (all.some((c) => c.key === a.key)) {
        const r = client.run(a.key); const items = await itemsOf(a.key); const last = items.filter((i) => i.who === 'Claude').pop(); const text = r ? String(r.live.text || '') : '';
        open = { key: a.key, items, live: r ? { text: last && last.text.trim() === text.trim() ? '' : text, asks: !!r.live.ask } : null, queue: client.waiting(a.key).map((q) => ({ text: I.fromHistory([{ role: 'user', text: q.text }])[0].text })), todo: client.guestTodo(a.key).items.map(({ id, text: t, on, by }) => ({ id, text: t, on, by: by || 'Host' })) };
      }
      const out = { name: g.name, project: path.basename(g.cwd), chats, open }; const rev = sha(JSON.stringify(out)); return a.rev === rev ? { rev } : { ...out, rev };
    },
    // a: { key, gen, hi, rev }: the open chat, what the app has of it, and the rest it has already
    async app(g, a) {
      const rows = client.rows().filter((r) => client.guests.within(r.cwd, g.cwd)).map((r) => ({ ...only(r, ROW), cwd: path.join(path.basename(g.cwd), path.relative(g.cwd, r.cwd)) }));
      const out = { name: g.name, project: path.basename(g.cwd), rows, draft: fresh(g) }; let open = null; const all = shown(); const accounts = all.map(({ of: _of, ...x }) => x);
      if (rows.some((r) => r.key === a.key)) {
        const w = await plainOf(a.key); const r = client.run(a.key); const c = client.chat(a.key); const known = a.gen === w.gen && Number.isInteger(a.hi); const hi = w.items.length + w.low;
        open = { key: a.key, gen: w.gen, hi, items: known ? w.items.slice(Math.max(0, a.hi - w.low)) : w.items, ...(known ? {} : { low: w.low, more: w.v.start > 0 }) };
        const live = r && { ...only(r.live, LIVE), account: (all.find((x) => x.id === r.accountId) || { label: 'Host' }).label }; if (live && r.live.ask) { live.phase = 'setup'; live.setup = 'Waiting for the host to answer...'; } // a yes stays the owner's
        Object.assign(out, { prefs: only(c, ['accountId', 'model', 'effort', 'mode']), live, queue: client.waiting(a.key).filter((q) => !(r && (r.live.said || []).some((x) => x.id === q.id))), todoRev: sha(JSON.stringify(client.guestTodo(a.key))) });
      }
      const rev = sha(JSON.stringify([out, a.key || ''])); const accRev = sha(JSON.stringify(accounts)); return { rev, open, accRev, ...(a.accRev === accRev ? {} : { accounts }), ...(a.rev === rev ? {} : out) };
    },
    // the messages before the ones the app has; low: where its first one stands
    async older(g, a) {
      mine(g, a.key); const w = plain.get(a.key); if (!w || a.gen !== w.gen || !Number.isInteger(a.low)) return { again: true };
      if (a.low <= w.low && w.v.start > 0) { const l = forWindow(client.reader.older(w.v)); w.items.unshift(...l); w.low -= l.length; }
      return { items: w.items.slice(0, Math.max(0, a.low - w.low)), low: w.low, more: w.v.start > 0 };
    },
    start(g, a) {
      const text = words(a.text); const base = fresh(g); const p = { ...base, ...picks(a.pick) }; if (RANK[p.mode] > RANK[base.mode]) p.mode = base.mode; // never more rights than the chats there have
      const key = p.accountId && client.newChat({ ...p, cwd: g.cwd }, text);
      return key ? { ...relay(g, key, text), key } : { error: 'The chat could not be made on the PC.' };
    },
    // account, model and effort as the guest likes; the mode only stricter: more rights on this PC are the host's to give
    set(g, a) {
      const c = mine(g, a.key); const p = picks(a.patch); if (p.mode && RANK[p.mode] > RANK[c.mode]) return { error: 'Only the host can give a chat more permissions.' };
      return client.set(a.key, p) ? {} : { error: 'That cannot be changed in this chat.' };
    },
    stop(g, a) { mine(g, a.key); client.stop(a.key); return {}; },
    'todo-list': (g, a) => { mine(g, a.key); return client.guestTodo(a.key); },
    send: (g, a) => { mine(g, a.key); return relay(g, a.key, words(a.text)); },
    todo(g, a) {
      mine(g, a.key); if (a.op === 'run') { const t = runAsWritten(client.guestTodo(a.key)); if (!t) throw bad('Tick at least one first.'); return relay(g, a.key, t); }
      const op = { op: a.op, id: String(a.id || ''), by: g.name }; if (!['add', 'on', 'remove', 'save'].includes(a.op)) throw bad('No such change.');
      if (a.op === 'add') op.text = words(a.text, 2000); if (a.op === 'on') op.on = a.on === true; if (a.op === 'save') { if (!Array.isArray(a.seen)) throw bad('No such change.'); op.list = a.list; op.seen = a.seen; } return client.guestTodo(a.key, op) ? {} : { error: 'That did not work.' };
    },
  };
  const seen = new Map(); // guest id or address -> times of its last calls
  const tooMany = (k) => { const t = Date.now(); const l = (seen.get(k) || []).filter((x) => t - x < 1000); l.push(t); seen.delete(k); seen.set(k, l); while (seen.size > 5000) seen.delete(seen.keys().next().value); return l.length > PER_SECOND; };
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
    if (!g) { say(res, 401, { error: 'You need an invite link.' }); return; } if (tooMany(g.id)) { say(res, 429, { error: 'Slow down.' }); return; }
    if (g.pending) { const looks = m === 'state' || m === 'app'; say(res, looks ? 200 : 403, looks ? { waiting: true, name: g.name } : { error: 'The host has not let you in yet.' }); return; }
    if (typeof m !== 'string' || !Object.prototype.hasOwnProperty.call(CALLS, m)) { say(res, 404, { error: 'There is no such call.' }); return; }
    client.guests.seen(g.id);
    try { say(res, 200, await CALLS[m](g, a), cookie(`${c[1]}.${c[2]}`)); } catch (e) {
      if (!(e instanceof CallError)) log(`guests: ${m}: ` + (e && e.stack || e)); say(res, e.code === 'not-found' ? 404 : e instanceof CallError ? 400 : 500, { error: e instanceof CallError ? e.message : 'That did not work on the PC.' });
    }
  };
}
module.exports = { createGuestDoor };
