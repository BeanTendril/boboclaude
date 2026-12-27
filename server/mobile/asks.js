// What Claude asks, for the phone (Dec 27, 2026; docs/mobile-protocol.md, "Ask"). Whoever says yes must have seen all of it: the whole command, the old
// and new lines of an edit, and every other thing the tool is given. What does not fit is counted in `missing`, never left out quietly.
const fs = require('fs');
const path = require('path');

const MAX = 60000; const OLD_MAX = 1024 * 1024; const EDITS = /^(Edit|MultiEdit|Write)$/;
const str = (x) => typeof x === 'string';
// characters that show as nothing, turn the writing direction or go back to the start of the line can make a command look like another one
const ODD = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;
const visible = (s) => String(s).replace(/\r\n/g, '\n').replace(ODD, (c) => `<U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}>`);

// where a path really leads, links followed as far as it exists; a network path is only read, never touched
function realOf(p) {
  if (/^[\\/]{2}/.test(p)) return p; let at = p; const rest = [];
  for (;;) { try { return path.join(fs.realpathSync.native(at), ...rest); } catch { const up = path.dirname(at); if (up === at) return p; rest.unshift(path.basename(at)); at = up; } }
}
function fileOut(cwd, given) { // inside the chat's folder: from there on; anywhere else the whole path, as that is what the person must see
  const net = /^[\\/]{2}/.test(given); const whole = net ? given : realOf(path.resolve(cwd || path.sep, given)); const r = cwd ? path.relative(realOf(cwd), whole) : '';
  const inside = !net && !!r && r.split(path.sep)[0] !== '..' && !path.isAbsolute(r); let exists = false; try { exists = !net && fs.existsSync(whole); } catch { /* no right to look */ }
  return { whole, out: { path: visible(inside ? r.split(path.sep).join('/') : whole), inside, exists } };
}
// Lines as the Changes list has them: [' ' | '+' | '-', number before, number after, words]; null: the place in the file is not known
function hunk(was, now, at) {
  const cut = (t) => { const l = t.split('\n'); if (l[l.length - 1] === '') l.pop(); return l; }; const a = cut(was); const b = cut(now); let top = 0; let end = 0;
  while (top < a.length && top < b.length && a[top] === b[top]) top += 1; while (end < a.length - top && end < b.length - top && a[a.length - 1 - end] === b[b.length - 1 - end]) end += 1;
  const n = (i) => (at ? at + i : null); const same = (x, i, j) => [' ', n(i), n(j), x];
  return { lines: [...a.slice(0, top).map((x, i) => same(x, i, i)), ...a.slice(top, a.length - end).map((x, i) => ['-', n(top + i), null, x]), ...b.slice(top, b.length - end).map((x, i) => ['+', null, n(top + i), x]), ...a.slice(a.length - end).map((x, i) => same(x, a.length - end + i, b.length - end + i))] };
}
const lf = (t) => String(t).replace(/\r\n/g, '\n');
function editHunk(text, was, now) { // -> { hunk, text after it }; whole lines, when the place is found
  was = lf(was); now = lf(now); const i = text === null || !was ? -1 : text.indexOf(was); if (i < 0) return { h: hunk(was, now, 0), text };
  const from = text.lastIndexOf('\n', i - 1) + 1; let to = text.indexOf('\n', i + was.length - (was.endsWith('\n') ? 1 : 0)); if (to < 0) to = text.length; const pre = text.slice(from, i); const post = text.slice(i + was.length, Math.max(to, i + was.length));
  return { h: hunk(pre + was + post, pre + now + post, text.slice(0, from).split('\n').length), text: text.slice(0, i) + now + text.slice(i + was.length) };
}

// ask: the hub's record { id, kind, tool, input, detail }; cwd: the chat's folder; read(path, max): a file's text, or null when it is no file to show
function askOut(ask, { cwd = '', read = () => null } = {}) {
  let left = MAX; let missing = 0; const take = (s) => { const t = visible(s); const got = t.slice(0, left); left -= got.length; missing += t.length - got.length; return got; };
  const inp = ask.input && typeof ask.input === 'object' ? ask.input : {}; const out = { id: ask.id, kind: ask.kind === 'site' ? 'permission' : ask.kind, tool: String(ask.tool || '') };
  if (ask.kind === 'site') return { ...out, detail: `${ask.who} wants to use ${ask.site} in ${ask.label}` };
  if (ask.kind === 'question') return { ...out, detail: '', questions: (Array.isArray(inp.questions) ? inp.questions : []).slice(0, 8).map((q) => ({ question: String(q.question || ''), header: String(q.header || ''), multi: !!q.multiSelect, options: (q.options || []).map((o) => ({ label: String(o.label || ''), description: String(o.description || '') })) })) };
  if (ask.kind === 'plan') { const plan = take(inp.plan || ''); return { ...out, detail: '', plan, ...(missing ? { missing } : {}) }; }
  const full = {}; const rest = { ...inp }; let detail = '';
  if (str(inp.command)) { full.command = take(inp.command); detail = full.command + (missing ? `\n[${missing} more characters]` : ''); delete rest.command; }
  const name = ['file_path', 'notebook_path'].find((k) => str(inp[k]) && inp[k]);
  if (name) {
    const f = fileOut(cwd, inp[name]); full.file = f.out; delete rest[name]; detail = detail || f.out.path;
    if (EDITS.test(ask.tool)) {
      let text = f.out.exists ? read(f.whole, OLD_MAX) : null; if (text !== null) text = text.includes('\0') ? null : lf(text); const hunks = []; const one = (was, now) => { const r = editHunk(text, was, now); text = r.text; hunks.push(r.h); };
      if (str(inp.content)) { if (f.out.exists && text === null) f.out.hidden = true; hunks.push(hunk(text || '', lf(inp.content), 1)); delete rest.content; }
      if (str(inp.old_string) && str(inp.new_string)) { one(inp.old_string, inp.new_string); delete rest.old_string; delete rest.new_string; }
      if (Array.isArray(inp.edits) && inp.edits.every((e) => e && str(e.old_string) && str(e.new_string) && Object.keys(e).length === 2)) { for (const e of inp.edits) one(e.old_string, e.new_string); delete rest.edits; }
      full.hunks = hunks.map((h) => ({ lines: h.lines.filter((l) => { const room = left > 0; l[3] = take(l[3]); if (room) left -= 1; else missing += 1; return room; }) }));
    }
  }
  const fields = Object.entries(rest).filter(([, v]) => v !== undefined).map(([k, v]) => ({ name: visible(k).slice(0, 200), value: take(str(v) ? v : JSON.stringify(v, null, 2)) })); if (fields.length) full.fields = fields;
  return { ...out, detail: detail || visible(ask.detail || (fields[0] ? fields[0].value : '')).slice(0, MAX), full, ...(missing ? { missing } : {}) };
}
// For the chat list: only a short question with a few short answers can be answered there; for all else the person must open the chat.
const oneLine = (s) => visible(s).replace(/\s+/g, ' ').trim();
function askShort(ask) {
  const out = { id: ask.id, kind: ask.kind === 'site' ? 'permission' : ask.kind }; if (out.kind !== 'question') return { ...out, ...(out.kind === 'permission' ? { tool: String(ask.tool || '') } : {}), text: '', look: true };
  const qs = Array.isArray(ask.input && ask.input.questions) ? ask.input.questions : []; const q = qs[0] || {}; const text = String(q.question || ''); const options = (q.options || []).map((o) => String((o && o.label) || ''));
  if (qs.length === 1 && !q.multiSelect && text.length <= 200 && text === visible(text) && options.length >= 1 && options.length <= 4 && options.every((o) => o && o.length <= 60 && o === oneLine(o))) return { ...out, text, options };
  const t = oneLine(text); return { ...out, text: t.length > 200 ? t.slice(0, 200) + '...' : t, look: true };
}
module.exports = { askOut, askShort, visible, MAX };
