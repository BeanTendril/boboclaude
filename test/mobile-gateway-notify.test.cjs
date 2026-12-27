// What a phone in the background may rely on for its notifications (Dec 27, 2026; docs/mobile-protocol.md, "Notifications"): with no chat open, a few
// small events tell "done" and "needs you", and after a lost connection `sync` tells the same.
const test = require('node:test');
const assert = require('node:assert/strict');
const { makePc, uuid } = require('./helpers/mobile-rig.cjs');

test('done and needs you reach a phone that has no chat open, by the list alone; so does an answer given elsewhere', async () => {
  const p = makePc({ env: { TM_FAKE_STEP_MS: '1500' } }); try {
    const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const a = await p.phone(await p.pair()); const dev = await p.pair({ name: 'B' }); const b = await p.phone(dev); await b.call('sync', { open: c.key }); await b.call('chat-close', {}); await a.call('sync', {}); const n = b.msgs.length; const of = (d) => d.upsert.find((x) => x.key === c.key);
    await a.call('send', { clientId: uuid(), key: c.key, text: '[STEP] on' }); await b.wait('chats', (d) => of(d) && of(d).state === 'working', 10000, n); await b.wait('chats', (d) => of(d) && of(d).unread && /idle|background/.test(of(d).state), 40000, n);
    const m = b.msgs.length; await a.call('send', { clientId: uuid(), key: c.key, text: '[ASK]' }); const w = of(await b.wait('chats', (d) => of(d) && of(d).state === 'waiting', 20000, m)); assert.equal(w.ask.text, 'Pick one'); assert.deepEqual(w.ask.options, ['Red', 'Blue']);
    await b.close(); const back = await p.phone(dev); const s = (await back.call('sync', {})).chats.find((x) => x.key === c.key); assert.equal(s.state, 'waiting'); assert.equal(s.ask.id, w.ask.id, 'the same ask: told once');
    const k = back.msgs.length; assert.equal((await a.call('answer', { key: c.key, askId: w.ask.id, decision: 'allow', answers: { 'Pick one': 'Red' } })).ok, true); await back.wait('chats', (d) => of(d) && !of(d).ask && of(d).state !== 'waiting', 10000, k);
    const evs = b.msgs.slice(n).filter((x) => x.t === 'ev'); assert.deepEqual([...new Set(evs.map((x) => x.ch))].filter((ch) => ch !== 'accounts'), ['chats'], 'nothing of the chat itself'); assert.ok(evs.length <= 12, evs.length + ' events'); assert.ok(evs.every((x) => JSON.stringify(x).length < 3000));
  } finally { await p.stop(); }
});
