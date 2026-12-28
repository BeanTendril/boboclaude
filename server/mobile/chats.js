// The hub's chats as the phone gets them (Dec 26, 2026; docs/mobile-protocol.md, section 4): fields picked one by one, so that a path, a login or
// Claude's thinking cannot slip through, and the chats that phones have open, followed as their history files grow.
const crypto = require('crypto');
const path = require('path');
const I = require('../../src/mobile/items');
const { gone } = require('./errors');
const { askOut, askShort } = require('./asks');
const { present } = require('../../src/ui/slash-core');

const PAGE = 100; const PAGE_BYTES = 512 * 1024; // one page: whichever comes first
const LIMIT = [[/^5.?h/i, '5h'], [/^week(ly)?$/i, 'week']];
const PHASES = new Set(['starting', 'thinking', 'writing', 'preparing', 'tool', 'waiting']);

function createChats({ client, secret, files, marks, sends }) {
  const folderId = (cwd) => 'd:' + crypto.createHmac('sha256', secret).update('folder\n' + (process.platform === 'win32' ? cwd.toLowerCase() : cwd)).digest('base64url').slice(0, 20);
  const nameOf = (cwd) => String(cwd || '').split(/[\\/]/).filter(Boolean).pop() || '';
  const chatOut = ({ cwd, ...c }) => { const r = c.state === 'waiting' ? client.run(c.key) : null; return { ...c, folder: nameOf(cwd), ...(r && r.live.ask ? { ask: askShort(r.live.ask) } : {}) }; };
  const accountOut = (a) => {
    const m = a.models || {}; const u = a.usage || {}; const options = (m.options || []).filter((o) => !o.disabled).map((o) => ({ id: String(o.value), label: String(o.label || o.value) }));
    return { id: a.id, label: String(a.label || a.name || ''), engine: a.engine, signedIn: !!a.signedIn, ...(a.off ? { off: true } : {}), models: [{ id: '', label: m.defaultLabel ? `Default (${m.defaultLabel})` : 'Default' }, ...options], efforts: ((m.efforts && m.efforts.options) || []).map((e) => e.value),
      limits: (u.windows || []).map((w) => ({ id: (LIMIT.find(([re]) => re.test(w.label)) || [0, String(w.label || '').toLowerCase().replace(/[^a-z0-9]+/g, '-')])[1], label: String(w.label || ''), usedPct: Number.isFinite(w.used) ? w.used : null, resetsAt: Number(w.resetsAt) || 0 })), checkedAt: Number(u.at) || 0 };
  };
  const accounts = () => client.accounts().filter((a) => a.engine === 'claude' || a.engine === 'codex').map(accountOut);
  const list = (from = client.chats()) => from.map(chatOut).sort((a, b) => b.updatedAt - a.updatedAt);
  function folders() { const m = new Map(); for (const c of client.chats().sort((a, b) => b.updatedAt - a.updatedAt)) if (c.cwd && path.isAbsolute(c.cwd) && !m.has(folderId(c.cwd))) m.set(folderId(c.cwd), c.cwd); return m; } // folders of chats, nothing else

  const refFor = (key) => (p) => files.refOf(key, p);
  // the ask of a running reply, made once: it reads the file an edit is about, and a live picture goes out up to five times a second
  const asks = new Map(); // chat key -> { ask, out }
  function askOf(key, ask) {
    if (!ask) { asks.delete(key); return null; } const was = asks.get(key); if (was && was.ask === ask) return was.out;
    const out = askOut(ask, { cwd: (client.chat(key) || {}).cwd, read: files.read }); asks.set(key, { ask, out }); return out;
  }
  function live(key) {
    const r = client.run(key); if (!r) return null; const l = r.live; // never l.thinking
    return { runId: String(l.startedAt), phase: l.ask ? 'waiting' : PHASES.has(l.phase) ? l.phase : 'starting', accountId: r.accountId, account: l.account || '', startedAt: l.startedAt, text: l.text || '', steps: (l.running || []).map((s) => ({ id: s.id ? 't:' + s.id : 's:' + s.at, at: s.at, type: 'step', ...I.stepOf(s.name, s.detail), state: 'running' })), ask: askOf(key, l.ask) };
  }
  const canCompact = (key) => client.engineOf(key) === 'claude' && client.asTyped(key, 'claude');
  function memory(key) { const c = client.memory(key); return c && c.window > 0 ? { usedPct: Math.min(100, Math.round((c.tokens / c.window) * 100)), tokens: c.tokens, window: c.window, compact: canCompact(key) } : null; }
  // what "/" offers for the one who answers next. A path in a description is cut to its last part; GPT's own prompts are left out: only the PC's box can open them up
  const PLACE = /(?:(?<![A-Za-z])[A-Za-z]:[\\/]|\\\\|~[\\/]|(?<![\w/.:])\/(?:[A-Za-z]\/)?(?:Users|home|root|mnt|opt|var|tmp)\/)(?:[^\s"'`<>|]| (?=[^\s\\/:]+[\\/]))*/g; // a space inside a folder's name does not end it
  const oneLine = (t) => String(t || '').replace(PLACE, (p) => p.split(/[\\/]/).filter(Boolean).pop().replace(/^~$/, '')).replace(/\s+/g, ' ').trim().slice(0, 160);
  function commands(key) {
    const engine = client.engineOf(key); const plain = client.asTyped(key, engine); const all = client.commands().filter((c) => c && c.name && (c.engine || 'claude') === engine && c.kind !== 'prompt').map((c) => { const p = present(c); return { name: String(c.name), kind: c.kind === 'skill' ? 'skill' : 'command', text: p.insert, atStart: p.startOnly, desc: oneLine(c.desc) }; });
    return all.filter((c) => plain || !c.atStart).sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'skill' ? -1 : 1)).slice(0, 500);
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
  function upTo(its, end) { let start = end; let bytes = 0; while (start > 0 && end - start < PAGE) { bytes += JSON.stringify(its[start - 1]).length; if (bytes > PAGE_BYTES && start < end) break; start -= 1; } return { items: its.slice(start, end), more: start > 0, before: start < its.length ? its[start].id : '' }; }
  function pageOf(w, before) {
    let end = w.items.length; if (before !== undefined) { end = w.items.findIndex((x) => x.id === before); if (end < 0) throw gone('Open the chat again.'); }
    while (end < PAGE / 2 && w.v.start > 0) { const n = w.items.length; w.raw = [...client.reader.older(w.v), ...w.raw]; shape(w); changed(w); end += w.items.length - n; }
    const p = upTo(w.items, end); return { ...p, more: p.more || w.v.start > 0 };
  }
  const opening = new Map(); // key -> the reading under way
  async function record(key) {
    if (views.has(key)) return views.get(key); if (opening.has(key)) return opening.get(key);
    const p = (async () => { const v = await client.reader.open(key); if (!v) throw gone('That chat is not in the list any more.'); const w = { v, raw: v.items, items: [], sent: new Map(), who: new Set(), last: '', todo: I.createTodo() }; w.todo.add(v.items); if (w.todo.partial() && v.start) { w.todo = I.createTodo(); w.todo.add(await client.reader.all(key)); } delete v.items; shape(w); changed(w); views.set(key, w); return w; })().finally(() => opening.delete(key));
    opening.set(key, p); return p;
  }
  return {
    canCompact, commands, memory, chatOut, accounts, list, folders, folderId, live, queue, views,
    // The page of a chat; `who` follows it from exactly here on. look(): sends the others what this reading found first.
    async open(key, who, look) {
      const w = await record(key); w.who.add(who); look(key); if (views.get(key) !== w) return this.open(key, who, look);
      const chat = client.chat(key); if (!chat) throw gone('That chat is not in the list any more.');
      return { chat: chatOut(chat), ...pageOf(w), live: live(key), queue: queue(key), background: client.background(key), memory: memory(key), todo: w.todo.out() };
    },
    more(key, who, before) { const w = views.get(key); if (!w || !w.who.has(who)) throw gone('Open the chat first.'); return pageOf(w, String(before)); },
    leave(who, but) { for (const [k, w] of views) if (k !== but && w.who.delete(who) && !w.who.size) views.delete(k); },
    // what is new in a chat somebody has open: { upsert } or { reset: true }
    look(key) {
      const w = views.get(key); if (!w) return { upsert: [] }; const raw = client.reader.newer(w.v); if (!raw) { views.delete(key); return { reset: true, who: w.who }; }
      const r = client.run(key); const sig = JSON.stringify([marks.of(key), client.background(key).map((t) => t.id + t.state), r ? [(r.live.running || []).map((x) => x.id), r.live.ask && r.live.ask.id] : null]); if (!raw.length && sig === w.last) return { upsert: [], who: w.who };
      w.last = sig; if (raw.length) { w.raw = [...w.raw, ...raw]; w.todo.add(raw); } shape(w); return { upsert: changed(w), who: w.who };
    },
    // one helper agent: a task in the background as the host knows it, or one from the chat's history (then its step says how it ended)
    async helper(key, id, before) {
      const raw = await client.helper(key, id); const t = client.background(key).find((x) => x.id === id); if (!raw && !t) throw gone('Nothing of that helper is on this PC.');
      const w = views.get(key); const step = t ? null : (w ? w.items : I.fromHistory(await client.reader.all(key), { key })).find((x) => x.helper === id);
      const state = t ? t.state : step ? (step.state === 'interrupted' ? 'stopped' : step.state) : 'unknown'; const its = I.fromHistory(raw || [], { key: id, live: state === 'running' ? { startedAt: 1 } : null });
      const end = before === undefined ? its.length : its.findIndex((x) => x.id === before); if (end < 0) throw gone('Open the helper again.');
      return { ...(t || { id, type: 'local_agent', title: step ? step.detail : '' }), state, ...upTo(its, end) };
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
