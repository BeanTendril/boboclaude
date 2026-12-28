// The to-do list of a chat (Dec 28, 2026): what the person wants, the prompt written from it, and the one message that
// runs the chosen ones. Pure; the hub keeps the lists and asks Claude (src/hub/index.js), src/ui/todo.js draws them.
const MAX_ITEMS = 100;
const str = (s, n) => String(s == null ? '' : s).slice(0, n);

// what comes from the window is stored only in this shape
function clean(list) {
  const items = Array.isArray(list && list.items) ? list.items : [];
  return { mode: list && list.mode === 'agents' ? 'agents' : 'one', items: items.slice(0, MAX_ITEMS).map((x) => ({ id: str(x && x.id, 40), text: str(x && x.text, 2000), prompt: str(x && x.prompt, 8000), on: !!(x && x.on), ...(x && x.by ? { by: str(x.by, 40) } : {}) })).filter((x) => x.id) };
}

// The window saves its whole list. `seen`: the ids it had read; one it never saw was added by a guest meanwhile and stays (Dec 28, 2026).
function merge(stored, list, seen) {
  if (!Array.isArray(seen)) return clean(list);
  const l = clean(list); const has = new Set([...seen, ...l.items.map((x) => x.id)]); return clean({ ...l, items: [...l.items, ...clean(stored).items.filter((x) => !has.has(x.id))] });
}
// one change by a guest: { op: 'add' | 'on' | 'remove', id, text, on, by }, or { op: 'save', list, seen, by } from a guest's app; whose line it is, is said here
function change(stored, c, id) {
  const l = clean(stored);
  if (c.op === 'add') l.items.push({ id, text: c.text, prompt: '', on: true, by: c.by });
  else if (c.op === 'on') l.items = l.items.map((x) => (x.id === c.id ? { ...x, on: c.on } : x));
  else if (c.op === 'remove') l.items = l.items.filter((x) => x.id !== c.id);
  else if (c.op === 'save') { const by = new Map(l.items.map((x) => [x.id, x.by])); const m = merge(stored, c.list, c.seen); return clean({ ...m, items: m.items.map((x) => ({ ...x, by: by.has(x.id) ? by.get(x.id) : c.by })) }); }
  return clean(l);
}
const promptAsk = (text) => `Do not do this task and do not use tools. Write the prompt that would be given to you to carry it out later, using what this conversation already tells you (files, decisions, how the person likes things done). Say the goal, what to touch, what done looks like and how to check it. Short and concrete. Answer with the prompt only, in the language of the task.\n\nThe task:\n${text}`;

// -> the message that runs every chosen item that has its prompt, or null when there is none
function runMessage(list) {
  const todo = clean(list).items.filter((x) => x.on && x.prompt.trim());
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
const runAsWritten = (list) => { const l = clean(list); return runMessage({ ...l, items: l.items.map((x) => ({ ...x, prompt: x.prompt.trim() ? x.prompt : x.text })) }); };
module.exports = { clean, merge, change, runAsWritten, promptAsk, runMessage, MAX_ITEMS };
