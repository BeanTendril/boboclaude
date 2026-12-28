// Working together (Dec 28, 2026; docs/guests.md): who was invited to which folder of this PC, and what they may spend. A guest is not a
// paired phone (server/auth.js): a phone may do all its owner may, a guest only what server/mobile/guests.js lists, in one folder.
// Kept in <data folder>/guests.json; of links and guests' keys only the hash.
const crypto = require('crypto');
const os = require('os');
const path = require('path');
const { readJson, writePrivate } = require('../server/auth');

const DAY = 24 * 3600e3; const MAX_WAITING = 5;
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const cleanName = (s) => String(s || '').replace(/[\s\p{Cc}\p{Bidi_Control}"()[\]]+/gu, ' ').trim().slice(0, 30);
const norm = (p) => { const r = path.resolve(String(p)); return process.platform === 'win32' ? r.toLowerCase() : r; };
// is this folder the shared one, or inside it (a worktree of it)?
const within = (cwd, root) => { if (!cwd) return false; const r = path.relative(norm(root), norm(cwd)); return r === '' || (r.split(path.sep)[0] !== '..' && !path.isAbsolute(r)); };
const month = (t) => new Date(t).toISOString().slice(0, 7);

// accounts(): the hub's account records, asked late. Only an Anthropic key account may pay for guests: the plans' terms do not let
// somebody else use a login, and only for these does Claude Code say what a reply cost.
function create({ dataDir, accounts = () => [], ready = () => true, now = Date.now, changed = () => {} }) {
  const file = path.join(dataDir, 'guests.json');
  const read = () => { const s = readJson(file, {}); const l = (x) => (Array.isArray(x) ? x : []); return { ...s, limit: Number.isFinite(s.limit) ? s.limit : 5, invites: l(s.invites).filter((i) => i.until > now()), guests: l(s.guests).filter((g) => !g.pending || g.until > now()), joined: l(s.joined) }; };
  const write = (s) => { writePrivate(file, s); changed(); };
  const canPay = (a) => !!(a && a.engine === 'claude' && a.byok && a.byok.provider === 'anthropic' && !a.off);
  const payer = () => { const s = read(); const a = accounts().find((x) => x.id === s.account); return canPay(a) && ready(a) ? a : null; };
  const spent = (s) => (s.month === month(now()) ? Number(s.spent) || 0 : 0);
  const room = () => { const s = read(); return Math.max(0, s.limit - spent(s)); };
  const api = {
    within, payer, room,
    status() {
      const s = read();
      return { account: s.account || '', limit: s.limit, spent: spent(s), accounts: accounts().filter(canPay).map((a) => ({ id: a.id, name: a.name || 'API key' })),
        guests: s.guests.map(({ id, name, cwd, pending, lastSeen }) => ({ id, name, cwd, pending: !!pending, lastSeen: lastSeen || 0 })), links: s.invites.length, joined: s.joined };
    },
    setup({ account, limit } = {}) {
      const a = accounts().find((x) => x.id === account); if (account && !canPay(a)) return { error: 'Guests can only run on an Anthropic API key account.' };
      const n = Number(limit); if (!(n >= 0 && n <= 1000)) return { error: 'The monthly limit is a number of dollars, 0 to 1000.' };
      write({ ...read(), account: account || '', limit: n }); return api.status();
    },
    invite(cwd) {
      const dir = path.resolve(String(cwd || '')); if (!cwd || dir === path.parse(dir).root || within(os.homedir(), dir)) return { error: 'Choose a project folder, not a whole drive or your home folder.' };
      const s = read(); const token = crypto.randomBytes(32).toString('base64url'); write({ ...s, invites: [...s.invites, { hash: sha(token), cwd: dir, until: now() + DAY }].slice(-20) }); return { token };
    },
    join(token, name) {
      const s = read(); const h = sha(token); const i = s.invites.findIndex((x) => same(x.hash, h)); if (i < 0) return { error: 'This link was used already, or it is older than a day. Ask for a new one.' };
      const n = cleanName(name); if (!n) return { error: 'Type your name.' }; if (s.guests.filter((g) => g.pending).length >= MAX_WAITING) return { error: 'Too many people are waiting. Try again later.' };
      const [inv] = s.invites.splice(i, 1); const key = crypto.randomBytes(32).toString('base64url'); const g = { id: crypto.randomBytes(8).toString('hex'), name: n, cwd: inv.cwd, keyHash: sha(key), pending: true, until: now() + DAY };
      write({ ...s, guests: [...s.guests, g] }); return { id: g.id, key };
    },
    // the guest a cookie belongs to, or null: looked up at every call, so a removed one is out at once
    who(id, key) { const g = read().guests.find((x) => x.id === id); return g && same(g.keyHash, sha(key)) ? { id: g.id, name: g.name, cwd: g.cwd, pending: !!g.pending } : null; },
    has: (id) => read().guests.some((g) => g.id === id && !g.pending),
    confirm(id) { const s = read(); const g = s.guests.find((x) => x.id === id); if (g) { delete g.pending; delete g.until; write(s); } return api.status(); },
    remove(id) { const s = read(); write({ ...s, guests: s.guests.filter((g) => g.id !== id) }); return api.status(); },
    noLinks() { write({ ...read(), invites: [] }); return api.status(); },
    seen(id) { const s = read(); const g = s.guests.find((x) => x.id === id); if (g && now() - (g.lastSeen || 0) > 60e3) { g.lastSeen = now(); writePrivate(file, s); } },
    charge(usd) { if (!(usd > 0)) return; const s = read(); write({ ...s, month: month(now()), spent: spent(s) + usd }); },
    // the other way round: PCs this person was invited to, so the window can open them again
    joinedAdd(url) { const s = read(); if (!s.joined.includes(url)) write({ ...s, joined: [...s.joined, url].slice(-20) }); },
    joinedRemove(url) { const s = read(); write({ ...s, joined: s.joined.filter((x) => x !== url) }); return api.status(); },
  };
  return api;
}
// an invite link somebody sent: { page, url } or null. https only, and only the guest page.
function linkOf(text) {
  try { const u = new URL(String(text).trim()); return u.protocol === 'https:' && u.pathname === '/m/g/' && !u.username && !u.search ? { page: u.origin + u.pathname, url: u.href } : null; } catch { return null; }
}
module.exports = { create, within, cleanName, linkOf };
