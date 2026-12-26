// STAND-IN for src/mobile/ (docs/mobile-protocol.md, section 7), which another worker writes: the smallest version with the same functions, so that the
// gateway runs until then. To swap: in chats.js and index.js require ../../src/mobile/items and ../../src/mobile/files instead, then delete this file.
// shortcut: a finished step is 'unknown' and has no output, and a visual shows as a plain file; the real ones read the tools' results and check visuals.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// your words and the files under them (the hub's promptOf writes the paths into the message): a path never goes to the phone
const ATTACHED = /(?:^|\n\n)Attached files? \(open from these paths\):\n((?:- [^\n]+(?:\n|$))+)\s*$/;
function splitAttached(text) { const t = String(text || '').replace(/\r\n/g, '\n'); const m = ATTACHED.exec(t); return m ? { text: t.slice(0, m.index).trim(), paths: m[1].trim().split('\n').map((l) => l.slice(2).trim()) } : { text: t, paths: [] }; }

const KINDS = [[/^(Read|Read chat|List chats)$/, 'read'], [/^(Edit|MultiEdit|Write|NotebookEdit|apply_patch)$/, 'edit'], [/^(Grep|Glob|LS|Search chats)$/, 'search'], [/^(WebFetch|WebSearch|Web search|web search)$/, 'web'], [/^(Bash|PowerShell|Shell|shell|exec_command)$/, 'shell'], [/^(Agent|Task|SendMessage)$/, 'agent'], [/browser_|^(Open page|Read page|Click|Type|Scroll|Screenshot)$/, 'browser']];
const stepOf = (name, input) => ({ kind: (KINDS.find(([re]) => re.test(name)) || [0, 'other'])[1], name: String(name || ''), detail: typeof input === 'string' ? input : String((input && (input.command || input.file_path || input.pattern || input.url || input.query || input.description)) || '').slice(0, 200) });

function fromHistory(raw, { key, fileId, live }) { // fileId(path) -> FileRef; live: the hub's own record of the reply that runs, or null
  const out = []; const seen = new Map(); let at = 0; let asked = null;
  const idFor = (r) => { if (r.uid) return String(r.uid); const h = crypto.createHash('sha1').update([key, r.src || '', r.role, r.ts || '', r.name || '', r.text || '', JSON.stringify(r.questions || r.files || r.pairs || '')].join('\n')).digest('hex').slice(0, 20); const n = (seen.get(h) || 0) + 1; seen.set(h, n); return 'h:' + h + (n > 1 ? '.' + n : ''); };
  for (const r of raw) {
    at = Date.parse(r.ts || '') || at; const base = (type) => ({ id: (r.role === 'tool' || r.role === 'relay') && r.id ? 't:' + r.id : idFor(r), at, type });
    if (r.role === 'user') { const s = splitAttached(r.text); out.push({ ...base('user'), text: s.text, files: s.paths.map(fileId) }); }
    else if (r.role === 'assistant') out.push({ ...base('assistant'), text: r.text });
    else if (r.role === 'tool') out.push({ ...base('step'), ...stepOf(r.name, r.detail || ''), state: live && (live.running || []).some((x) => x.id === r.id) ? 'running' : 'unknown' });
    else if (r.role === 'relay') out.push({ ...base('step'), kind: 'agent', name: r.kind === 'start' ? 'Start chat' : 'Message to chat', detail: String(r.to || r.text || '').slice(0, 200), state: 'unknown' });
    else if (r.role === 'plan') out.push({ ...base('plan'), text: r.text, state: live && live.ask && live.ask.kind === 'plan' ? 'open' : 'unknown' });
    else if (r.role === 'ask') { asked = { ...base('question'), questions: r.questions.map((q) => ({ question: q.question, header: q.header, multi: !!q.multi, options: q.options.map((o) => (typeof o === 'string' ? { label: o, description: '' } : o)) })) }; out.push(asked); }
    else if (r.role === 'answered') { if (asked) asked.answers = Object.fromEntries(r.pairs || []); asked = null; }
    else if (r.role === 'files') out.push({ ...base('files'), files: r.files.map(fileId), caption: r.caption || '' });
    else if (r.role === 'note') out.push({ ...base('note'), text: r.text });
    else if (r.role === 'stopped') out.push({ ...base('note'), text: 'Stopped' });
  }
  return out;
}

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', html: 'text/html', htm: 'text/html', pdf: 'application/pdf', json: 'application/json', md: 'text/markdown', csv: 'text/csv', txt: 'text/plain', log: 'text/plain', js: 'text/plain', ts: 'text/plain', py: 'text/plain', css: 'text/plain', mp4: 'video/mp4', zip: 'application/zip', apk: 'application/vnd.android.package-archive' };
const kindOf = (name, mime) => (/\.tmviz\.json$/i.test(name) ? 'visual' : mime === 'image/svg+xml' ? 'svg' : mime.startsWith('image/') ? 'image' : mime === 'text/html' ? 'html' : mime === 'application/pdf' ? 'pdf' : /^text\/|json$/.test(mime) ? 'text' : 'other');
function create({ secret }) {
  const idOf = (key, p) => 'f:' + crypto.createHmac('sha256', secret).update(key + '\n' + p).digest('base64url').slice(0, 27);
  function refOf(key, p) {
    const name = path.basename(String(p).replace(/\\/g, '/')).replace(/^\d{13}-[0-9a-f]{12}-/, '') || 'file'; const mime = MIME[path.extname(name).slice(1).toLowerCase()] || 'application/octet-stream'; let size = 0; let missing = false;
    if (/^[\\/]{2}/.test(p)) missing = true; else try { const st = fs.statSync(p); size = st.size; missing = !st.isFile(); } catch { missing = true; } // never ask for a file on another computer: Windows would send it the sign-in
    return { id: idOf(key, p), name, mime, size: missing ? 0 : size, kind: kindOf(name, mime), ...(missing ? { missing: true } : {}) };
  }
  const paths = (raw) => raw.flatMap((r) => (r.role === 'files' ? r.files : r.role === 'user' ? splitAttached(r.text).paths : []));
  return { idOf, refOf,
    resolve(key, fileId, raw) { const p = paths(raw).find((x) => idOf(key, x) === fileId); return p ? { path: p, ref: refOf(key, p) } : null; },
    artifacts(key, title, raw) { const m = new Map(); for (const r of raw) if (r.role === 'files') for (const p of r.files) { const file = refOf(key, p); m.delete(file.id); m.set(file.id, { id: 'a:' + file.id, key, chatTitle: title, file, title: file.name, summary: r.caption || '', at: Date.parse(r.ts || '') || 0 }); } return [...m.values()]; } };
}
module.exports = { items: { fromHistory, stepOf, splitAttached }, files: { create } };
