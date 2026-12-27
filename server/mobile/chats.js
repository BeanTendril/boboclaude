// The hub's chats as the phone gets them (Dec 26, 2026; docs/mobile-protocol.md, section 4): fields picked one by one, so that a path, a login or
// Claude's thinking cannot slip through, and the chats that phones have open, followed as their history files grow.
const crypto = require('crypto');
const path = require('path');
const I = require('../../src/mobile/items');
const { gone } = require('./errors');

const PAGE = 100; const PAGE_BYTES = 512 * 1024; // one page: whichever comes first
const short = (t, n) => { t = String(t || ''); return t.length > n ? t.slice(0, n) + '...' : t; };
const LIMIT = [[/^5.?h/i, '5h'], [/^week(ly)?$/i, 'week']];
const PHASES = new Set(['starting', 'thinking', 'writing', 'preparing', 'tool', 'waiting']);

function createChats({ client, secret, files, marks, sends }) {
  const folderId = (cwd) => 'd:' + crypto.createHmac('sha256', secret).update('folder\n' + (process.platform === 'win32' ? cwd.toLowerCase() : cwd)).digest('base64url').slice(0, 20);
  const nameOf = (cwd) => String(cwd || '').split(/[\\/]/).filter(Boolean).pop() || '';
  const chatOut = ({ cwd, ...c }) => ({ ...c, folder: nameOf(cwd) });
  const accountOut = (a) => {
    const m = a.models || {}; const u = a.usage || {}; const options = (m.options || []).filter((o) => !o.disabled).map((o) => ({ id: String(o.value), label: String(o.label || o.value) }));
    return { id: a.id, label: String(a.label || a.name || ''), engine: a.engine, signedIn: !!a.signedIn, models: [{ id: '', label: m.defaultLabel ? `Default (${m.defaultLabel})` : 'Default' }, ...options], efforts: ((m.efforts && m.efforts.options) || []).map((e) => e.value),
      limits: (u.windows || []).map((w) => ({ id: (LIMIT.find(([re]) => re.test(w.label)) || [0, String(w.label || '').toLowerCase().replace(/[^a-z0-9]+/g, '-')])[1], label: String(w.label || ''), usedPct: Number.isFinite(w.used) ? w.used : null, resetsAt: Number(w.resetsAt) || 0 })), checkedAt: Number(u.at) || 0 };
  };
  const accounts = () => client.accounts().filter((a) => a.engine === 'claude' || a.engine === 'codex').map(accountOut);
  const list = () => client.chats().map(chatOut).sort((a, b) => b.updatedAt - a.updatedAt);
  function folders() { const m = new Map(); for (const c of client.chats().sort((a, b) => b.updatedAt - a.updatedAt)) if (c.cwd && path.isAbsolute(c.cwd) && !m.has(folderId(c.cwd))) m.set(folderId(c.cwd), c.cwd); return m; } // folders of chats, nothing else

  const refFor = (key) => (p) => files.refOf(key, p);
  function askOut(a) {
    if (!a) return null; const inp = a.input || {}; const site = a.kind === 'site';
    return { id: a.id, kind: site ? 'permission' : a.kind, tool: String(a.tool || ''), detail: site ? `${a.who} wants to use ${a.site} in ${a.label}` : short(a.detail || (typeof inp.command === 'string' ? inp.command : ''), 4000), ...(a.kind === 'plan' ? { plan: short(inp.plan, 60000) } : {}),
      ...(a.kind === 'question' ? { questions: (Array.isArray(inp.questions) ? inp.questions : []).slice(0, 8).map((q) => ({ question: String(q.question || ''), header: String(q.header || ''), multi: !!q.multiSelect, options: (q.options || []).map((o) => ({ label: String(o.label || ''), description: String(o.description || '') })) })) } : {}) };
  }
  function live(key) {
    const r = client.run(key); if (!r) return null; const l = r.live; // never l.thinking
    return { runId: String(l.startedAt), phase: l.ask ? 'waiting' : PHASES.has(l.phase) ? l.phase : 'starting', accountId: r.accountId, account: l.account || '', startedAt: l.startedAt, text: l.text || '', steps: (l.running || []).map((s) => ({ id: s.id ? 't:' + s.id : 's:' + s.at, at: s.at, type: 'step', ...I.stepOf(s.name, s.detail), state: 'running' })), ask: askOut(l.ask) };
  }
  const queue = (key) => client.waiting(key).map(({ id, text, at, by }) => ({ id, text, at, by }));

  // ---------- the chats that are open on a phone: one record per chat, however many phones look at it ----------
  const views = new Map(); // key -> { v (what the hub read), raw, items, sent: Map(id -> json), who: Set, last }
  // A switch or an error may be told twice: by our mark, made the moment it happened, and by the history file. The mark stays, as its id is known first
  // and never changes; an error of a reply that still runs waits for the end, when it is sure whether there is a mark (Dec 27, 2026).
  function told(its, ms, run) {
    const now = ms.map((m) => ({ ...m })); const used = new Set();
    const rest = its.filter((x) => {
      if (x.type === 'switch') { const m = now.filter((y) => y.type === 'switch' && !used.has(y) && y.from === x.from && y.to === x.to && y.at <= x.at + 5000).pop(); if (m) { used.add(m); m.resumed = x.resumed; } return !m; }
      if (x.type !== 'error') return true; if (run && x.at >= run.startedAt - 1000) return false;
      return !now.some((y) => y.type === 'error' && x.at >= Number(y.id.slice(3)) - 1000 && x.at <= y.at + 5000); // er:<when the reply began>
    });
    return now.length ? [...rest, ...now].map((x, i) => [x, i]).sort((a, b) => a[0].at - b[0].at || a[1] - b[1]).map(([x]) => x) : rest;
  }
  function shape(w) {
    const { key } = w.v; const r = client.run(key); const its = I.fromHistory(w.raw, { key, fileId: refFor(key), live: r && r.live, background: client.background(key) }); const from = w.v.start && its.length ? its[0].at : 0; // a mark from before the part that is read waits for that part
    const all = told(its, marks.of(key).filter((x) => x.at >= from), r && r.live);
    const mine = sends.match(key, all); w.items = mine.size ? all.map((x) => (mine.has(x.id) ? { ...x, clientId: mine.get(x.id) } : x)) : all;
  }
  function changed(w) { const out = []; for (const it of w.items) { const j = JSON.stringify(it); if (w.sent.get(it.id) !== j) { w.sent.set(it.id, j); out.push(it); } } return out; }
  function pageOf(w, before) {
    let end = w.items.length; if (before !== undefined) { end = w.items.findIndex((x) => x.id === before); if (end < 0) throw gone('Open the chat again.'); }
    while (end < PAGE / 2 && w.v.start > 0) { const n = w.items.length; w.raw = [...client.reader.older(w.v), ...w.raw]; shape(w); changed(w); end += w.items.length - n; }
    let start = end; let bytes = 0; while (start > 0 && end - start < PAGE) { bytes += JSON.stringify(w.items[start - 1]).length; if (bytes > PAGE_BYTES && start < end) break; start -= 1; }
    return { items: w.items.slice(start, end), more: start > 0 || w.v.start > 0, before: start < w.items.length ? w.items[start].id : '' };
  }
  const opening = new Map(); // key -> the reading under way
  async function record(key) {
    if (views.has(key)) return views.get(key); if (opening.has(key)) return opening.get(key);
    const p = (async () => { const v = await client.reader.open(key); if (!v) throw gone('That chat is not in the list any more.'); const w = { v, raw: v.items, items: [], sent: new Map(), who: new Set(), last: '' }; delete v.items; shape(w); changed(w); views.set(key, w); return w; })().finally(() => opening.delete(key));
    opening.set(key, p); return p;
  }
  return {
    chatOut, accounts, list, folders, folderId, live, queue, views,
    // The page of a chat; `who` follows it from exactly here on. look(): sends the others what this reading found first.
    async open(key, who, look) {
      const w = await record(key); w.who.add(who); look(key); if (views.get(key) !== w) return this.open(key, who, look);
      const chat = client.chat(key); if (!chat) throw gone('That chat is not in the list any more.');
      return { chat: chatOut(chat), ...pageOf(w), live: live(key), queue: queue(key), background: client.background(key) };
    },
    more(key, who, before) { const w = views.get(key); if (!w || !w.who.has(who)) throw gone('Open the chat first.'); return pageOf(w, String(before)); },
    leave(who, but) { for (const [k, w] of views) if (k !== but && w.who.delete(who) && !w.who.size) views.delete(k); },
    // what is new in a chat somebody has open: { upsert } or { reset: true }
    look(key) {
      const w = views.get(key); if (!w) return { upsert: [] }; const raw = client.reader.newer(w.v); if (!raw) { views.delete(key); return { reset: true, who: w.who }; }
      const r = client.run(key); const sig = JSON.stringify([marks.of(key), client.background(key).map((t) => t.id + t.state), r ? [(r.live.running || []).map((x) => x.id), r.live.ask && r.live.ask.id] : null]); if (!raw.length && sig === w.last) return { upsert: [], who: w.who };
      w.last = sig; if (raw.length) w.raw = [...w.raw, ...raw]; shape(w); return { upsert: changed(w), who: w.who };
    },
    async found(key, fileId) { const w = views.get(key); return (w && files.resolve(key, fileId, w.raw)) || files.resolve(key, fileId, await client.reader.all(key)); },
    async artifacts(key) {
      const out = []; const some = key ? [client.chat(key)] : client.chats().sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 60); // shortcut: without a chat, the newest 60 are looked through, in the part a chat opens with; an index when that is not enough
      for (const c of some) { let raw = []; try { const v = key ? null : await client.reader.open(c.key); raw = key ? await client.reader.all(key) : v ? v.items : []; } catch { continue; } out.push(...files.artifacts(c.key, c.title, raw)); await new Promise((r) => setImmediate(r)); }
      return out.sort((a, b) => b.at - a.at).slice(0, 500);
    },
  };
}
module.exports = { createChats };
