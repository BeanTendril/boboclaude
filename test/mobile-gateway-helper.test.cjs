// One helper agent on the phone (Dec 27, 2026; docs/mobile-protocol.md, "One helper"): its steps and result, and stopping that one only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makePc, uuid } = require('./helpers/mobile-rig.cjs');
async function pc(o, f) { const p = makePc(o); try { await f(p); } finally { await p.stop(); } }
const use = (id, name, input) => ({ type: 'tool_use', id, name, input });
// lines at the end of a chat's file, and a helper's own log beside it, as Claude Code writes them
function add(c, file, rows, side = false) {
  let parent = side ? null : JSON.parse(fs.readFileSync(c.file, 'utf8').trim().split('\n').pop()).uuid; let t = Date.now() - 3600e3; fs.mkdirSync(path.dirname(file), { recursive: true });
  for (const [type, content, more] of rows) { const u = uuid(); t += 1000; fs.appendFileSync(file, JSON.stringify({ type, message: { role: type, content, ...(type === 'assistant' ? { model: 'fake' } : {}) }, uuid: u, parentUuid: parent, timestamp: new Date(t).toISOString(), sessionId: c.id, cwd: c.cwd, isSidechain: side, ...more }) + '\n'); parent = u; }
}
const logOf = (c, id) => path.join(path.dirname(c.file), c.id, 'subagents', `agent-${id}.jsonl`);
const LOG = [['user', 'Find the tests'], ['assistant', [{ type: 'thinking', thinking: 'secret thoughts' }, use('toolu_g', 'Grep', { pattern: 'test(' })]], ['user', [{ type: 'tool_result', tool_use_id: 'toolu_g', content: '3 files' }]], ['assistant', [{ type: 'text', text: 'There are three.' }]]];

test('a helper of an old chat opens from its step: its task, steps and result; not its thinking, not another chat\'s helper', () => pc({}, async (p) => {
  const c = p.chat('shop', [['look', [use('toolu_a', 'Agent', { description: 'Find tests', prompt: 'Find the tests' })]]]); const other = p.chat('other', [['a', 'b']]);
  add(c, c.file, [['user', [{ type: 'tool_result', tool_use_id: 'toolu_a', content: 'There are three.' }], { toolUseResult: { status: 'completed', agentId: 'a1b2c3' } }], ['assistant', [{ type: 'text', text: 'Three.' }]]]);
  add(c, logOf(c, 'a1b2c3'), LOG, true); add(other, logOf(other, 'zzz999'), LOG, true); await p.start(); const a = await p.phone(await p.pair());
  const step = (await a.call('chat-open', { key: c.key })).items.find((x) => x.type === 'step'); assert.equal(step.helper, 'a1b2c3'); assert.equal(step.kind, 'agent');
  const r = await a.call('helper', { key: c.key, id: step.helper }); assert.equal(r.state, 'ok'); assert.equal(r.title, 'Find tests'); assert.equal(r.more, false);
  assert.deepEqual(r.items.map((x) => [x.type, x.text || x.detail, x.state, x.output]), [['user', 'Find the tests', undefined, undefined], ['step', 'test(', 'ok', '3 files'], ['assistant', 'There are three.', undefined, undefined]]);
  assert.ok(!JSON.stringify(r).includes('secret thoughts')); assert.ok(!JSON.stringify(r).includes(path.basename(p.tmp)), 'no path of the PC');
  for (const id of ['zzz999', '../../x', 'a1b2c3.jsonl', '', null, {}]) assert.equal((await a.ret('helper', { key: c.key, id })).e.code, 'not-found', String(id));
  assert.equal((await a.ret('helper', { key: other.key, id: 'a1b2c3' })).e.code, 'not-found'); assert.equal((await a.call('helper-stop', { key: c.key, id: 'a1b2c3' })).ok, false, 'over already');
}));

test('a long helper comes page by page', () => pc({}, async (p) => {
  const c = p.chat('shop', [['look', 'ok']]); add(c, logOf(c, 'long1'), [['user', 'Go'], ...Array.from({ length: 149 }, (_, i) => ['assistant', [{ type: 'text', text: 'word ' + i }]])], true); await p.start(); const a = await p.phone(await p.pair());
  const one = await a.call('helper', { key: c.key, id: 'long1' }); assert.equal(one.items.length, 100); assert.equal(one.more, true); assert.equal(one.items[99].text, 'word 148'); assert.equal(one.state, 'unknown');
  const two = await a.call('helper', { key: c.key, id: 'long1', before: one.before }); assert.equal(two.items.length, 50); assert.equal(two.more, false); assert.equal(two.items[0].text, 'Go'); assert.equal((await a.ret('helper', { key: c.key, id: 'long1', before: 'x' })).e.code, 'not-found');
}));

test('Stop on one helper ends that one: the reply and the other helper go on', () => pc({ env: { TM_FAKE_HELPER_MS: '60000', TM_FAKE_STEP_MS: '3000' } }, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); const other = p.chat('other', [['a', 'b']]); await p.start(); const a = await p.phone(await p.pair()); await a.call('chat-open', { key: c.key }); const states = (d) => d.background.map((t) => [t.id, t.state]);
  await a.call('send', { clientId: uuid(), key: c.key, text: '[TWO] go' }); await a.wait('live', (d) => d.background.length === 2 && !d.live);
  await a.call('send', { clientId: uuid(), key: c.key, text: '[STEP] on' }); await a.wait('live', (d) => d.live && d.live.steps.length === 1);
  assert.equal((await a.call('helper-stop', { key: other.key, id: 'agent1' })).ok, false, 'not a helper of that chat'); assert.equal((await a.call('helper-stop', { key: c.key, id: 'nobody' })).ok, false);
  assert.equal((await a.call('helper-stop', { key: c.key, id: 'agent1' })).ok, true); const d = await a.wait('live', (x) => x.background.some((t) => t.state !== 'running')); assert.deepEqual(states(d), [['agent1', 'stopped'], ['agent3', 'running']]); assert.ok(d.live, 'the reply goes on');
  await a.wait('items', (x) => x.upsert.some((i) => i.type === 'assistant' && /STEP DONE/.test(i.text))); assert.equal((await a.call('helper-stop', { key: c.key, id: 'agent1' })).ok, false, 'stopped already');
  const last = await a.call('chat-open', { key: c.key }); assert.deepEqual(states(last), [['agent1', 'stopped'], ['agent3', 'running']]); assert.equal(last.chat.state, 'background'); await a.call('stop', { key: c.key });
}));
