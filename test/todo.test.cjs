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
