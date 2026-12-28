// The phone as a second client of the desktop's own hub (Dec 26, 2026; docs/mobile-protocol.md): a real hub and gateway in a child process with
// the fake Claude Code, and phones that speak the protocol over the socket. Nothing here reaches a real chat or account.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makePc, sleep, until, uuid, screen } = require('./helpers/mobile-rig.cjs');

async function pc(o, f) { const p = makePc(o); try { await f(p); } finally { await p.stop(); } }
const texts = (items, type) => items.filter((i) => i.type === type).map((i) => i.text.trim());
const idle = (phone, key, from = 0) => phone.wait('chats', (d) => d.upsert.some((c) => c.key === key && c.state === 'idle'), 15000, from);

test('an existing chat opens, and a message from the phone lands in the same history file and the same chat', () => pc({}, async (p) => {
  const c = p.chat('shop', [['Plan the shed', 'Base, frame, roof.'], ['And the door?', 'Last.']]);
  await p.start(); const ph = await p.phone(await p.pair());
  const s = await ph.call('sync', {});
  const chat = s.chats.find((x) => x.key === c.key); assert.ok(chat, 'the chat is listed');
  assert.deepEqual([chat.title, chat.folder, chat.engine, chat.accountId, chat.state], ['Plan the shed', 'shop', 'claude', 'main-claude', 'idle']);
  assert.ok(!JSON.stringify(s).includes(p.tmp.split(path.sep).pop()), 'no path of the PC in what the phone gets');
  const page = await ph.call('chat-open', { key: c.key }); const sc = screen(ph, page);
  assert.deepEqual(texts(page.items, 'user'), ['Plan the shed', 'And the door?']); assert.deepEqual(texts(page.items, 'assistant'), ['Base, frame, roof.', 'Last.']);
  const id = uuid(); const r = await ph.call('send', { clientId: id, key: c.key, text: 'And paint?' });
  assert.deepEqual(r, { status: 'sent', key: c.key });
  await until(() => texts(sc.items(), 'assistant').includes('ANSWER And paint?'), 10000, 'the answer on the phone');
  await idle(ph, c.key, 0);
  assert.equal(sc.items().filter((i) => i.type === 'user' && i.text === 'And paint?').length, 1);
  assert.equal(sc.items().find((i) => i.text === 'And paint?').clientId, id, 'the phone knows its own message again');
  assert.deepEqual(p.userTexts(c), ['Plan the shed', 'And the door?', 'And paint?'], 'the same file');
  assert.equal(fs.readdirSync(path.dirname(c.file)).filter((f) => f.endsWith('.jsonl')).length, 1, 'no second file');
  assert.equal(p.starts().length, 1); assert.ok(p.starts()[0].argv.includes(c.id), 'it resumed that chat');
  const again = await ph.call('chat-open', { key: c.key });
  assert.deepEqual(again.items.map((i) => i.id), sc.items().map((i) => i.id), 'the same ids live and reopened');
}));

test('ids stay the same after the host starts again, and older messages come page by page without a hole or a double', () => pc({}, async (p) => {
  const turns = Array.from({ length: 260 }, (_x, i) => ['question ' + i, 'answer ' + i]); const c = p.chat('long', turns); const dev = await (async () => { await p.start(); return p.pair(); })();
  const read = async () => { const ph = await p.phone(dev); const pg = await ph.call('chat-open', { key: c.key }); assert.ok(pg.items.length <= 100, 'a page is small'); let all = pg.items; let { more, before } = pg; while (more) { const m = await ph.call('chat-more', { key: c.key, before }); all = [...m.items, ...all]; ({ more, before } = m); } return all; };
  const one = await read(); assert.deepEqual(one.map((i) => i.text), turns.flat()); assert.equal(new Set(one.map((i) => i.id)).size, one.length);
  await p.host.do('quit').catch(() => {}); await p.host.gone(); await p.start();
  assert.deepEqual((await read()).map((i) => i.id), one.map((i) => i.id));
}));

test('two clients sending at the same moment: one Claude process, and both messages are answered', () => pc({ env: { TM_FAKE_STEP_MS: '1200' } }, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const a = await p.phone(await p.pair()); const b = await p.phone(await p.pair({ name: 'Tablet' }));
  const [ra, rb] = await Promise.all([a.call('send', { clientId: uuid(), key: c.key, text: '[STEP] from A' }), b.call('send', { clientId: uuid(), key: c.key, text: '[STEP] from B' })]);
  const how = [ra.status, rb.status].sort(); assert.ok(how.includes('sent') && (how.includes('sent-in') || how.includes('queued')), how.join());
  await until(() => { const u = JSON.stringify(p.linesOf(c)); return /from A/.test(u) && /from B/.test(u) && /STEP DONE/.test(u); }, 15000, 'both in the history');
  await until(async () => (await a.call('chats', {})).chats.find((x) => x.key === c.key).state === 'idle', 15000, 'the end');
  const said = p.userTexts(c).join('\n'); assert.equal(said.split('from A').length, 2, 'A once'); assert.equal(said.split('from B').length, 2, 'B once');
  assert.equal(p.starts().length, 1, 'one process');
}));

test('the desktop and the phone sending at the same moment start one process too', () => pc({ env: { TM_FAKE_STEP_MS: '1000' } }, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); const h = await p.start(); const a = await p.phone(await p.pair());
  const [d, r] = await Promise.all([h.call('send', c.key, '[STEP] desk'), a.call('send', { clientId: uuid(), key: c.key, text: 'pocket' })]);
  assert.ok([d, r.status].includes('sent')); await until(() => /pocket/.test(JSON.stringify(p.linesOf(c))) && /desk/.test(JSON.stringify(p.linesOf(c))), 15000, 'both'); await sleep(500);
  assert.equal(p.starts().length, 1);
}));

test('the same clientId twice, at once and after a restart: one message and the same answer', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const dev = await p.pair(); const a = await p.phone(dev); const b = await p.phone(dev); const m = { clientId: uuid(), key: c.key, text: 'only once' };
  const [x, y] = await Promise.all([a.call('send', m), b.call('send', m)]); assert.deepEqual(x, y); assert.equal(x.status, 'sent');
  await until(() => p.userTexts(c).includes('only once'), 10000, 'the message'); assert.deepEqual(await a.call('send', m), x);
  await until(async () => (await a.call('chats', {})).chats[0].state === 'idle', 10000, 'the end');
  await p.host.do('quit').catch(() => {}); await p.host.gone(); await p.start();
  const again = await p.phone(dev); assert.deepEqual(await again.call('send', m), x); await sleep(600);
  assert.equal(p.userTexts(c).filter((t) => t === 'only once').length, 1); assert.equal(p.starts().length, 1);
}));

test('the host died between starting a send and noting its result: found in the chat it is "sent", not found it is "uncertain", and never sent again by itself', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi'], ['it did arrive', 'yes']]); await p.start(); const dev = await p.pair(); await p.host.do('quit').catch(() => {}); await p.host.gone();
  const { shaOf } = require('../server/mobile/sends.js'); const there = uuid(); const lost = uuid(); const at = Date.now() - 25 * 3600e3;
  fs.writeFileSync(path.join(p.data, 'mobile-sends.json'), JSON.stringify({ [there]: { key: c.key, at, sha: shaOf('it did arrive') }, [lost]: { key: c.key, at: Date.now(), sha: shaOf('it never did') } }));
  await p.start(); const a = await p.phone(dev);
  assert.equal((await a.call('send', { clientId: there, key: c.key, text: 'it did arrive' })).status, 'sent');
  assert.equal((await a.call('send', { clientId: lost, key: c.key, text: 'it never did' })).status, 'uncertain');
  await sleep(400); assert.equal(p.starts().length, 0);
}));

test('a message that waits is on the disk before the phone hears "queued": a PC that dies right then still sends it', () => pc({ env: { TM_FAKE_STEP_MS: '30000' } }, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const dev = await p.pair(); const a = await p.phone(dev);
  await a.call('send', { clientId: uuid(), key: c.key, text: '[STEP] long' }); await until(() => p.starts().length === 1, 5000, 'the run');
  await a.call('set-chat', { key: c.key, accountId: 'c-two' }); // other settings than the reply that runs: the next message waits for it
  assert.equal((await a.call('send', { clientId: uuid(), key: c.key, text: 'do not lose me' })).status, 'queued'); await p.host.do('die').catch(() => {}); await p.host.gone();
  assert.match(JSON.stringify(JSON.parse(fs.readFileSync(path.join(p.data, 'prefs.json'), 'utf8')).queue), /do not lose me/);
}));

test('a phone that drops off gets by sync what happened meanwhile, also a background task that ended while no phone was there', () => pc({ env: { TM_FAKE_HELPER_MS: '1500' } }, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const dev = await p.pair(); const a = await p.phone(dev); await a.call('chat-open', { key: c.key });
  await a.call('send', { clientId: uuid(), key: c.key, text: '[BG] start a helper' });
  await a.wait('live', (d) => d.background.some((t) => t.state === 'running' && t.title === 'sleeper'), 10000); a.ws.terminate();
  await until(() => /HELPER DONE/.test(fs.readFileSync(c.file, 'utf8')), 15000, "Claude's follow-up with nobody watching"); await sleep(300);
  const b = await p.phone(dev); const s = await b.call('sync', { open: c.key });
  assert.deepEqual(texts(s.open.items, 'assistant').slice(-2), ['LAUNCHED', 'HELPER DONE']); assert.equal(s.open.live, null);
  assert.equal(s.open.background.find((t) => t.title === 'sleeper').state, 'ok');
  await b.call('send', { clientId: uuid(), key: c.key, text: 'still there?' }); await b.wait('items', (d) => d.upsert.some((i) => i.text === 'ANSWER still there?'));
}));

test('a used-up account: the chat goes on on the other Claude account, same key and history, with a switch item that is still there later', () => pc({ env: { TM_FAKE_LIMIT_FOR: 'main' } }, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const dev = await p.pair(); const a = await p.phone(dev); await a.call('chat-open', { key: c.key });
  assert.equal((await a.call('send', { clientId: uuid(), key: c.key, text: '[LIMIT] go on' })).status, 'sent');
  const sw = (await a.wait('items', (d) => d.upsert.some((i) => i.type === 'switch'), 15000)).upsert.find((i) => i.type === 'switch');
  assert.deepEqual([sw.from, sw.to, sw.why, sw.resumed], ['Claude', 'Claude two', 'limit', 'resent']);
  await a.wait('items', (d) => d.upsert.some((i) => i.text === 'ANSWER  go on'.replace('  ', ' ')), 15000);
  await until(async () => (await a.call('chats', {})).chats[0].state === 'idle', 10000, 'the end');
  assert.equal((await a.call('chats', {})).chats.find((x) => x.key === c.key).accountId, 'c-two'); assert.equal((await a.call('chats', {})).chats.length, 1);
  assert.ok(p.starts()[1].env.CLAUDE_CONFIG_DIR.includes('c-two')); assert.ok(p.starts()[1].argv.includes(c.id));
  await p.host.do('quit').catch(() => {}); await p.host.gone(); await p.start(); const b = await p.phone(dev); const pg = await b.call('chat-open', { key: c.key });
  assert.deepEqual(pg.items.filter((i) => i.type === 'switch'), [sw]); assert.equal(pg.items[0].text, 'hello');
}));

test('a reply that fails leaves an error the phone still finds when it comes back', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const dev = await p.pair(); const a = await p.phone(dev); await a.call('send', { clientId: uuid(), key: c.key, text: '[ERR] x' }); a.ws.terminate();
  const b = await p.phone(dev); await until(async () => (await b.call('chat-open', { key: c.key })).items.some((i) => i.type === 'error' && /boom/.test(i.text)), 10000, 'the error');
}));

test('the desktop and the phone on different chats: neither changes what the other shows', () => pc({}, async (p) => {
  const one = p.chat('one', [['first chat', 'yes']]); const two = p.chat('two', [['second chat', 'yes']]); const h = await p.start(); const a = await p.phone(await p.pair());
  await h.call('open', one.key); const draft = JSON.stringify((await h.events('chat-prefs')).filter((d) => d.key === 'new').pop() || null); const from = await h.do('count');
  await a.call('chat-open', { key: two.key }); await a.call('set-chat', { key: two.key, accountId: 'c-two' }); await a.call('send', { clientId: uuid(), key: two.key, text: 'to two' }); await a.wait('items', (d) => d.upsert.some((i) => /ANSWER to two/.test(i.text || '')));
  const f = (await a.call('sync', {})).folders.find((x) => x.name === 'two'); await a.call('chat-new', { clientId: uuid(), folderId: f.id, accountId: 'c-two', text: 'a new one' }); await sleep(1500);
  for (const ch of ['view', 'select', 'append', 'prepend']) assert.deepEqual((await h.events(ch, from)).map((d) => d.key || d), [], 'the window got no ' + ch);
  assert.equal((await h.events('chat-prefs', from)).some((d) => d.key === 'new'), false, 'the new-chat box is as it was: ' + draft);
  const n = a.msgs.length; await h.call('open', one.key); await h.call('send', one.key, 'to one'); await until(() => p.userTexts(one).includes('to one'), 10000, 'the desktop send'); await sleep(1200);
  assert.deepEqual(a.msgs.slice(n).filter((m) => m.t === 'ev' && /^(items|live|queue|reset)$/.test(m.ch)).map((m) => m.d.key), [], 'the phone got nothing of the other chat');
  assert.ok((await h.events('append', from)).some((d) => d.key === one.key), 'and the window follows its own');
}));

test('a new chat from the phone: in a folder that has chats, without full access unless it was asked for, also when Claude is started for it again', () => pc({}, async (p) => {
  p.chat('shop', [['hello', 'hi']]); await p.start(); const a = await p.phone(await p.pair()); const s = await a.call('sync', {}); assert.deepEqual(s.folders.map((f) => f.name), ['shop']);
  const base = { folderId: s.folders[0].id, accountId: 'main-claude', text: 'start here' };
  for (const bad of [{ mode: 'root' }, { folderId: 'C:\\Windows' }, { accountId: 'nobody' }, { model: 'x; rm -rf' }, { effort: 'nonsense' }]) assert.equal((await a.ret('chat-new', { clientId: uuid(), ...base, ...bad })).ok, false, JSON.stringify(bad));
  const r = await a.call('chat-new', { clientId: uuid(), ...base }); assert.equal(r.status, 'sent'); await a.call('chat-open', { key: r.key }); await a.wait('items', (d) => d.upsert.some((i) => i.text === 'ANSWER start here'));
  await until(async () => (await a.call('chats', {})).chats.find((x) => x.key === r.key).state === 'idle', 10000, 'the end'); assert.equal((await a.call('chats', {})).chats.find((x) => x.key === r.key).mode, 'edit');
  await a.call('send', { clientId: uuid(), key: r.key, text: 'second' }); await a.wait('items', (d) => d.upsert.some((i) => i.text === 'ANSWER second')); // by the same process, when that still lives
  await p.host.do('quit').catch(() => {}); await p.host.gone(); await p.start(); const b = await p.phone(await p.pair()); await b.call('chat-open', { key: r.key }); const n = p.starts().length; await b.call('send', { clientId: uuid(), key: r.key, text: 'third' }); await until(() => p.starts().length > n, 10000, 'a start of its own');
  for (const x of p.starts()) { assert.equal(x.argv[x.argv.indexOf('--permission-mode') + 1], 'acceptEdits'); assert.ok(!x.argv.join(' ').includes('dangerously')); }
}));

test('a question and a permission are answered from the phone, once; an ask of another chat is not reached through this one', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); const other = p.chat('other', [['x', 'y']]); await p.start(); const a = await p.phone(await p.pair()); await a.call('chat-open', { key: c.key });
  await a.call('send', { clientId: uuid(), key: c.key, text: '[ASK]' }); const ask = (await a.wait('live', (d) => d.live && d.live.ask)).live.ask;
  assert.equal(ask.kind, 'question'); assert.deepEqual(ask.questions[0].options.map((o) => o.label), ['Red', 'Blue']); assert.equal((await a.call('chats', {})).chats.find((x) => x.key === c.key).state, 'waiting');
  assert.deepEqual(await a.call('answer', { key: other.key, askId: ask.id, decision: 'allow', answers: { 'Pick one': 'Blue' } }), { ok: false });
  assert.deepEqual(await a.call('answer', { key: c.key, askId: ask.id, decision: 'allow', answers: { 'Pick one': 'Blue' } }), { ok: true });
  assert.deepEqual(await a.call('answer', { key: c.key, askId: ask.id, decision: 'deny' }), { ok: false }, 'answered already'); await a.wait('items', (d) => d.upsert.some((i) => i.text === 'PICKED Blue'));
}));

test('waiting messages show, can be taken back, and Stop ends the reply', () => pc({ env: { TM_FAKE_STEP_MS: '20000' } }, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const a = await p.phone(await p.pair()); await a.call('chat-open', { key: c.key }); await a.call('send', { clientId: uuid(), key: c.key, text: '[STEP] long' });
  const step = (await a.wait('live', (d) => d.live && d.live.steps.length)).live.steps[0]; assert.deepEqual([step.id, step.type, step.kind, step.state], ['t:toolu_step', 'step', 'shell', 'running']);
  await a.call('set-chat', { key: c.key, accountId: 'c-two' }); assert.equal((await a.call('send', { clientId: uuid(), key: c.key, text: 'later' })).status, 'queued');
  const q = await a.wait('queue', (d) => d.queue.length === 1); assert.equal(q.queue[0].text, 'later'); assert.deepEqual(await a.call('unqueue', { key: c.key, id: q.queue[0].id }), { removed: true }); assert.deepEqual(await a.call('unqueue', { key: c.key, id: q.queue[0].id }), { removed: false });
  const n = a.msgs.length; await a.call('stop', { key: c.key }); await a.wait('live', (d) => d.live === null, 8000, n);
}));

test('a chat taken back on the PC: the phone is told to open it again', () => pc({}, async (p) => {
  const c = p.chat('shop', [['one', 'A'], ['two', 'B']]); await p.start(); const a = await p.phone(await p.pair()); await a.call('chat-open', { key: c.key });
  const l = p.linesOf(c); const e = { ...l[2], uuid: uuid(), parentUuid: l[1].uuid, message: { role: 'user', content: 'two, better' }, timestamp: new Date().toISOString() }; fs.appendFileSync(c.file, JSON.stringify(e) + '\n');
  await a.wait('reset', (d) => d.key === c.key); assert.deepEqual(texts((await a.call('chat-open', { key: c.key })).items, 'user'), ['one', 'two, better']);
}));

test('a phone that reopens a chat hears of the end of a reply, also when it looked idle the last time', () => pc({ env: { TM_FAKE_STEP_MS: '1500' } }, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const dev = await p.pair(); const a = await p.phone(dev); await a.call('chat-open', { key: c.key }); await a.call('send', { clientId: uuid(), key: c.key, text: 'short' });
  await a.wait('live', (d) => d.live !== null); await a.wait('live', (d) => d.live === null); await a.close(); // the last picture it was sent: nothing runs
  await p.host.call('open', c.key); await p.host.call('send', c.key, '[STEP] long'); const b = await p.phone(dev); await until(async () => (await b.call('chat-open', { key: c.key })).live, 5000, 'the running reply'); await sleep(400); const n = b.msgs.length; // in the silent step
  await b.wait('live', (d) => d.live === null, 8000, n - 1);
}));

test('the first sync brings the chats once: not again as events', () => pc({}, async (p) => {
  for (let i = 0; i < 5; i += 1) p.chat('shop' + i, [['hello ' + i, 'hi']]); await p.start(); const a = await p.phone(await p.pair()); assert.equal((await a.call('sync', {})).chats.length, 5); await sleep(400);
  assert.deepEqual(a.evs('chats').flatMap((d) => d.upsert.map((x) => x.key)), []);
}));

test('one switch is one line, one error is one line: live, opened again and after a restart, with the same id', () => pc({ env: { TM_FAKE_LIMIT_FOR: 'main' } }, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const dev = await p.pair(); const a = await p.phone(dev); const page = await a.call('chat-open', { key: c.key }); const live = screen(a, page); const of = (items, type) => items.filter((i) => i.type === type);
  await a.call('send', { clientId: uuid(), key: c.key, text: '[LIMITSTEP] a longer one' }); await until(async () => p.starts().length === 2 && (await a.call('chats', {})).chats[0].state === 'idle', 15000, 'the end on the other account'); await sleep(1200);
  const shown = live.items(); const sw = of(shown, 'switch'); assert.equal(sw.length, 1, JSON.stringify(shown)); assert.deepEqual([sw[0].from, sw[0].to, sw[0].why, sw[0].resumed], ['Claude', 'Claude two', 'limit', 'carried']); assert.ok(of(shown, 'error').length <= 1);
  const same = async (x) => { const { items } = await x.call('chat-open', { key: c.key }); assert.deepEqual(of(items, 'switch'), sw); assert.deepEqual(of(items, 'error'), of(shown, 'error')); }; await same(a);
  await p.host.do('quit').catch(() => {}); await p.host.gone(); await p.start(); await same(await p.phone(dev));
}));

test('a limit with nowhere to go: the error stands once, though the history file has it too', () => pc({ env: { TM_FAKE_LIMIT_FOR: 'main', TM_FAKE_FIVE_HOUR_STOP: '1' }, usage: { 'c-two': 100 } }, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const dev = await p.pair(); const a = await p.phone(dev); const live = screen(a, await a.call('chat-open', { key: c.key })); await a.call('send', { clientId: uuid(), key: c.key, text: '[LIMIT] go on' });
  await until(() => live.items().some((i) => i.type === 'error'), 10000, 'the error'); await sleep(1500); const errors = live.items().filter((i) => i.type === 'error'); assert.equal(errors.length, 1, JSON.stringify(errors)); assert.ok(p.linesOf(c).some((l) => l.message && l.message.model === '<synthetic>'), 'the file has it as well');
  const same = async (x) => assert.deepEqual((await x.call('chat-open', { key: c.key })).items.filter((i) => i.type === 'error'), errors); await same(a); await p.host.do('quit').catch(() => {}); await p.host.gone(); await p.start(); await same(await p.phone(dev));
}));

test('finished steps come with their end and output, and only the phone gets them: the window\'s events stay as they were', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', [{ type: 'tool_use', id: 'toolu_9', name: 'Bash', input: { command: 'npm test' } }]]]); const last = p.linesOf(c).pop();
  fs.appendFileSync(c.file, JSON.stringify({ ...last, type: 'user', uuid: uuid(), parentUuid: last.uuid, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_9', is_error: true, content: 'Exit code 3\n2 tests failed' }] } }) + '\n');
  await p.start(); const a = await p.phone(await p.pair()); const page = await a.call('chat-open', { key: c.key }); const live = screen(a, page); const from = await p.host.do('count'); await p.host.call('open', c.key);
  const st = page.items.find((i) => i.type === 'step'); assert.deepEqual([st.id, st.kind, st.state, st.exitCode, st.output], ['t:toolu_9', 'test', 'error', 3, '2 tests failed']);
  await a.call('send', { clientId: uuid(), key: c.key, text: '[LIMITSTEP] run' }); await until(() => p.linesOf(c).some((l) => JSON.stringify(l).includes('tool_result') || JSON.stringify(l).includes('ANSWER')), 10000, 'the end'); await sleep(1000);
  for (const ch of ['append', 'view']) for (const d of await p.host.events(ch, from)) for (const i of d.items || []) assert.ok(!('attached' in i) && i.role !== 'result' && !('step' in i), 'nothing of the phone in the window: ' + JSON.stringify(i));
  assert.ok(live.items().length > 2);
}));

test('one Claude account only (claude-preference.json): the phone sees it, and cannot put a chat on another one', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); fs.writeFileSync(path.join(p.data, 'claude-preference.json'), JSON.stringify({ accountId: 'c-two', only: true })); await p.start(); const a = await p.phone(await p.pair()); const s = await a.call('sync', {}); const now = async (key) => (await a.call('chats', {})).chats.find((x) => x.key === key).accountId;
  assert.equal(s.chats[0].accountId, 'c-two', 'the account that will answer'); const no = async (m, x) => { const r = await a.ret(m, x); assert.equal(r.ok, false); assert.equal(r.e.code, 'not-allowed'); assert.match(r.e.message, /Claude two/); };
  await no('set-chat', { key: c.key, accountId: 'main-claude' }); const base = { folderId: s.folders[0].id, text: 'start' }; await no('chat-new', { clientId: uuid(), ...base, accountId: 'main-claude' }); await sleep(300); assert.equal(p.starts().length, 0);
  assert.equal((await a.call('set-chat', { key: c.key, model: 'opus' })).chat.accountId, 'c-two', 'another model is no other account'); await a.call('send', { clientId: uuid(), key: c.key, text: 'one' }); await until(() => p.starts().length === 1, 10000, 'the run'); assert.ok(p.starts()[0].env.CLAUDE_CONFIG_DIR.includes('c-two'));
  const n = await a.call('chat-new', { clientId: uuid(), ...base, accountId: 'c-two' }); await no('set-chat', { key: n.key, accountId: 'main-claude' }); assert.equal((await a.call('set-chat', { key: n.key, accountId: 'main-codex' })).chat.accountId, 'main-codex', 'GPT is not locked'); await no('set-chat', { key: n.key, accountId: 'main-claude' }); assert.equal(await now(n.key), 'main-codex');
  await until(() => p.starts().length === 2, 10000, 'the new chat'); for (const x of p.starts()) assert.ok(x.env.CLAUDE_CONFIG_DIR.includes('c-two'));
}));

test('a message sent into a reply is told as waiting when it goes in, when Claude has read it and when it is taken back, to every phone that has the chat open', () => pc({ env: { TM_FAKE_STEP_MS: '2500' } }, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const a = await p.phone(await p.pair()); const b = await p.phone(await p.pair({ name: 'B' })); for (const x of [a, b]) await x.call('chat-open', { key: c.key }); const texts = (d) => d.queue.map((q) => q.text).join();
  await a.call('send', { clientId: uuid(), key: c.key, text: '[STEP] go' }); await a.wait('live', (d) => d.live && d.live.steps.length === 1); assert.equal((await a.call('send', { clientId: uuid(), key: c.key, text: 'read me' })).status, 'sent-in'); assert.equal((await a.call('send', { clientId: uuid(), key: c.key, text: 'not me' })).status, 'sent-in');
  const q = await a.wait('queue', (d) => texts(d) === 'read me,not me', 1500); await b.wait('queue', (d) => texts(d) === 'read me,not me', 1500); const late = await p.phone(await p.pair({ name: 'C' })); assert.equal(texts(await late.call('chat-open', { key: c.key })), 'read me,not me');
  const n = [a, b, late].map((x) => x.msgs.length); assert.deepEqual(await b.call('unqueue', { key: c.key, id: q.queue[1].id }), { removed: true }); for (const [i, x] of [a, b, late].entries()) await x.wait('queue', (d) => texts(d) === 'read me', 1500, n[i]);
  const all = await Promise.all([a, b, late].map((x, i) => x.wait('queue', (d) => !d.queue.length, 10000, n[i]).then(() => x.evs('queue').map(texts)))); assert.deepEqual(all[2], ['read me', ''], 'each picture once'); assert.ok((await a.call('chat-open', { key: c.key })).items.some((i) => i.type === 'user' && i.text === 'read me')); assert.ok(!p.userTexts(c).includes('not me'));
}));
