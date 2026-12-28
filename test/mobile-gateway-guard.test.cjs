// What the mobile gateway refuses (Dec 26, 2026; docs/mobile-protocol.md, sections 2, 3 and 5): it can be reached from the internet, so each of
// these is a door somebody will try.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makePc, sleep, until, uuid } = require('./helpers/mobile-rig.cjs');
async function pc(o, f) { const p = makePc(o); try { await f(p); } finally { await p.stop(); } }
const show = (files, caption = '') => ({ type: 'tool_use', id: 'toolu_' + uuid().slice(0, 8), name: 'mcp__tasmeer_multi__send_user_file', input: { files, caption } });

// the calls of Dec 27, 2026, each with an argument that would do something in a chat the phone may use
const NEW = [['changes', {}], ['change-file', { id: 'x' }], ['helper', { id: 'x' }], ['helper-stop', { id: 'x' }], ['chat-organise', { title: 'Mine now' }], ['chat-organise', { archived: true }], ['chat-organise', { pinned: true }], ['compact', {}], ['commands', {}]];

test('unpaired, unconfirmed and removed phones get nothing, also on a socket already open', () => pc({}, async (p) => {
  const c = p.chat('shop', [['secret words', 'hi']]); await p.start(); const good = await p.pair();
  const no = await p.phone({ deviceId: 'ffffffffffff', key: good.key }, { expectReady: false }); assert.equal(no.closed, 4401);
  const wrong = await p.phone({ deviceId: good.deviceId, key: Buffer.alloc(32).toString('base64url') }, { expectReady: false }); assert.equal(wrong.closed, 4401);
  const wait = await p.pair({ confirm: false }); const w = await p.phone(wait, { expectReady: false }); assert.equal(w.closed, 4425);
  const mute = await p.phone(null, { auth: false }); mute.raw({ t: 'call', id: 1, m: 'sync', a: {} }); await sleep(300); assert.deepEqual(mute.msgs.map((m) => m.t), ['hello'], 'a call before the proof is not answered');
  const a = await p.phone(good); await a.call('chat-open', { key: c.key }); const id = (await a.call('devices', {})).devices; assert.deepEqual(id.map((d) => [d.name, d.current]), [['Phone', true]]);
  const n = a.msgs.length; const t = Date.now(); p.auth().remove(good.deviceId); // by another process, as server/mobile-cli.js does
  await until(() => a.closed !== null, 5000, 'the cut'); assert.equal(a.closed, 4403); assert.ok(Date.now() - t < 2500, 'quickly'); assert.equal(a.msgs.slice(n).filter((m) => m.t === 'ev' && m.ch !== 'chats').length, 0);
  assert.equal((await p.phone(good, { expectReady: false })).closed, 4401);
}));

test('a call right after the removal is not answered with data, and tickets of a removed phone are dead', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); const f = path.join(c.cwd, 'a.txt'); fs.writeFileSync(f, 'words'); const s = p.chat('show', [['show', [show([f])]]]); await p.start(); const dev = await p.pair(); const a = await p.phone(dev);
  const page = await a.call('chat-open', { key: s.key }); const file = page.items.find((i) => i.type === 'files').files[0]; const tk = await a.call('file-ticket', { key: s.key, fileId: file.id }); const up = await a.call('upload-ticket', { name: 'x.txt', size: 3, mime: 'text/plain' });
  p.auth().remove(dev.deviceId); const r = await a.ret('sync', {}); assert.equal(r.ok, false);
  assert.equal((await p.request('GET', tk.path)).status, 404); assert.equal((await p.request('POST', up.path, { body: 'abc' })).status, 404);
}));

test('the newer calls are doors of the same house: nothing before the proof, without the yes on the PC, or after the removal', () => pc({}, async (p) => {
  const c = p.chat('shop', [['secret words', 'hi']]); await p.start(); const mute = await p.phone(null, { auth: false }); NEW.forEach(([m, more], i) => mute.raw({ t: 'call', id: i + 1, m, a: { key: c.key, ...more } })); await sleep(300); assert.deepEqual(mute.msgs.map((m) => m.t), ['hello']);
  const w = await p.phone(await p.pair({ confirm: false }), { expectReady: false }); assert.equal(w.closed, 4425);
  for (const [i, [m, more]] of NEW.entries()) { const dev = await p.pair({ name: 'P' + i }); const a = await p.phone(dev); p.auth().remove(dev.deviceId); const r = await a.ret(m, { key: c.key, ...more }); assert.equal(r.ok, false, m); await until(() => a.closed !== null, 3000, 'the cut'); assert.ok(!a.msgs.some((x) => x.t === 'ret' && x.ok), m); }
  const good = await p.phone(await p.pair()); const { chats } = await good.call('sync', {}); assert.deepEqual(chats.map((x) => [x.title, x.pinned]), [['secret words', false]], 'nothing of it was done');
}));

test('a phone can remove another one, which is cut off at once', () => pc({}, async (p) => {
  p.chat('shop', [['hello', 'hi']]); await p.start(); const a = await p.phone(await p.pair({ name: 'A' })); const devB = await p.pair({ name: 'B' }); const b = await p.phone(devB);
  assert.deepEqual(await a.call('device-remove', { id: devB.deviceId }), { removed: true }); await until(() => b.closed !== null, 2000, 'the cut'); assert.equal(b.closed, 4403); assert.deepEqual(await a.call('device-remove', { id: devB.deviceId }), { removed: false });
}));

test('chats that are not in the list are refused in every call: made up, archived, another engine, the new-chat box', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); const arch = p.chat('old', [['put away', 'yes']]); const h = await p.start(); await h.call('organise', { kind: 'archive', key: arch.key, on: true }); const dev = await p.pair(); const first = await p.phone(dev); assert.deepEqual((await first.call('sync', {})).chats.map((x) => x.key), [c.key]);
  for (const key of ['new', 'claude:' + uuid(), 'codex:x', '__proto__', arch.key, '', null, 5, {}]) { const a = await p.phone(dev); for (const [m, more] of [['chat-open', {}], ['send', { clientId: uuid(), text: 'x' }], ['stop', {}], ['set-chat', { accountId: 'c-two' }], ['chat-more', { before: 'x' }], ['unqueue', { id: 'x' }], ['answer', { askId: 'x', decision: 'allow' }], ['file-ticket', { fileId: 'x' }], ['artifacts', {}], ...NEW]) {
    if (m === 'artifacts' && key === null) continue; const r = await a.ret(m, { key, ...more }); assert.equal(r.ok, false, `${m} ${JSON.stringify(key)}`); assert.match(r.e.code, /^(not-found|bad-request)$/);
  } }
  await sleep(200); assert.equal(p.starts().length, 0);
}));

test('only the calls of the contract exist', () => pc({}, async (p) => {
  p.chat('shop', [['hello', 'hi']]); await p.start(); const a = await p.phone(await p.pair());
  for (const m of ['open', 'more', 'act', 'init', 'set-prefs', 'term-open', 'term-run', 'changes-push', 'add-key-account', 'delete-chat', 'pick-folder', 'constructor', '__proto__', 'toString', '', null]) { const r = await a.ret(m, {}); assert.equal(r.ok, false, String(m)); assert.equal(r.e.code, 'not-allowed'); }
  for (const v of [null, [], 'x', 5]) assert.equal((await a.ret('chat-open', v)).e.code, 'bad-request'); a.raw('not json'); a.raw('[]'); a.raw('null'); assert.ok((await a.call('sync', {})).chats);
  a.raw({ t: 'ping', at: 7 }); await until(() => a.msgs.some((m) => m.t === 'pong' && m.at === 7), 3000, 'pong');
  assert.equal((await a.ret('send', { clientId: 'short', key: 'claude:x', text: 'x' })).e.code, 'bad-request');
}));

test('an Origin header, a wrong Host, unknown paths and too big requests are refused', () => pc({}, async (p) => {
  await p.start(); const dev = await p.pair(); const h = await p.request('GET', '/m/health'); assert.deepEqual([h.status, h.json], [200, { ok: true, api: 1 }]);
  assert.equal((await p.request('GET', '/m/health', { host: 'tasmeer.example.com' })).status, 200); assert.equal((await p.request('GET', '/m/health', { host: 'evil.example' })).status, 400);
  assert.equal((await p.request('GET', '/m/health', { headers: { origin: 'https://tasmeer.example.com' } })).status, 403);
  for (const headers of [{ origin: 'https://tasmeer.example.com' }, { host: 'evil.example' }]) assert.ok([400, 403].includes((await p.phone(dev, { headers, expectReady: false })).refused), JSON.stringify(headers));
  for (const x of ['/', '/api/health', '/ws', '/m', '/m/', '/m/file/', '/m/file/abc', '/m/../server/auth.js', '/index.html']) assert.equal((await p.request('GET', x)).status, 404, x);
  assert.equal((await p.request('POST', '/m/pair', { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'x'.repeat(9000) }) })).status, 413);
  assert.equal((await p.request('POST', '/m/pair', { headers: { 'content-type': 'text/plain' }, body: '{}' })).status, 415);
  const big = await p.phone(null, { auth: false }); big.raw({ t: 'auth', device: 'x'.repeat(9000), sig: '' }); await until(() => big.closed !== null, 3000, 'too much before the proof');
  const a = await p.phone(dev); assert.equal((await a.ret('send', { clientId: uuid(), key: 'claude:x', text: 'x'.repeat(300000) })).e.code, 'too-big');
}));

test('pairing needs the phone\'s own value, so that nobody is trusted without the digits; wrong codes at one address lock only it', () => pc({}, async (p) => {
  await p.start(); let { code } = p.auth().newPairing(); assert.deepEqual((await p.pairRaw(code, { cn: null })).json, { error: 'bad' }); assert.equal(p.auth().devices().length, 0, 'not paired without the check');
  for (let i = 0; i < 5; i += 1) assert.deepEqual((await p.pairRaw('AAAA-AAAA', { from: '10.9.9.9, 203.0.113.7' })).json, { error: 'wrong' }); // only the last entry is the proxy's own word
  assert.deepEqual((await p.pairRaw(code, { from: '198.51.100.4, 203.0.113.7' })).json, { error: 'locked' }); const ok = await p.pairRaw(code, { from: '203.0.113.7, 198.51.100.4' }); assert.equal(ok.status, 200); assert.equal(ok.json.pending, true);
}));

test('strangers who hold sockets open or fail proofs do not keep the paired phone out', () => pc({}, async (p) => {
  await p.start(); const dev = await p.pair(); const held = []; const at = (n) => ({ auth: false, headers: { 'x-forwarded-for': `203.0.113.${n}` } });
  for (let i = 0; i < 10; i += 1) held.push(await p.phone(null, at(1))); assert.equal((await p.phone(null, at(1))).refused, 429, 'at most 10 of one address');
  for (let n = 2; n <= 6; n += 1) for (let i = 0; i < 9; i += 1) held.push(await p.phone(null, at(n)));
  for (let i = 0; i < 21; i += 1) await p.phone({ ...dev, key: Buffer.alloc(32).toString('base64url') }, { expectReady: false, headers: { 'x-forwarded-for': '203.0.113.50' } });
  assert.equal((await p.phone(dev, { expectReady: false, headers: { 'x-forwarded-for': '203.0.113.50' } })).closed, 4429);
  const a = await p.phone(dev, { headers: { 'x-forwarded-for': '198.51.100.4' } }); assert.ok((await a.call('sync', {})).accounts.length); for (const h of held) h.ws.terminate();
}));

test('files: only what this chat showed, by a ticket, whole or in part; logins, app data, folders and other chats are refused', () => pc({}, async (p) => {
  const work = path.join(p.tmp, 'files'); fs.mkdirSync(work); const pic = path.join(work, 'a b.png'); fs.writeFileSync(pic, Buffer.from('0123456789')); const own = path.join(work, 'mine.txt'); fs.writeFileSync(own, 'other chat');
  const login = path.join(p.home, '.claude', '.credentials.json'); const prefs = path.join(p.data, 'prefs.json'); const key = path.join(work, 'id_rsa'); fs.writeFileSync(key, 'k'); const env = path.join(work, '.env'); fs.writeFileSync(env, 'A=1');
  let link = null; try { fs.symlinkSync(login, path.join(work, 'nice.txt')); link = path.join(work, 'nice.txt'); } catch { /* no right to make one here */ } const junction = path.join(work, 'dir'); fs.symlinkSync(path.join(p.home, '.claude'), junction, 'junction');
  const bad = [login, prefs, key, env, work, path.join(junction, '.credentials.json'), ...(link ? [link] : []), '\\\\server\\share\\x.png', 'relative.txt'];
  const c = p.chat('shop', [['show me', [show([pic, path.join(work, 'gone.pdf')], 'two files'), show(bad)]]]); const other = p.chat('other', [['show me', [show([own])]]]); await p.start(); const a = await p.phone(await p.pair());
  const items = (await a.call('chat-open', { key: c.key })).items.filter((i) => i.type === 'files'); assert.equal(items[0].caption, 'two files'); const [ref, gone] = items[0].files; assert.deepEqual([ref.name, ref.mime, ref.size, ref.kind, !!ref.missing], ['a b.png', 'image/png', 10, 'image', false]); assert.deepEqual([gone.name, gone.missing], ['gone.pdf', true]);
  assert.ok(!JSON.stringify(items).includes(path.basename(p.tmp)), 'no path');
  const t = await a.call('file-ticket', { key: c.key, fileId: ref.id }); const whole = await p.request('GET', t.path); assert.deepEqual([whole.status, whole.raw.toString()], [200, '0123456789']); assert.equal(whole.headers['x-content-type-options'], 'nosniff'); assert.match(whole.headers['content-disposition'], /^attachment/);
  const part = await p.request('GET', t.path, { headers: { range: 'bytes=2-4' } }); assert.deepEqual([part.status, part.raw.toString(), part.headers['content-range']], [206, '234', 'bytes 2-4/10']); assert.equal((await p.request('GET', t.path, { headers: { range: 'bytes=-3' } })).raw.toString(), '789'); assert.equal((await p.request('GET', t.path, { headers: { range: 'bytes=99-' } })).status, 416);
  assert.equal(items[1].files.length, bad.length); for (const [i, f] of items[1].files.entries()) assert.equal((await a.ret('file-ticket', { key: c.key, fileId: f.id })).ok, false, bad[i]); assert.equal((await a.ret('file-ticket', { key: c.key, fileId: gone.id })).ok, false);
  const foreign = (await a.call('chat-open', { key: other.key })).items.find((i) => i.type === 'files').files[0]; assert.equal((await a.ret('file-ticket', { key: c.key, fileId: foreign.id })).e.code, 'not-found', 'a file of another chat'); assert.ok((await a.call('file-ticket', { key: other.key, fileId: foreign.id })).path);
  assert.deepEqual((await a.call('artifacts', { key: other.key })).artifacts.map((x) => [x.key, x.file.name]), [[other.key, 'mine.txt']]); assert.ok((await a.call('artifacts', {})).artifacts.some((x) => x.file.name === 'a b.png'));
}));

test('uploads: by a ticket used once, no bigger than said, given to the chat as an attachment and shown by name only', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const a = await p.phone(await p.pair()); const b = await p.phone(await p.pair({ name: 'B' })); const bytes = Buffer.from('hello file');
  for (const bad of [{ name: 'x', size: 26 * 1024 * 1024, mime: 'x/y' }, { name: 'x', size: -1, mime: 'x/y' }, { name: 'x', size: '5', mime: 'x/y' }]) assert.equal((await a.ret('upload-ticket', bad)).ok, false);
  const ask = () => a.call('upload-ticket', { name: '..\\..\\my notes.txt', size: bytes.length, mime: 'text/plain' }); const t = await ask(); const r = await p.request('POST', t.path, { body: bytes }); assert.equal(r.status, 200); assert.equal((await p.request('POST', t.path, { body: bytes })).status, 404, 'once');
  assert.equal((await p.request('POST', (await ask()).path, { body: Buffer.alloc(50) })).status, 413); await a.call('chat-open', { key: c.key });
  assert.equal((await b.ret('send', { clientId: uuid(), key: c.key, text: 'x', attachments: [r.json.id] })).ok, false, 'an upload of another phone'); assert.equal((await a.ret('send', { clientId: uuid(), key: c.key, text: 'x', attachments: ['C:\\Windows\\win.ini'] })).ok, false);
  await a.call('send', { clientId: uuid(), key: c.key, text: 'look', attachments: [r.json.id] }); const it = (await a.wait('items', (d) => d.upsert.some((i) => i.type === 'user' && i.text === 'look'))).upsert.find((i) => i.type === 'user'); assert.deepEqual(it.files.map((f) => f.name), ['my notes.txt']);
  const saved = /- (.+my notes\.txt)/.exec(p.userTexts(c).pop())[1]; assert.equal(path.dirname(saved), path.join(p.data, 'attachments')); assert.equal(fs.readFileSync(saved, 'utf8'), 'hello file'); const tk = await a.call('file-ticket', { key: c.key, fileId: it.files[0].id }); assert.equal((await p.request('GET', tk.path)).raw.toString(), 'hello file');
}));

test('what the accounts look like on the phone: names, models and limits, nothing of the login', () => pc({}, async (p) => {
  await p.start(); const a = await p.phone(await p.pair()); const { accounts } = await a.call('sync', {}); const x = accounts.find((y) => y.id === 'main-claude'); assert.deepEqual(Object.keys(x).sort(), ['checkedAt', 'efforts', 'engine', 'id', 'label', 'limits', 'models', 'signedIn']);
  assert.deepEqual(x.limits.map((l) => [l.id, l.usedPct]), [['5h', 10], ['week', 30]]); assert.ok(x.efforts.includes('high')); assert.equal(typeof x.models[0].label, 'string');
}));

test('a message that was taken keeps its answer when its chat has gone meanwhile', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const dev = await p.pair(); const a = await p.phone(dev); const m = { clientId: uuid(), key: c.key, text: 'once' }; assert.equal((await a.call('send', m)).status, 'sent');
  await until(() => p.userTexts(c).includes('once') && p.linesOf(c).some((e) => JSON.stringify(e).includes('ANSWER once')), 8000, 'the answer'); await p.host.do('quit').catch(() => {}); await p.host.gone(); fs.rmSync(c.file); await p.start(); const b = await p.phone(dev);
  assert.deepEqual(await b.call('send', m), { status: 'sent', key: c.key }); assert.equal((await b.ret('send', { ...m, clientId: uuid() })).e.code, 'not-found');
}));
