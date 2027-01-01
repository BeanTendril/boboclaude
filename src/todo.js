// The to-do list of a chat (Dec 28, 2026): what the person wants, the prompt written from it, and the one message that
// runs the chosen ones. Pure; the hub keeps the lists and asks Claude (src/hub/index.js), src/ui/todo.js draws them.
const { createHash } = require('crypto');
const MAX_ITEMS = 100;
const str = (s, n) => String(s == null ? '' : s).slice(0, n);

// what comes from the window is stored only in this shape
function clean(list) {
  const items = Array.isArray(list && list.items) ? list.items : [];
  return { mode: list && list.mode === 'agents' ? 'agents' : 'one', items: items.slice(0, MAX_ITEMS).map((x) => ({ id: str(x && x.id, 40), text: str(x && x.text, 2000), prompt: str(x && x.prompt, 8000), on: !!(x && x.on), ...(x && x.by ? { by: str(x.by, 40) } : {}) })).filter((x) => x.id) };
}

// The window saves its whole list. `seen`: the ids it had read; one it never saw was added by a guest meanwhile and stays (Dec 28, 2026).
// One it had read that is stored no more was removed elsewhere (carried out, or on the phone): a late save must not bring it back (Jan 1, 2027).
// shortcut: the same line changed in two places within half a second keeps the last save, give lines a version if that bites
function merge(stored, list, seen) {
  if (!Array.isArray(seen)) return clean(list);
  const was = clean(stored).items; const here = new Set(was.map((x) => x.id)); const gone = new Set(seen.filter((id) => !here.has(id)));
  const l = clean(list); const has = new Set([...seen, ...l.items.map((x) => x.id)]); return clean({ ...l, items: [...l.items.filter((x) => !gone.has(x.id)), ...was.filter((x) => !has.has(x.id))] });
}
// one change by a guest, or by the phone (Jan 1, 2027: also 'edit' of the words or the prompt, and 'mode'): { op: 'add' | 'on' | 'remove', id, text, on, by }, or { op: 'save', list, seen, by } from a guest's app; whose line it is, is said here
function change(stored, c, id) {
  const l = clean(stored);
  if (c.op === 'add') l.items.push({ id, text: c.text, prompt: '', on: true, by: c.by });
  else if (c.op === 'on') l.items = l.items.map((x) => (x.id === c.id ? { ...x, on: c.on } : x));
  else if (c.op === 'edit') l.items = l.items.map((x) => (x.id === c.id ? { ...x, text: c.text ?? x.text, prompt: c.prompt ?? x.prompt } : x));
  else if (c.op === 'mode') l.mode = c.mode;
  else if (c.op === 'remove') l.items = l.items.filter((x) => x.id !== c.id);
  else if (c.op === 'save') { const by = new Map(l.items.map((x) => [x.id, x.by])); const m = merge(stored, c.list, c.seen); return clean({ ...m, items: m.items.map((x) => ({ ...x, by: by.has(x.id) ? by.get(x.id) : c.by })) }); }
  return clean(l);
}
const promptAsk = (text) => `Do not do this task and do not use tools. Write the prompt that would be given to you to carry it out later, using what this conversation already tells you (files, decisions, how the person likes things done). Say the goal, what to touch, what done looks like and how to check it. Short and concrete. Answer with the prompt only, in the language of the task.\n\nThe task:\n${text}`;

const chosen = (list) => clean(list).items.filter((x) => x.on && x.prompt.trim());
// -> the message that runs every chosen item that has its prompt, or null when there is none
function runMessage(list) {
  const todo = chosen(list);
  if (!todo.length) return null;
  const how = list.mode === 'agents'
    ? 'Give each task to its own subagent, on the same model as this chat (do not set another). Run at the same time only those that do not touch the same files; the rest one after another. Check what each one did before you count it done.'
    : 'Do them one by one, in this order, yourself.';
  return [`To-do list (${todo.length}). ${how}`,
    'First read all of them and make a short plan. Ask everything you need to ask now, at the start, in one go. After that work unattended: do not stop to ask; where something is unclear, choose the sensible way and note it. A task that fails does not stop the others.',
    'When all are done, finish with a summary in bullet points: each task, whether it worked, and what the trouble was.',
    'To make something stand out for the person (a question, a problem, the summary), put it in a quote that starts with [!ATTENTION]: the app paints it orange. Use it only for what they must notice.',
    ...todo.map((x, i) => `## ${i + 1}. ${x.text.trim().split('\n')[0]}\n${x.prompt.trim()}`)].join('\n\n');
}
// a guest runs the ticked ones as they are written: one without a prompt is its own prompt
const asWritten = (list) => { const l = clean(list); return { ...l, items: l.items.map((x) => ({ ...x, prompt: x.prompt.trim() ? x.prompt : x.text })) }; };

// What a run finished leaves the list (Jan 1, 2027). The hub keeps which items ran, by number; the AI is asked, in an HTML comment
// the app hides, to end with the same comment naming the finished numbers. Only this run's code and plain numbers count, so a quoted ask removes nothing.
const sign = (x) => createHash('sha256').update(JSON.stringify([x.text, x.prompt])).digest('hex').slice(0, 16);
// -> { id, message, items: [[item id, its words as they ran]] }, or null when nothing is chosen
function startRun(list, id, written = false) {
  const l = written ? asWritten(list) : clean(list); const message = runMessage(l); if (!message) return null;
  const was = new Map(clean(list).items.map((x) => [x.id, x])); return { id, message, items: chosen(l).map((x) => [x.id, sign(was.get(x.id))]) };
}
const ask = (id) => `<!-- todo-done ${id}: This line is for the app that sent the list, do not mention it. End your final summary with one HTML comment on a line of its own that starts exactly like this one, with the same code and the colon, and then holds only the numbers of the tasks that are fully finished, separated by commas. Leave out every task that failed, was skipped or is not finished. -->`;
function doneIn(text, id) { // -> the finished numbers, or null when the run said nothing
  let got = null; for (const m of String(text || '').matchAll(/<!--\s*todo-done ([^\s:]+):([\d,\s]*)-->/g)) if (m[1] === id) got = (m[2].match(/\d+/g) || []).map(Number);
  return got;
}
// -> the list without the finished ones, or null when nothing leaves. An item changed since the run began stays.
function finished(run, numbers, stored) {
  const ran = new Map((numbers || []).map((n) => run.items[n - 1]).filter(Boolean)); const l = clean(stored);
  const items = l.items.filter((x) => ran.get(x.id) !== sign(x)); return items.length < l.items.length ? { ...l, items } : null;
}
const OPEN = '<!-- todo-done';
const hide = (text) => { const t = String(text || ''); return t.includes('todo-done') ? t.replace(/\s*<!--\s*todo-done\b[\s\S]*?-->/g, '') : t; }; // asked of every message of a chat: a quick no first
function hideLive(text) { // while it is being written: also the part of it that is there so far
  const t = hide(text); const i = t.lastIndexOf('<'); const end = t.slice(i); return i >= 0 && (end.startsWith(OPEN) || OPEN.startsWith(end)) ? t.slice(0, i).trimEnd() : t;
}
const hideIn = (items) => items.flatMap((x) => { if (!x || typeof x.text !== 'string') return [x]; const text = hide(x.text); return text === x.text ? [x] : text.trim() ? [{ ...x, text }] : []; });
module.exports = { clean, merge, change, promptAsk, runMessage, startRun, ask, doneIn, finished, hide, hideLive, hideIn, MAX_ITEMS };
