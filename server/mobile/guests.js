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
    send: (g, a) => { mine(g, a.key); return relay(g, a.key, words(a.text)); },
    todo(g, a) {
      mine(g, a.key); if (a.op === 'run') { const t = runAsWritten(client.guestTodo(a.key)); if (!t) throw bad('Tick at least one first.'); return relay(g, a.key, t); }
      const op = { op: a.op, id: String(a.id || ''), by: g.name }; if (!['add', 'on', 'remove'].includes(a.op)) throw bad('No such change.');
      if (a.op === 'add') op.text = words(a.text, 2000); if (a.op === 'on') op.on = a.on === true; return client.guestTodo(a.key, op) ? {} : { error: 'That did not work.' };
    },
  };
  const seen = new Map(); // guest id or address -> times of its last calls
  const tooMany = (k) => { const t = Date.now(); const l = (seen.get(k) || []).filter((x) => t - x < 1000); l.push(t); seen.delete(k); seen.set(k, l); while (seen.size > 5000) seen.delete(seen.keys().next().value); return l.length > PER_SECOND; };
  const say = (res, status, o, head = {}) => { const b = JSON.stringify(o); res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...HEAD, ...head }); res.end(b); };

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
      say(res, 200, {}, { 'Set-Cookie': `tmg=${r.id}.${r.key}; Path=/m/g/; Max-Age=${90 * 86400}; HttpOnly; Secure; SameSite=Strict` }); return;
    }
    const c = /(?:^|;\s*)tmg=([0-9a-f]{16})\.([\w-]{43})(?:;|$)/.exec(String(req.headers.cookie || '')); const g = c && client.guests.who(c[1], c[2]);
    if (!g) { say(res, 401, { error: 'You need an invite link.' }); return; } if (tooMany(g.id)) { say(res, 429, { error: 'Slow down.' }); return; }
    if (g.pending) { say(res, m === 'state' ? 200 : 403, m === 'state' ? { waiting: true, name: g.name } : { error: 'The host has not let you in yet.' }); return; }
    if (typeof m !== 'string' || !Object.prototype.hasOwnProperty.call(CALLS, m)) { say(res, 404, { error: 'There is no such call.' }); return; }
    client.guests.seen(g.id);
    try { say(res, 200, await CALLS[m](g, a)); } catch (e) {
      if (!(e instanceof CallError)) log(`guests: ${m}: ` + (e && e.stack || e)); say(res, e.code === 'not-found' ? 404 : e instanceof CallError ? 400 : 500, { error: e instanceof CallError ? e.message : 'That did not work on the PC.' });
    }
  };
}
module.exports = { createGuestDoor };
