// Rename, pin, archive and take back from the phone (Dec 27, 2026; docs/mobile-protocol.md, "Rename, pin, archive"): the PC's own change, so both lists are one.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { makePc, until, uuid } = require('./helpers/mobile-rig.cjs');
async function pc(o, f) { const p = makePc(o); try { await f(p); } finally { await p.stop(); } }
const keys = (r) => r.chats.map((x) => x.key).sort();

test('a new name and a pin are on the PC and on the other phone at once; no box and no Undo on the PC', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); const h = await p.start(); const a = await p.phone(await p.pair()); const b = await p.phone(await p.pair({ name: 'B' })); await a.call('sync', {}); await b.call('sync', {}); const from = await h.do('count');
  const r = await a.call('chat-organise', { key: c.key, title: '  The\n shop  ', pinned: true }); assert.equal(r.chat.title, 'The shop'); assert.equal(r.chat.pinned, true); assert.equal(r.chat.key, c.key);
  await b.wait('chats', (d) => d.upsert.some((x) => x.key === c.key && x.title === 'The shop' && x.pinned)); assert.equal(p.linesOf(c).filter((e) => e.type === 'custom-title').pop().customTitle, 'The shop');
  assert.equal((await h.events('org', from)).pop().meta[c.key].pin, true); assert.ok(JSON.stringify(await h.events('sessions', from)).includes('The shop')); assert.deepEqual(await h.events('undo-toast', from), []);
  assert.equal((await a.call('chat-organise', { key: c.key, pinned: false })).chat.pinned, false); assert.equal((await a.call('chat-organise', { key: c.key, title: 'The\u0007 \u202eshop' })).chat.title, 'The shop', 'nothing that hides or turns text');
  for (const more of [{ title: '' }, { title: ' \n ' }, { title: '\u0000\u0007\u202e' }, { title: 5 }, { pinned: 1 }, { archived: 'yes' }]) assert.equal((await a.ret('chat-organise', { key: c.key, ...more })).e.code, 'bad-request', JSON.stringify(more));
  fs.chmodSync(c.file, 0o444); const no = await a.ret('chat-organise', { key: c.key, title: 'Not this' }); fs.chmodSync(c.file, 0o644); assert.equal(no.e.code, 'failed'); assert.deepEqual(await h.events('(message)', from), []); assert.equal((await a.call('sync', {})).chats[0].title, 'The shop');
}));

test('archive takes a chat out of the lists and it can be taken back; a chat that works stays', () => pc({ env: { TM_FAKE_STEP_MS: '1500' } }, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); const other = p.chat('other', [['a', 'b']]); await p.start(); const a = await p.phone(await p.pair()); await a.call('sync', {}); await a.call('chat-open', { key: c.key });
  await a.call('send', { clientId: uuid(), key: c.key, text: '[STEP] on' }); await a.wait('live', (d) => d.live && d.live.steps.length === 1); assert.equal((await a.ret('chat-organise', { key: c.key, archived: true })).e.code, 'busy'); assert.deepEqual(keys(await a.call('chats', {})), [c.key, other.key].sort());
  await until(async () => (await a.call('chats', {})).chats.find((x) => x.key === c.key).state === 'idle', 90000, 'the end of the reply');
  const r = await a.call('chat-organise', { key: c.key, archived: true }); assert.equal(r.chat.archived, true); await a.wait('chats', (d) => d.removed.includes(c.key)); assert.deepEqual(keys(await a.call('chats', {})), [other.key]);
  const put = await a.call('chats', { archived: true }); assert.deepEqual(keys(put), [c.key]); assert.equal(put.chats[0].archived, true); assert.deepEqual(keys(await a.call('chats', { archived: true, query: 'zzz' })), []); assert.ok(!('archived' in (await a.call('chats', {})).chats[0]));
  for (const [m, more] of [['chat-open', {}], ['send', { clientId: uuid(), text: 'x' }], ['chat-organise', { title: 'x' }], ['chat-organise', { archived: true }]]) assert.equal((await a.ret(m, { key: c.key, ...more })).e.code, 'not-found', m);
  const n = a.msgs.length; const back = await a.call('chat-organise', { key: c.key, archived: false }); assert.ok(!back.chat.archived); await a.wait('chats', (d) => d.upsert.some((x) => x.key === c.key), 10000, n); assert.deepEqual(keys(await a.call('chats', {})), [c.key, other.key].sort()); assert.deepEqual((await a.call('chats', { archived: true })).chats, []);
}));

test('a chat whose file has just gone is not brought back by a new name', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const a = await p.phone(await p.pair()); await a.call('sync', {}); fs.rmSync(c.file); assert.match((await a.ret('chat-organise', { key: c.key, title: 'Back' })).e.code, /^(failed|not-found)$/); assert.equal(fs.existsSync(c.file), false);
}));

test('a chat the phone may not see does not turn up among the archived ones, and cannot be taken back', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); const h = await p.start(); const a = await p.phone(await p.pair()); const side = await h.call('side-new', c.key, 30); assert.ok(side.key, JSON.stringify(side));
  await h.call('organise', { kind: 'archive', key: side.key, on: true }); assert.equal((await a.ret('chat-organise', { key: side.key, archived: false })).e.code, 'not-found');
  assert.deepEqual((await a.call('chats', { archived: true })).chats, []); for (const key of ['new', 'codex:x', '__proto__', '', null, 5]) assert.equal((await a.ret('chat-organise', { key, archived: false })).e.code, 'not-found', String(key));
}));

test('an account can be switched off from the phone: it is marked, refused, and comes back; the open chat has its branch', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const a = await p.phone(await p.pair()); const id = (await a.call('sync', {})).accounts.find((x) => x.engine === 'claude').id;
  const off = await a.call('account-off', { id, off: true }); assert.equal(off.accounts.find((x) => x.id === id).off, true);
  assert.equal((await a.ret('set-chat', { key: c.key, accountId: id })).e.code, 'bad-request');
  assert.ok(!('off' in (await a.call('account-off', { id, off: false })).accounts.find((x) => x.id === id)));
  assert.equal((await a.ret('account-off', { id: 'nobody', off: true })).e.code, 'failed'); assert.equal((await a.ret('account-off', { id, off: 1 })).e.code, 'bad-request');
  assert.deepEqual(await a.call('chat-around', { key: c.key }), { branch: '', pony: null });
}));

test('notifications through the gateway: the phone gives its token, only a chat it may see is named, a removed phone gets none', () => pc({ env: { TM_FCM_FAKE: '1' } }, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); const h = await p.start(); const id = await p.pair(); const a = await p.phone(id); await a.call('sync', {});
  assert.equal((await a.ret('push-token', { token: 5 })).e.code, 'bad-request'); await a.call('push-token', { token: 'tok' });
  const r = await h.do('push', { title: 'T', body: 'B', key: c.key }); assert.equal(r.sent, 1); assert.equal(r.pushed[0].token, 'tok'); assert.deepEqual(r.pushed[0].data, { chat: c.key });
  assert.ok(!('data' in (await h.do('push', { title: 'T', body: 'B', key: 'claude:nobody' })).pushed[0]));
  p.auth().remove(p.auth().devices()[0].id); assert.equal((await h.do('push', { title: 'T', body: 'B', key: c.key })).sent, 0);
}));
