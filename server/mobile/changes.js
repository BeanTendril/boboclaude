// What changed in a chat's files, for the phone (Dec 27, 2026; docs/mobile-protocol.md, "Changes"). Read only. A file is named by an id made here from
// the chat's own list, so no path comes from the phone; logins, keys and whatever leads out of the project are named but never shown.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { real, secret } = require('../../src/mobile/files');
const { CallError, bad, gone } = require('./errors');

const VIEWS = ['uncommitted', 'branch', 'last']; const LINES = 4000; const BYTES = 512 * 1024; const WIDE = 2000;

function createChanges({ client, dataDir, secret: key0 }) {
  let own = dataDir; try { own = fs.realpathSync.native(dataDir); } catch { /* not there yet */ } const opts = { dataDir: own };
  const idOf = (key, view, rel) => 'c:' + crypto.createHmac('sha256', key0).update(['change', key, view, rel].join('\n')).digest('base64url').slice(0, 27);
  function hidden(top, f) { // also when it only had such a name before, or a link leads to it from elsewhere
    if ([f.path, f.oldPath].some((x) => x && secret(path.join(top, x), opts))) return true; const abs = path.join(top, f.path);
    try { if (fs.lstatSync(abs).isDirectory()) return false; } catch { return false; } // gone: only its name counts
    const r = real(abs, opts); let root = top; try { root = fs.realpathSync.native(top); } catch { /* as it is */ } const rel = r && path.relative(root, r.path); return !r || !rel || rel.split(path.sep)[0] === '..' || path.isAbsolute(rel);
  }
  const under = new Map(); // key and view -> the reading under way: two phones, or one that asks twice, start git once
  function read(key, view) {
    if (!VIEWS.includes(view)) throw bad('view is uncommitted, branch or last.'); const k = key + '\n' + view; let p = under.get(k);
    if (!p) { p = Promise.resolve(client.changes(key, view)).finally(() => under.delete(k)); under.set(k, p); } return p;
  }
  return {
    async list(key, view = 'uncommitted') {
      const r = await read(key, view); if (!r) throw gone('That chat is not in the list any more.'); if (!r.ok) return { state: r.state, message: r.state === 'error' ? 'Git could not read the changes on the PC.' : r.message, view, files: [], add: 0, del: 0, more: 0 };
      const { top } = r.repo; const stats = r.stats || { add: 0, del: 0 };
      const files = r.files.map((f) => ({ id: idOf(key, view, f.path), path: f.path, status: f.status, add: f.add, del: f.del, ...(f.oldPath && f.oldPath !== f.path ? { from: f.oldPath } : {}), ...(f.binary ? { binary: true } : {}), ...(hidden(top, f) ? { hidden: true } : {}) }));
      return { state: 'ok', view, branch: r.repo.branch || '', files, add: stats.add, del: stats.del, more: (r.truncatedFiles || 0) + (r.moreUntracked || 0) };
    },
    async file(key, view = 'uncommitted', id) {
      const l = await read(key, view); const f = l && l.ok && typeof id === 'string' ? l.files.find((x) => idOf(key, view, x.path) === id) : null; if (!f) throw gone('That file is not among the changes any more.');
      if (hidden(l.repo.top, f)) throw new CallError('not-allowed', 'A login, a key or a file outside the project is not shown on the phone.');
      const r = await client.changedFile(key, view, f.path, f.oldPath); if (!r || !r.ok) throw gone('That file could not be read.'); let left = LINES; let bytes = BYTES; let missing = Math.max(0, (r.file.lineCount || 0) - (r.file.hunks || []).reduce((n, h) => n + h.lines.length, 0)); let cut = false; const hunks = [];
      for (const h of r.file.hunks || []) { const lines = []; for (const [t, a, b, x] of h.lines) { if (left <= 0 || bytes <= 0) { missing += 1; continue; } const s = String(x); if (s.length > WIDE) cut = true; lines.push([t, a, b, s.slice(0, WIDE)]); left -= 1; bytes -= Math.min(s.length, WIDE) + 20; } if (lines.length) hunks.push({ lines }); }
      return { id, path: f.path, status: f.status, add: f.add, del: f.del, ...(f.oldPath && f.oldPath !== f.path ? { from: f.oldPath } : {}), ...(r.file.binary ? { binary: true } : {}), hunks, missing, ...(cut || r.file.note ? { cut: true } : {}), ...(r.file.note ? { note: r.file.note } : {}) };
    },
  };
}
module.exports = { createChanges };
