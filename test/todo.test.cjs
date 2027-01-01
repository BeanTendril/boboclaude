// The to-do list's rules (Dec 28, 2026; src/todo.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const todo = require('../src/todo');

test('only the chosen items that have a prompt run; the mode says how; stored in one shape', () => {
  const list = { mode: 'agents', items: [{ id: 'a', text: 'one', prompt: 'do one', on: true }, { id: 'b', text: 'two', prompt: 'do two', on: false }, { id: 'c', text: 'three', prompt: '', on: true }] };
  const m = todo.runMessage(list);
  assert.match(m, /To-do list \(1\)\. Give each task to its own subagent/); assert.match(m, /## 1\. one\ndo one/); assert.doesNotMatch(m, /do two|three/);
  assert.match(todo.runMessage({ ...list, mode: 'x' }), /one by one/);
  assert.equal(todo.runMessage({ items: [] }), null);
  assert.deepEqual(todo.clean({ items: [{ id: 'a' }, { text: 'no id' }, null] }), { mode: 'one', items: [{ id: 'a', text: '', prompt: '', on: false }] });
});

// Jan 1, 2027: what a run finished leaves the list, and nothing else does.
const item = (id, more = {}) => ({ id, text: 'task ' + id, prompt: 'do ' + id, on: true, ...more });
const ids = (l) => l.items.map((x) => x.id);

test('only the numbers the run named as finished leave the list', () => {
  const list = { mode: 'one', items: [item('a'), item('off', { on: false }), item('b'), item('c')] };
  const run = todo.startRun(list, 'n1');
  assert.equal(run.message, todo.runMessage(list)); assert.deepEqual(run.items.map((x) => x[0]), ['a', 'b', 'c']);
  const said = (t) => todo.finished(run, todo.doneIn(t, 'n1'), { ...list, items: [...list.items, item('late')] });
  const r = said('All done.\n\n<!-- todo-done n1: 1, 3 -->');
  assert.deepEqual(ids(r), ['off', 'b', 'late']);
  for (const t of ['All done.', '<!-- todo-done other: 1 -->', '<!-- todo-done n1: -->', '<!-- todo-done n1: 0, 9 -->', '<!-- todo-done n1: all of them -->', todo.ask('n1'), '<!-- todo-done n1: 1']) assert.equal(said(t), null, t);
});

test('an item changed while the run went on stays: that is not what was carried out', () => {
  const list = { mode: 'one', items: [item('a'), item('b')] }; const run = todo.startRun(list, 'n1');
  const now = { ...list, items: [item('a', { prompt: 'do it another way' }), item('b', { on: false })] };
  assert.deepEqual(ids(todo.finished(run, [1, 2], now)), ['a']);
});

test('the ask and the marker are hidden, also half written, and plain words are left as they are', () => {
  assert.equal(todo.hide('Do it.\n\n' + todo.ask('n1')), 'Do it.');
  assert.equal(todo.hide('Summary\n- a\n\n<!-- todo-done n1: 1 -->'), 'Summary\n- a');
  const whole = 'Summary\n\n<!-- todo-done n1: 1 -->';
  for (let i = 'Summary'.length; i <= whole.length; i++) assert.equal(todo.hideLive(whole.slice(0, i)).trim(), 'Summary', whole.slice(0, i));
  for (const t of ['a < b', 'x\n\n<!-- a comment -->\ny', 'if (a <b) {\n']) { assert.equal(todo.hide(t), t); assert.equal(todo.hideLive(t), t); }
});

test('a window that saves late does not bring back what was removed elsewhere; a line it adds stays', () => {
  const stored = { mode: 'one', items: [item('b'), item('phone')] };
  assert.deepEqual(ids(todo.merge(stored, { items: [item('a'), item('b'), item('new')] }, ['a', 'b'])), ['b', 'new', 'phone']);
});

test("the phone's changes: the words, the prompt and the mode; a line that is gone is not made again", () => {
  const l = { mode: 'one', items: [item('a', { by: 'Pat' })] };
  assert.deepEqual(todo.change(l, { op: 'edit', id: 'a', text: 'new words' }).items, [item('a', { text: 'new words', by: 'Pat' })]);
  assert.deepEqual(todo.change(l, { op: 'edit', id: 'a', prompt: '' }).items, [item('a', { prompt: '', by: 'Pat' })]);
  assert.equal(todo.change(l, { op: 'mode', mode: 'agents' }).mode, 'agents');
  assert.deepEqual(todo.change(l, { op: 'edit', id: 'gone', text: 'x' }), todo.clean(l));
});
