// Working together (Dec 28, 2026; docs/guests.md): who was invited to which folder of this PC. A guest is not a
// paired phone (server/auth.js): a phone may do all its owner may; a guest only what server/mobile/guests.js lists, in one folder.
// Kept in <data folder>/guests.json; of links and guests' keys only the hash.
const crypto = require('crypto');
const os = require('os');
const path = require('path');
const { readJson, writePrivate } = require('../server/auth');

const HOUR = 3600e3; const DAY = 24 * HOUR; const MAX_WAITING = 5;
const TIMES = [1, 8, 24, 168, 720, 0]; // hours of access the host can choose; 0: no end (Dec 28, 2026)
// What a guest may do besides reading (Dec 28, 2026): everything, until the host switches one off. Kept as the list of what is off, so a guest from before has all of it.
const RIGHTS = [['write', 'Write: chats, projects, to-dos, stop, queue'], ['answer', 'Answer questions, plans and permission requests'], ['pick', 'Choose account, model and effort'], ['mode', 'Give more permissions, up to Bypass'],
  ['files', 'Send files'], ['changes', 'Changes: see, commit, push, pull request, rewind'], ['terminal', 'Use the terminal'], ['organise', 'Rename, archive and fork chats'], ['delete', 'Delete chats for good']];
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const cleanName = (s) => String(s || '').replace(/[\s\p{Cc}\p{Bidi_Control}"()[\]]+/gu, ' ').trim().slice(0, 30);
const norm = (p) => { const r = path.resolve(String(p)); return process.platform === 'win32' ? r.toLowerCase() : r; };
// is this folder the shared one, or inside it (a worktree of it)?
const within = (cwd, root) => { if (!cwd) return false; const r = path.relative(norm(root), norm(cwd)); return r === '' || (r.split(path.sep)[0] !== '..' && !path.isAbsolute(r)); };

// -> { dir } or { error }: what can be shared at all
function shareable(cwd) { const dir = path.resolve(String(cwd || '')); return !cwd || dir === path.parse(dir).root || within(os.homedir(), dir) ? { error: 'Choose a project folder, not a whole drive or your home folder.' } : { dir }; }

function create({ dataDir, now = Date.now, changed = () => {} }) {
  const file = path.join(dataDir, 'guests.json');
  const read = () => { const s = readJson(file, {}); const l = (x) => (Array.isArray(x) ? x : []); return { invites: l(s.invites).filter((i) => i.until > now()), guests: l(s.guests).filter((g) => !g.pending || g.until > now()), joined: l(s.joined).filter((j) => j && j.id && j.key) }; }; // (before 1.4.7 only an address was kept)
  const write = (s) => { writePrivate(file, s); changed(); };
  const api = {
    within,
    status() {
      const s = read();
      return { guests: s.guests.map(({ id, name, cwd, pending, lastSeen, hours, ends, off }) => ({ id, name, cwd, off: off || [], pending: !!pending, lastSeen: lastSeen || 0, hours: hours || 0, ends: ends || 0 })), links: s.invites.length };
    },
    invite(cwd, hours = 0) {
      if (!TIMES.includes(hours)) return { error: 'Choose how long they may come in.' };
      const { dir, error } = shareable(cwd); if (error) return { error };
      const s = read(); const token = crypto.randomBytes(32).toString('base64url'); write({ ...s, invites: [...s.invites, { hash: sha(token), cwd: dir, hours, until: now() + DAY }].slice(-20) }); return { token };
    },
    join(token, name) {
      const s = read(); const h = sha(token); const i = s.invites.findIndex((x) => same(x.hash, h)); if (i < 0) return { error: 'This link was used already, or it is older than a day. Ask for a new one.' };
      const n = cleanName(name); if (!n) return { error: 'Type your name.' }; if (s.guests.filter((g) => g.pending).length >= MAX_WAITING) return { error: 'Too many people are waiting. Try again later.' };
      const [inv] = s.invites.splice(i, 1); const key = crypto.randomBytes(32).toString('base64url'); const g = { id: crypto.randomBytes(8).toString('hex'), name: n, cwd: inv.cwd, hours: inv.hours || 0, keyHash: sha(key), pending: true, until: now() + DAY };
      write({ ...s, guests: [...s.guests, g] }); return { id: g.id, key };
    },
    // the guest a cookie belongs to, or null: looked up at every call, so a removed one is out at once
    who(id, key) { const g = read().guests.find((x) => x.id === id); return g && !(g.ends && g.ends <= now()) && same(g.keyHash, sha(key)) ? { id: g.id, name: g.name, cwd: g.cwd, off: g.off || [], pending: !!g.pending } : null; },
    confirm(id) { const s = read(); const g = s.guests.find((x) => x.id === id); if (g && g.pending) { delete g.pending; delete g.until; if (g.hours) g.ends = now() + g.hours * HOUR; write(s); } return api.status(); }, // the time starts now, not when the link was made
    access(id, hours) { if (!TIMES.includes(hours)) return { error: 'Choose how long they may come in.' }; const s = read(); const g = s.guests.find((x) => x.id === id); if (g) { g.hours = hours; delete g.ends; if (hours && !g.pending) g.ends = now() + hours * HOUR; write(s); } return api.status(); },
    folder(id, cwd) { const { dir, error } = shareable(cwd); if (error) return { error }; const s = read(); const g = s.guests.find((x) => x.id === id); if (g) { g.cwd = dir; write(s); } return api.status(); },
    right(id, name, on) { if (!RIGHTS.some(([n]) => n === name)) return { error: 'There is no such permission.' }; const s = read(); const g = s.guests.find((x) => x.id === id); if (g) { g.off = [...(g.off || []).filter((x) => x !== name), ...(on ? [] : [name])]; write(s); } return api.status(); },
    remove(id) { const s = read(); write({ ...s, guests: s.guests.filter((g) => g.id !== id) }); return api.status(); },
    noLinks() { write({ ...read(), invites: [] }); return api.status(); },
    seen(id) { const s = read(); const g = s.guests.find((x) => x.id === id); if (g && now() - (g.lastSeen || 0) > 60e3) { g.lastSeen = now(); writePrivate(file, s); } },
    // the other way round: PCs this person was invited to, with the key that PC gave (src/remote.js). It never goes to the window.
    joined: () => read().joined,
    joinedAdd(j) { const s = read(); write({ ...s, joined: s.joined.some((x) => x.id === j.id) ? s.joined.map((x) => (x.id === j.id ? j : x)) : [...s.joined, j].slice(-20) }); },
    joinedRemove(id) { const s = read(); write({ ...s, joined: s.joined.filter((x) => x.id !== id) }); },
  };
  return api;
}
// an invite link somebody sent: { page, url } or null. https only, and only the guest page.
function linkOf(text) {
  try { const u = new URL(String(text).trim()); return u.protocol === 'https:' && u.pathname === '/m/g/' && !u.username && !u.search ? { origin: u.origin, token: u.hash.slice(1) } : null; } catch { return null; }
}
module.exports = { RIGHTS, create, within, cleanName, linkOf };
