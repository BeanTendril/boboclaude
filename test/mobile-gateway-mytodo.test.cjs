// The person's own to-do list on the phone (Jan 1, 2027; docs/mobile-protocol.md, `my-todo`): the window's list, one change at a time.
const test = require('node:test');
const assert = require('node:assert/strict');
const { makePc } = require('./helpers/mobile-rig.cjs');
async function pc(o, f) { const p = makePc(o); try { await f(p); } finally { await p.stop(); } }
const no = (code, re) => (e) => { assert.equal(e.code, code); if (re) assert.match(e.message, re); return true; };
const flat = (l) => l.items.map((x) => `${x.on ? '+' : '-'}${x.text}`);

test('the phone adds, edits, ticks and removes without losing what the window wrote', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const a = await p.phone(await p.pair()); const set = (d) => a.call('my-todo-set', { key: c.key, ...d });
  assert.deepEqual(await a.call('my-todo', { key: c.key }), { mode: 'one', items: [] }); await a.call('chat-open', { key: c.key });
  const one = (await set({ op: 'add', text: '  from the phone ' })).items[0]; assert.equal(one.text, 'from the phone'); assert.equal(one.on, true); assert.equal(one.by, undefined); await a.wait('my-todo', (d) => d.key === c.key);
  await p.host.call('todo-save', c.key, { mode: 'one', items: [{ id: 'w', text: 'from the window', prompt: 'do it', on: true }] }, []); // it had not seen the phone's yet
  assert.deepEqual(flat(await a.call('my-todo', { key: c.key })), ['+from the window', '+from the phone']);
  await set({ op: 'edit', id: one.id, text: 'changed' }); await set({ op: 'edit', id: one.id, prompt: 'the prompt' }); await set({ op: 'on', id: 'w', on: false }); const l = await set({ op: 'mode', mode: 'agents' });
  assert.deepEqual(flat(l), ['-from the window', '+changed']); assert.equal(l.mode, 'agents'); assert.equal(l.items[1].prompt, 'the prompt'); assert.deepEqual(await p.host.call('todo-get', c.key), l);
  assert.deepEqual(flat(await set({ op: 'remove', id: one.id })), ['-from the window']);
  for (const op of ['edit', 'on', 'remove']) await assert.rejects(set({ op, id: one.id, text: 'again', on: true }), no('not-found')); // one that is gone is not made again
  for (const d of [{ op: 'add', text: ' ' }, { op: 'edit', id: 'w', text: 5 }, { op: 'edit', id: 'w' }, { op: 'edit', id: 'w', text: '' }, { op: 'mode', mode: 'all' }, { op: 'save', list: { items: [] }, seen: ['w'] }, {}]) await assert.rejects(set(d), no('bad-request'), JSON.stringify(d));
  await assert.rejects(set({ op: 'add', text: 'x'.repeat(2001) }), no('too-big'));
  await p.host.call('todo-save', c.key, { mode: 'one', items: Array.from({ length: 100 }, (_, i) => ({ id: 'n' + i, text: 't', prompt: '', on: false })) }, ['w']); await assert.rejects(set({ op: 'add', text: 'one more' }), no('bad-request', /full/));
}));

test('each call is only for a chat this phone can see', () => pc({}, async (p) => {
  p.chat('shop', [['hello', 'hi']]); await p.start(); const a = await p.phone(await p.pair());
  for (const key of ['claude:00000000-0000-4000-8000-000000000000', '__proto__', undefined, 7]) for (const [m, d] of [['my-todo', {}], ['my-todo-set', { op: 'add', text: 'x' }], ['my-todo-prompt', { id: 'a' }], ['my-todo-run', {}]]) await assert.rejects(a.call(m, { ...d, key }), no('not-found'), m);
}));

test('Claude writes the prompt, and what ran and finished is gone from the phone too', () => pc({ env: { TM_FAKE_ANSWER: 'do it well' } }, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const a = await p.phone(await p.pair()); await a.call('chat-open', { key: c.key });
  await assert.rejects(a.call('my-todo-run', { key: c.key }), no('failed', /has a prompt/));
  const { items: [x] } = await a.call('my-todo-set', { key: c.key, op: 'add', text: 'the button' }); await assert.rejects(a.call('my-todo-prompt', { key: c.key, id: 'nope' }), no('not-found'));
  assert.equal((await a.call('my-todo-prompt', { key: c.key, id: x.id })).items[0].prompt, 'do it well');
  await a.call('my-todo-set', { key: c.key, op: 'edit', id: x.id, prompt: 'do it [DONE:1]' }); await a.call('my-todo-set', { key: c.key, op: 'add', text: 'later' });
  assert.deepEqual(await a.call('my-todo-run', { key: c.key }), {}); let l; for (let i = 0; i < 200; i += 1) { l = await a.call('my-todo', { key: c.key }); if (l.items.length === 1) break; await new Promise((r) => setTimeout(r, 50)); }
  assert.deepEqual(flat(l), ['+later']); const page = JSON.stringify(await a.call('chat-open', { key: c.key })); assert.ok(page.includes('All done.')); assert.ok(!page.includes('todo-done'));
}));
