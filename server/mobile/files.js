// Files in and out of the mobile gateway (Dec 26, 2026; docs/mobile-protocol.md, section 5). A phone names a file by its id, gets a ticket for it over
// the socket and fetches it with that: the address holds no path and stops working after a minute, or when the phone is removed.
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { CallError, bad, gone } = require('./errors');

const FILE_MAX = 50 * 1024 * 1024; const UP_MAX = 25 * 1024 * 1024; const TICKET_MS = 60e3; const KEEP_UP_MS = 24 * 3600e3; const UPS_PER_PHONE = 40;
// Never, whatever a chat showed: sign-ins, keys, and what this app and the CLIs keep for themselves.
const SECRET = /^(\.credentials.*|\.?claude\.json.*|auth\.json|byok-key|\.env.*|\.netrc|_netrc|\.npmrc|\.pypirc|\.git-credentials|id_(rsa|dsa|ecdsa|ed25519).*|.*\.(pem|key|pfx|p12|ppk|kdbx|keystore|jks)|credentials|login data.*|cookies.*)$/i;
const inside = (p, dir) => { const r = path.relative(dir, p); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };

function createFiles({ dataDir, alive, now = Date.now }) { // alive(deviceId): is this phone still paired?
  const real = (p) => { try { return fs.realpathSync.native(p); } catch { return p; } };
  const own = [dataDir, path.join(os.homedir(), '.claude'), path.join(os.homedir(), '.codex'), path.join(os.homedir(), '.ssh'), path.join(os.homedir(), '.aws'), path.join(os.homedir(), '.gnupg')].map(real);
  const uploadsDir = path.join(dataDir, 'attachments'); // the one folder of the app's own that a chat may show again
  // the real file behind a path, or null when it is not one to give away
  function servable(p) {
    if (typeof p !== 'string' || !path.isAbsolute(p) || /^[\\/]{2}/.test(p) || (process.platform === 'win32' && p.indexOf(':', 2) >= 0)) return null; // no network share, no "\\?\", no hidden stream of a file
    let r; let st; try { r = fs.realpathSync.native(p); st = fs.statSync(r); } catch { return null; }
    if (!st.isFile() || st.size > FILE_MAX || /^[\\/]{2}/.test(r) || SECRET.test(path.basename(r)) || SECRET.test(path.basename(p))) return null;
    if (own.some((d) => inside(r, d)) && !inside(r, real(uploadsDir))) return null;
    return r;
  }
  const tickets = new Map(); const uploads = new Map(); const moving = new Set(); // moving: { device, end } what is being sent or taken right now
  const sweep = () => { for (const [k, t] of tickets) if (t.until < now()) tickets.delete(k); for (const [k, u] of uploads) if (u.at + KEEP_UP_MS < now()) { uploads.delete(k); fs.unlink(u.path, () => {}); } };
  const give = (t) => { sweep(); const id = crypto.randomBytes(32).toString('base64url'); tickets.set(id, { ...t, until: now() + TICKET_MS }); return id; };
  function take(id, kind) { const t = tickets.get(id); if (!t || t.kind !== kind || t.until < now() || !alive(t.device)) return null; return t; }

  const answer = (res, code, obj, headers = {}) => { const b = Buffer.from(obj ? JSON.stringify(obj) : ''); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': b.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers }); res.end(b); };
  function send(req, res, id) {
    const t = take(id, 'file'); const p = t && servable(t.path); if (!p) { answer(res, 404); return; }
    let fd; let st; try { fd = fs.openSync(p, 'r'); st = fs.fstatSync(fd); } catch { if (fd !== undefined) fs.closeSync(fd); answer(res, 404); return; }
    if (!st.isFile() || st.size > FILE_MAX) { fs.closeSync(fd); answer(res, 404); return; }
    let start = 0; let end = st.size - 1; let code = 200; const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range); if (m && (m[1] || m[2])) { if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])); } else start = Math.max(0, st.size - Number(m[2])); }
      if (!m || !(m[1] || m[2]) || start > end) { fs.closeSync(fd); answer(res, 416, null, { 'Content-Range': `bytes */${st.size}` }); return; } code = 206;
    }
    res.writeHead(code, { 'Content-Type': t.mime, 'Content-Length': Math.max(0, end - start + 1), 'Accept-Ranges': 'bytes', ...(code === 206 ? { 'Content-Range': `bytes ${start}-${end}/${st.size}` } : {}), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(t.name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16)) });
    if (!st.size) { fs.closeSync(fd); res.end(); return; }
    const from = fs.createReadStream(null, { fd, start, end }); const job = { device: t.device, end: () => { from.destroy(); res.destroy(); } }; moving.add(job); from.on('error', job.end); res.on('close', () => { moving.delete(job); from.destroy(); }); from.pipe(res);
  }
  function receive(req, res, id) {
    const t = take(id, 'upload'); if (!t) { answer(res, 404, null, { Connection: 'close' }); return; } tickets.delete(id); // once
    if (Number(req.headers['content-length']) > t.size) { answer(res, 413, { error: 'too-big' }, { Connection: 'close' }); return; }
    fs.mkdirSync(uploadsDir, { recursive: true });
    const p = path.join(uploadsDir, now() + '-' + crypto.randomBytes(6).toString('hex') + '-' + t.name); const to = fs.createWriteStream(p, { flags: 'wx' }); let got = 0; let over = false;
    const job = { device: t.device, end: () => fail(0) }; moving.add(job);
    const fail = (code) => { if (over) return; over = true; moving.delete(job); req.unpipe(to); to.destroy(); to.once('close', () => fs.unlink(p, () => {})); if (code) answer(res, code, code === 413 ? { error: 'too-big' } : { error: 'failed' }, { Connection: 'close' }); else res.destroy(); };
    req.on('data', (d) => { got += d.length; if (got > t.size) fail(413); }); req.on('error', () => fail(0)); req.on('close', () => { if (!req.complete) fail(0); }); to.on('error', () => fail(500));
    to.on('finish', () => { if (over) return; over = true; moving.delete(job); const uid = crypto.randomBytes(16).toString('base64url'); uploads.set(uid, { device: t.device, path: p, at: now() }); answer(res, 200, { id: uid }); }); req.pipe(to);
  }
  return {
    servable, send, receive,
    fileTicket(device, found) { if (!found || !servable(found.path)) throw gone('That file is not there any more, or it cannot be sent.'); return { path: '/m/file/' + give({ kind: 'file', device, path: found.path, name: found.ref.name, mime: found.ref.mime }), name: found.ref.name, mime: found.ref.mime, size: found.ref.size }; },
    uploadTicket(device, { name, size } = {}) {
      if (typeof name !== 'string' || !name.trim() || name.length > 300 || !Number.isSafeInteger(size) || size < 0) throw bad('A name and a size are needed.'); if (size > UP_MAX) throw new CallError('too-big', 'At most 25 MB each.');
      sweep(); if ([...uploads.values(), ...tickets.values()].filter((x) => x.device === device && x.kind !== 'file').length >= UPS_PER_PHONE) throw new CallError('rate', 'Too many files waiting to be sent.');
      const safe = name.split(/[\\/]/).pop().replace(/[^\p{L}\p{N}_.\- ()]/gu, '_').replace(/^\.+/, '_').slice(-80).replace(/[. ]+$/, '') || 'file'; return { path: '/m/upload/' + give({ kind: 'upload', device, name: safe, size }) };
    },
    // the uploads a message names -> their paths; they stay until the message has gone (used), so that asking again works
    pathsOf(device, ids) { if (ids === undefined || ids === null) return []; if (!Array.isArray(ids) || ids.length > 10) throw bad('At most 10 files per message.'); return [...new Set(ids)].map((id) => { const u = typeof id === 'string' ? uploads.get(id) : null; if (!u || u.device !== device) throw gone('An attached file is not here any more: add it again.'); return u.path; }); },
    used(ids) { for (const id of ids || []) uploads.delete(id); },
    drop(device) { for (const [k, t] of tickets) if (t.device === device) tickets.delete(k); for (const j of [...moving]) if (j.device === device) j.end(); },
    close() { tickets.clear(); for (const j of [...moving]) j.end(); },
    answer,
  };
}
module.exports = { createFiles };
