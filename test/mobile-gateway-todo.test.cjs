// What is left to do in a chat: its own list, from the tool calls that keep it (Dec 27, 2026; docs/mobile-protocol.md, "What is left to do").
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makePc, uuid } = require('./helpers/mobile-rig.cjs');
const history = require('../src/history'); const { createTodo } = require('../src/mobile/items');
async function pc(o, f) { const p = makePc(o); try { await f(p); } finally { await p.stop(); } }
let n = 0;
// one call and what came back for it, at the end of the chat's file
function call(c, name, input, back = 'ok', more, bad = false) {
  let parent = JSON.parse(fs.readFileSync(c.file, 'utf8').trim().split('\n').pop()).uuid; n += 1; const id = 'toolu_' + n;
  const put = (type, message, rest = {}) => { const u = uuid(); fs.appendFileSync(c.file, JSON.stringify({ type, message, uuid: u, parentUuid: parent, timestamp: new Date().toISOString(), sessionId: c.id, cwd: c.cwd, isSidechain: false, ...rest }) + '\n'); parent = u; };
  put('assistant', { role: 'assistant', model: 'fake', content: [{ type: 'tool_use', id, name, input }] }); put('user', { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: back, ...(bad ? { is_error: true } : {}) }] }, more ? { toolUseResult: more } : {});
}
const make = (c, id, subject) => call(c, 'TaskCreate', { subject, description: 'long words' }, `Task #${id} created successfully: ${subject}`, { task: { id: String(id), subject } });
const flat = (t) => t && t.items.map((x) => x.state + ' ' + x.text);

test('tasks that Claude makes and changes are the list; it follows, and no list means null', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); const other = p.chat('other', [['a', 'b']]); make(c, 1, 'Read'); make(c, 2, 'Write'); make(c, 3, 'Test'); make(c, 4, 'Drop me'); call(c, 'TaskUpdate', { taskId: '1', status: 'completed' }); call(c, 'TaskUpdate', { taskId: '2', status: 'in_progress', subject: 'Write it' }); call(c, 'TaskUpdate', { taskId: '4', status: 'deleted' }); call(c, 'TaskUpdate', { taskId: '3', status: 'completed' }, 'no such task', undefined, true);
  await p.start(); const a = await p.phone(await p.pair()); assert.equal((await a.call('chat-open', { key: other.key })).todo, null); const { todo } = await a.call('chat-open', { key: c.key }); assert.deepEqual(flat(todo), ['done Read', 'now Write it', 'next Test']); assert.ok(todo.at > 0); assert.equal(todo.more, 0);
  call(c, 'TaskUpdate', { taskId: '2', status: 'completed' }); await a.wait('live', (d) => d.todo && d.todo.items[1].state === 'done'); call(c, 'TaskUpdate', { taskId: '3', status: 'completed' }); await a.wait('live', (d) => d.todo && d.todo.items.every((x) => x.state === 'done'));
  make(c, 5, 'Next job'); await a.wait('live', (d) => d.todo && flat(d.todo).join() === 'next Next job'); // all was done: a new list begins
  call(c, 'TodoWrite', { todos: [{ content: 'One', status: 'in_progress', activeForm: 'Doing one' }, { content: 'Two', status: 'pending' }] }); await a.wait('live', (d) => d.todo && flat(d.todo).join() === 'now One,next Two'); call(c, 'TodoWrite', { todos: [] }); await a.wait('live', (d) => d.todo === null);
}));

test('a list that began before the part a phone opens with is still whole', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); make(c, 1, 'Read'); call(c, 'TaskCreate', { subject: 'Write' }, 'Task #2 created successfully: Write'); let parent = JSON.parse(fs.readFileSync(c.file, 'utf8').trim().split('\n').pop()).uuid;
  for (let i = 0; i < 9; i += 1) { const u = uuid(); fs.appendFileSync(c.file, JSON.stringify({ type: 'assistant', message: { role: 'assistant', model: 'fake', content: [{ type: 'text', text: 'x'.repeat(500000) }] }, uuid: u, parentUuid: parent, timestamp: new Date().toISOString(), sessionId: c.id, cwd: c.cwd, isSidechain: false }) + '\n'); parent = u; }
  call(c, 'TaskUpdate', { taskId: '1', status: 'completed' }); await p.start(); const a = await p.phone(await p.pair()); assert.deepEqual(flat((await a.call('chat-open', { key: c.key })).todo), ['done Read', 'next Write']);
}));

test('a new task alone in that part does not pass for the whole list', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); make(c, 1, 'Read'); let parent = JSON.parse(fs.readFileSync(c.file, 'utf8').trim().split('\n').pop()).uuid;
  for (let i = 0; i < 9; i += 1) { const u = uuid(); fs.appendFileSync(c.file, JSON.stringify({ type: 'assistant', message: { role: 'assistant', model: 'fake', content: [{ type: 'text', text: 'x'.repeat(500000) }] }, uuid: u, parentUuid: parent, timestamp: new Date().toISOString(), sessionId: c.id, cwd: c.cwd, isSidechain: false }) + '\n'); parent = u; }
  make(c, 2, 'Write'); await p.start(); const a = await p.phone(await p.pair()); assert.deepEqual(flat((await a.call('chat-open', { key: c.key })).todo), ['next Read', 'next Write']);
}));

test('GPT\'s plan is the same list; odd input makes none', () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'tm-todo-')); const f = path.join(dir, 'rollout-x.jsonl'); const row = (payload) => JSON.stringify({ timestamp: new Date().toISOString(), type: 'response_item', payload }) + '\n';
  fs.writeFileSync(f, row({ type: 'function_call', name: 'update_plan', call_id: 'c1', arguments: JSON.stringify({ explanation: 'x', plan: [{ step: 'Look', status: 'completed' }, { step: 'Fix', status: 'in_progress' }, { step: 'Check', status: 'pending' }] }) }) + row({ type: 'function_call_output', call_id: 'c1', output: 'Plan updated' }));
  const t = createTodo(); t.add(history.readTail('codex', f, undefined, { full: true }).items); assert.deepEqual(flat(t.out()), ['done Look', 'now Fix', 'next Check']); fs.rmSync(dir, { recursive: true });
  const odd = createTodo(); odd.add([{ role: 'tool', id: 'a', todo: null }, { role: 'result', id: 'a', state: 'ok' }]); assert.equal(odd.out(), null); const { todoOf } = require('../src/mobile/items'); for (const x of [undefined, null, 'x', '{', { todos: 'x' }, { todos: [null, 5, { content: '' }] }]) { const l = todoOf('TodoWrite', x); assert.ok(!l || !l.all.length, JSON.stringify(x)); } assert.equal(todoOf('Bash', { todos: [] }), null);
  const many = createTodo(); many.add([{ role: 'tool', id: 'a', todo: todoOf('TodoWrite', { todos: Array.from({ length: 130 }, (_, i) => ({ content: 'n' + i + 'x'.repeat(400), status: 'pending' })) }) }, { role: 'result', id: 'a', state: 'ok' }]); assert.equal(many.out().items.length, 100); assert.equal(many.out().more, 30); assert.equal(many.out().items[0].text.length, 300);
});
