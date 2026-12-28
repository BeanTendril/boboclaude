// Which files the app itself attached to a message (Dec 27, 2026; docs/mobile-protocol.md, section 5). Their paths stand in the message as words, for
// Claude; but a phone can write the same words, so for the phone words alone never are a file. This is the hub's own record, made when it attaches:
// <data folder>/mobile-attached.jsonl, first { since }, then one line per message: { h: hash of the message, n: length of the list at its end, at }.
// What was written before `since`, when no phone could write here yet, is read by its words. A lost or broken record means fewer files, never more.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { splitAttached } = require('./files');

const norm = (t) => String(t || '').replace(/\r\n/g, '\n').trim();
const hash = (t) => crypto.createHash('sha256').update(norm(t).replace(/\s+/g, ' ')).digest('base64url'); // Claude Code writes a /command down with other spaces
const LIST = /^\n\nAttached files? \(open from these paths\):\n/;

function createAttached({ root, log = () => {} }) { // root(): the data folder, known only once the hub is made
  let since = 0; let all = null; let on = false; const file = () => path.join(root(), 'mobile-attached.jsonl');
  function load() {
    if (all) return; all = new Map(); let text; try { text = fs.readFileSync(file(), 'utf8'); } catch (e) { on = e.code !== 'ENOENT'; return; } on = true;
    for (const [i, l] of text.split('\n').entries()) { try { const r = JSON.parse(l); if (i === 0) { if (Number.isFinite(r.since)) since = r.since; } else if (r.h && !all.has(r.h)) all.set(r.h, r); } catch { /* cut off when the PC went down */ } }
  }
  const line = (o) => fs.appendFileSync(file(), JSON.stringify(o) + '\n', { mode: 0o600 });
  return {
    // The gateway starts. The first time ever, all that is written already is from this PC; when there are signs of an earlier time, nobody can say.
    begin() { load(); if (on) return; const before = ['devices.json', 'mobile-ids.json', 'mobile-sends.json', 'mobile-marks.json'].some((f) => fs.existsSync(path.join(root(), f))); const at = before ? 0 : Date.now(); line({ since: at }); since = at; on = true; },
    // The app attached files: `n` is how long the list at the end of the message is. Without a phone nothing is kept.
    add(text, n) { load(); if (!on) return; const r = { h: hash(text), n, at: Date.now() }; if (all.has(r.h)) return; all.set(r.h, r); try { line(r); } catch (e) { log('mobile-attached.jsonl not saved: ' + e.message); } },
    has(text) { load(); return all.has(hash(text)); },
    // a message as it stands in the chat -> { text, paths }; at: when it was written there
    of(text, at) {
      load(); if (at > 0 && at < since) return splitAttached(text);
      const t = norm(text); const r = all.get(hash(t)); const tail = r && at >= r.at - 5000 ? t.slice(-r.n) : '';
      return LIST.test(tail) ? { text: t.slice(0, -r.n), paths: tail.replace(LIST, '').split('\n').map((l) => l.slice(2)) } : { text: String(text || ''), paths: [] };
    },
  };
}
module.exports = { createAttached };
