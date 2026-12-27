// The files a chat showed, for the phone (Dec 27, 2026; docs/mobile-protocol.md, section 5). The phone never sees a path and never sends one: it gets an
// id that means "this file of this chat", and the id is looked for among that chat's own files. Every path here was written by a model, which may
// have been talked into it, so it is looked at as words first: only asking for \\server\share\x already sends that server the Windows sign-in.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const visual = require('./visual');

const WIN = process.platform === 'win32';
const MAX_BYTES = 50 * 1024 * 1024;
const DEVICE = /^(con|prn|aux|nul|conin\$|conout\$|clock\$|(com|lpt)[0-9\u00b9\u00b2\u00b3])\s*(\.|$)/i;
// A plain path of a file on this computer, tidied up, or ''. Refused: relative ones, network paths and \\?\ or \\.\ ones, a second stream
// (a.txt:hidden), device names (NUL, COM1.txt), and names with a dot or space at the end, which Windows quietly reads as another name.
function plain(p, win = WIN) {
  if (typeof p !== 'string' || !p || p.length > 4096 || /[\u0000-\u001f]/.test(p)) return '';
  if (!win) { const s = path.posix.normalize(p); return p[0] === '/' && !p.startsWith('//') && !/^\/(proc|dev|sys)(\/|$)/.test(s) ? s : ''; }
  if (!/^[A-Za-z]:[\\/]/.test(p) || /[:*?"<>|]/.test(p.slice(2))) return '';
  const s = path.win32.normalize(p); return s.slice(3).split('\\').some((x) => /[. ]$/.test(x) || DEVICE.test(x)) ? '' : s;
}
// Logins, keys and the app's own records: never, whatever chat showed them.
const SECRET_NAME = /^(\.credentials.*|credentials(\.json)?|\.?claude\.json.*|auth\.json|oauth_creds\.json|devices\.json|prefs\.json|mobile-.*\.jsonl?|byok-key|cookies(\.\w+|-journal)?|login data.*|web data|\.?_?netrc|\.npmrc|\.pypirc|\.pgpass|\.git-credentials|id_(rsa|dsa|ecdsa|ed25519).*|.*\.(pem|key|p12|pfx|jks|keystore|kdbx|ppk))$/i;
const ENV_FILE = /^\.env(\.(?!example$|sample$|template$).*)?$/i;
const SECRET_DIR = /[\\/]\.(tasmeer-android|ssh|gnupg|aws|azure|kube|docker)[\\/]/i;
const inside = (dir, p) => { if (!dir) return ''; const a = dir.replace(/[\\/]+$/, '') + path.sep; const same = WIN ? p.toLowerCase().startsWith(a.toLowerCase()) : p.startsWith(a); return same ? p.slice(a.length) : ''; };
function secret(p, { dataDir = '', home = os.homedir() } = {}) {
  const name = path.basename(p).replace(/(\.(tmp|bak|old|orig|\d+)|~)+$/i, '');
  if (SECRET_NAME.test(name) || ENV_FILE.test(name) || SECRET_DIR.test(p)) return true;
  // the app's data folder holds the accounts' logins; what you attached lies there too, in a folder of its own
  for (const d of [dataDir, path.join(home, 'AppData', 'Roaming', 'Tasmeer Multi')]) { const r = inside(d, p); if (r && !/^attachments[\\/][^\\/]+$/i.test(r)) return true; }
  // Claude Code's, Codex's and Gemini's own folder: logins, settings, chats, logs and copies of files; only a plan or a skill (.md) is no secret. (A project's .claude, where worktrees are, is not this one.)
  return ['.claude', '.codex', '.gemini'].some((d) => { const r = inside(path.join(home, d), p); return !!r && !/\.md$/i.test(r); });
}
// The real file behind a path: { path, size } or null. Links are followed here one by one, so that where each one leads is looked at before anything goes there.
function real(p, opts) {
  try {
    let want = plain(p); if (!want) return null;
    for (let hops = 0; hops < 20; hops += 1) {
      const { root } = path.parse(want); const parts = want.slice(root.length).split(path.sep).filter(Boolean); let at = root; let next = '';
      for (let i = 0; i < parts.length && !next; i += 1) {
        const here = path.join(at, parts[i]);
        if (!fs.lstatSync(here).isSymbolicLink()) { at = here; continue; }
        const to = fs.readlinkSync(here).replace(/^\\\\\?\\(?=[A-Za-z]:)/, ''); next = plain(path.resolve(at, to, ...parts.slice(i + 1))); if (!next) return null;
      }
      if (next) { want = next; continue; }
      const whole = fs.realpathSync.native(at); if (!plain(whole) || secret(whole, opts)) return null; // the long name of a short one (AUTH~1.JSO), and a drive letter that is a network folder
      const st = fs.statSync(whole); return st.isFile() ? { path: whole, size: st.size } : null;
    }
  } catch { /* gone, or not ours to read */ }
  return null;
}
function readText(p, max, opts) {
  const f = real(p, opts); if (!f || f.size > max) return null;
  try { return fs.readFileSync(f.path, 'utf8'); } catch { return null; }
}
// A chart a chat showed, checked: { visual } | { error, summary }
function visualOf(p, opts) { const t = readText(p, visual.MAX.bytes, opts); return t === null ? { error: 'the file is gone or too large', summary: '' } : visual.parse(t); }

const TEXT = 'text/plain';
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', html: 'text/html', htm: 'text/html', pdf: 'application/pdf', json: 'application/json', md: 'text/markdown', csv: 'text/csv',
  mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', zip: 'application/zip', apk: 'application/vnd.android.package-archive', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ...Object.fromEntries('txt log js cjs mjs ts tsx jsx py css xml yml yaml toml ini sh ps1 bat cmd c h cpp cs java kt kts gradle go rs rb php sql diff patch'.split(' ').map((x) => [x, TEXT])) };
const isVisual = (p) => /\.tmviz\.json$/i.test(String(p));
const kindOf = (name, mime) => (isVisual(name) ? 'visual' : mime === 'image/svg+xml' ? 'svg' : mime.startsWith('image/') ? 'image' : mime === 'text/html' ? 'html' : mime === 'application/pdf' ? 'pdf' : /^text\/|\/json$/.test(mime) ? 'text' : 'other');
function nameOf(p) {
  const n = String(p).split(/[\\/]/).pop().replace(/^\d{13}-[0-9a-f]{12}-/, ''); // the app's own mark in front of an attachment's name
  return n.replace(/[\u0000-\u001f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').slice(-200) || 'file';
}
// your words and the files under them (the hub's promptOf writes their paths into the message). Only for messages from before there was a phone: attached.js
const ATTACHED = /(?:^|\n\n)Attached files? \(open from these paths\):\n((?:- [^\n]+(?:\n|$))+)\s*$/;
function splitAttached(text) {
  const t = String(text || '').replace(/\r\n/g, '\n'); const m = ATTACHED.exec(t);
  return m ? { text: t.slice(0, m.index).trim(), paths: m[1].trim().split('\n').map((l) => l.slice(2).trim()) } : { text: t, paths: [] };
}
// r.attached: what the host knows it attached itself (attached.js). Never the words of the message: a phone can write any.
const pathsOf = (raw) => (raw || []).flatMap((r) => (!r ? [] : r.role === 'files' ? r.files || [] : r.role === 'user' && r.attached ? r.attached.paths : []));

// secret: the host's own random key; dataDir: the app's data folder, of which only the attachments may be served
function create({ secret: key0, dataDir = '' }) {
  if (!key0 || key0.length < 16) throw new Error('files.create needs a secret'); // without one anybody could make the ids
  let own = dataDir; try { own = dataDir && fs.realpathSync.native(dataDir); } catch { /* not there yet */ } const opts = { dataDir: own };
  const idOf = (key, p) => 'f:' + crypto.createHmac('sha256', key0).update(key + '\n' + (WIN ? String(p).replace(/\//g, '\\').toLowerCase() : String(p))).digest('base64url').slice(0, 27);
  function refOf(key, p) { // missing: it is gone, or it is one the phone may not have
    const name = nameOf(p); const mime = MIME[path.extname(name).slice(1).toLowerCase()] || 'application/octet-stream'; const f = real(p, opts);
    return { id: idOf(key, p), name, mime, size: f ? f.size : 0, kind: kindOf(name, mime), ...(f ? {} : { missing: true }) };
  }
  return { idOf, refOf, read: (p, max) => readText(p, max, opts), // a file's words, by the same rules as for sending it
    resolve(key, fileId, raw) {
      const p = pathsOf(raw).find((x) => idOf(key, x) === fileId); const f = p === undefined ? null : real(p, opts);
      return f && f.size <= MAX_BYTES ? { path: f.path, ref: refOf(key, p) } : null;
    },
    artifacts(key, title, raw) { // each file once, as it was shown last, newest first
      const m = new Map();
      for (const r of raw || []) if (r && r.role === 'files') for (const p of r.files || []) {
        const file = refOf(key, p); const v = isVisual(p) ? visualOf(p, opts) : null; const caption = String(r.caption || '');
        m.delete(file.id); m.set(file.id, { id: 'a:' + file.id, key, chatTitle: title, file, title: (v && v.visual && v.visual.title) || file.name, summary: (v && (v.visual ? v.visual.summary : v.summary)) || caption, at: Date.parse(r.ts || '') || 0 });
      }
      return [...m.values()].reverse();
    } };
}
module.exports = { create, splitAttached, isVisual, visualOf, MAX_BYTES, plain, secret, real };
