// How full a chat's memory is, and making room on request (Dec 27, 2026; docs/mobile-protocol.md, "Memory").
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makePc, sleep, until, uuid } = require('./helpers/mobile-rig.cjs');
async function pc(o, f) { const p = makePc(o); try { await f(p); } finally { await p.stop(); } }
const said = (c, tokens, model = 'claude-opus-5-5') => { const last = JSON.parse(fs.readFileSync(c.file, 'utf8').trim().split('\n').pop()); fs.appendFileSync(c.file, JSON.stringify({ type: 'assistant', message: { role: 'assistant', model, content: [{ type: 'text', text: 'Well.' }], usage: { input_tokens: 10, cache_read_input_tokens: tokens - 10, output_tokens: 5 } }, uuid: uuid(), parentUuid: last.uuid, timestamp: new Date().toISOString(), sessionId: c.id, cwd: c.cwd, isSidechain: false }) + '\n'); };

test('the page says how full the memory is, a chat that grows elsewhere says it again, and the window hears nothing', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); const other = p.chat('other', [['a', 'b']]); said(c, 80000); const h = await p.start(); const a = await p.phone(await p.pair()); const from = await h.do('count');
  assert.deepEqual((await a.call('chat-open', { key: c.key })).memory, { usedPct: 40, tokens: 80000, window: 200000, compact: true }); said(c, 170000);
  assert.deepEqual((await a.wait('live', (d) => d.memory && d.memory.tokens === 170000)).memory, { usedPct: 85, tokens: 170000, window: 200000, compact: true }); assert.equal((await a.call('chat-open', { key: other.key })).memory, null, 'nothing known');
  assert.deepEqual((await h.events('context', from)).filter((x) => x.tokens), []);
}));

test('making room: once, however often it is pressed; not while it works; then the number is small', () => pc({ env: { TM_FAKE_STEP_MS: '1500' } }, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const a = await p.phone(await p.pair()); await a.call('chat-open', { key: c.key }); const idle = () => until(async () => (await a.call('chats', {})).chats.find((x) => x.key === c.key).state === 'idle', 90000, 'the end');
  await a.call('send', { clientId: uuid(), key: c.key, text: '[CTX:190000] [STEP] on' }); await a.wait('live', (d) => d.live && d.live.steps.length === 1); assert.equal((await a.ret('compact', { key: c.key })).e.code, 'busy'); await a.wait('live', (d) => !d.live && d.memory && d.memory.usedPct === 95); await idle(); await sleep(1500); // its process has ended: the stand-in, still warm, would be done before the second press
  const r = await Promise.all([1, 2, 3].map(() => a.ret('compact', { key: c.key }))); assert.deepEqual(r.map((x) => (x.ok ? 'ok' : x.e.code)).sort(), ['busy', 'busy', 'ok']);
  await a.wait('live', (d) => !d.live && d.memory && d.memory.usedPct === 6); assert.equal(p.userTexts(c).filter((t) => t === '/compact').length, 1); assert.ok(p.linesOf(c).some((e) => e.subtype === 'compact_boundary'));
}));

test('a chat that GPT answers next has no room to make that way', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); fs.writeFileSync(path.join(p.home, '.codex', 'auth.json'), '{"tokens":{"access_token":"x"}}'); await p.start(); const a = await p.phone(await p.pair()); const { folders } = await a.call('sync', {});
  const n = await a.call('chat-new', { clientId: uuid(), folderId: folders[0].id, accountId: 'main-claude', text: 'hi' }); await until(async () => /idle|background/.test((await a.call('chats', {})).chats.find((x) => x.key === n.key).state), 90000, 'the end');
  await a.call('set-chat', { key: n.key, accountId: 'main-codex' }); const no = await a.ret('compact', { key: n.key }); assert.equal(no.e.code, 'not-allowed'); assert.match(no.e.message, /Claude answered last/); assert.ok(c.key);
}));
