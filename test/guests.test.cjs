// Working together (Dec 28, 2026; docs/guests.md): what a guest may do and see.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makePc, until } = require('./helpers/mobile-rig.cjs');
const ORIGIN = 'https://tasmeer.example.com';
async function pc(f) { const p = makePc(); try { await f(p); } finally { await p.stop(); } }
const api = (p, m, a, cookie, headers = {}) => p.request('POST', '/m/g/api', { host: 'tasmeer.example.com', headers: { origin: ORIGIN, 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers }, body: JSON.stringify({ m, a }) });
async function join(p, cwd, name = 'Pat') {
  const { token } = await p.host.do('guests', 'invite', cwd); const r = await api(p, 'join', { token, name }); assert.equal(r.status, 200, r.raw);
  const cookie = String(r.headers['set-cookie']).split(';')[0]; const [w] = (await p.host.do('guests', 'status')).guests; return { token, cookie, id: w.id };
}

test('a link works once, the PC says yes, and only the shared folder is seen', () => pc(async (p) => {
  const shop = p.chat('shop', [['hello', 'hi there']]); const other = p.chat('other', [['private', 'things']]); await p.start();
  const g = await join(p, shop.cwd);
  assert.equal((await api(p, 'join', { token: g.token, name: 'Eve' })).status, 403, 'used once');
  assert.deepEqual((await api(p, 'state', {}, g.cookie)).json, { waiting: true, name: 'Pat' }, 'nothing before the yes');
  assert.equal((await api(p, 'send', { key: shop.key, text: 'x' }, g.cookie)).status, 403);
  await p.host.do('guests', 'confirm', g.id);
  const s = (await api(p, 'state', { key: shop.key }, g.cookie)).json;
  assert.deepEqual(s.chats.map((c) => c.key), [shop.key]);
  assert.deepEqual(s.open.items.map((i) => [i.who, i.text]), [['Host', 'hello'], ['Claude', 'hi there']]);
  assert.ok(!JSON.stringify(s).includes(p.tmp.replace(/\\/g, '\\\\')), 'no path of the PC');
  assert.equal((await api(p, 'state', { key: other.key }, g.cookie)).json.open, null);
  assert.equal((await api(p, 'send', { key: other.key, text: 'x' }, g.cookie)).status, 404);
  assert.equal((await api(p, 'todo', { key: other.key, op: 'add', text: 'x' }, g.cookie)).status, 404);
  assert.equal((await api(p, 'devices', {}, g.cookie)).status, 404, 'none of the phone calls');
  await p.host.do('guests', 'remove', g.id);
  assert.equal((await api(p, 'state', {}, g.cookie)).status, 401, 'out at once');
}));

test('other sites cannot call it, and a guest is no paired phone', () => pc(async (p) => {
  const c = p.chat('shop', [['a', 'b']]); await p.start(); const g = await join(p, c.cwd);
  assert.equal((await api(p, 'state', {}, g.cookie, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await p.request('POST', '/m/g/api', { host: 'tasmeer.example.com', headers: { 'content-type': 'application/json', cookie: g.cookie }, body: '{"m":"state","a":{}}' })).status, 403, 'no Origin');
  assert.equal(p.auth().devices().length + p.auth().pending().length, 0);
  const page = await p.request('GET', '/m/g/', { host: 'tasmeer.example.com' });
  assert.equal(page.status, 200); assert.match(page.headers['content-security-policy'], /default-src 'none'; script-src 'sha256-/);
}));

const PRE = '[Tasmeer Multi: message from the chat "Pat (guest)" (guest)]\n\n';
test('a guest\'s message goes as if the owner sent it from the phone: the chat\'s own account and mode, with the guest\'s name on it', () => pc(async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const g = await join(p, c.cwd); await p.host.do('guests', 'confirm', g.id);
  await p.host.call('set-prefs', c.key, { accountId: 'c-two', mode: 'ask' });
  assert.equal((await api(p, 'send', { key: c.key, text: 'do it' }, g.cookie)).json.status, 'sent');
  await until(() => p.userTexts(c).length === 2, 15000, 'the message'); assert.equal(p.userTexts(c)[1], PRE + 'do it');
  const { argv } = p.starts().at(-1); assert.equal(argv[argv.indexOf('--permission-mode') + 1], 'default');
  await until(async () => (await api(p, 'state', {}, g.cookie)).json.chats[0].state === 'idle', 15000, 'the end');
  const s = (await api(p, 'state', { key: c.key }, g.cookie)).json; assert.deepEqual(s.open.items.filter((i) => i.text === 'do it').map((i) => i.who), ['Pat (guest)']);
}));

test('while a reply runs, a guest\'s message goes into it, as from the phone', () => pc(async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start({ TM_FAKE_STEP_MS: '1500' }); const g = await join(p, c.cwd); await p.host.do('guests', 'confirm', g.id);
  await p.host.call('send', c.key, '[STEP] a long step'); await until(async () => (await p.host.events('live')).some((x) => x.live && x.live.running && x.live.running.length), 10000, 'the step');
  assert.equal((await api(p, 'send', { key: c.key, text: 'mine' }, g.cookie)).json.status, 'sent-in');
  assert.deepEqual((await api(p, 'state', { key: c.key }, g.cookie)).json.open.queue.map((q) => q.text), ['mine']); assert.equal(p.starts().length, 1);
}));

test('the to-do list is one list for both, and a guest can run the ticked ones', () => pc(async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const g = await join(p, c.cwd); await p.host.do('guests', 'confirm', g.id);
  assert.match((await api(p, 'todo', { key: c.key, op: 'run' }, g.cookie)).json.error, /Tick/);
  await p.host.call('todo-save', c.key, { mode: 'one', items: [{ id: 'a', text: 'mine', prompt: '', on: true }] }, []);
  await api(p, 'todo', { key: c.key, op: 'add', text: 'yours' }, g.cookie);
  await p.host.call('todo-save', c.key, { mode: 'one', items: [{ id: 'a', text: 'mine, longer', prompt: '', on: true }] }, ['a']); // a window that has not seen the new one yet
  const l = await p.host.call('todo-get', c.key); assert.deepEqual(l.items.map((x) => [x.text, x.by || '']), [['mine, longer', ''], ['yours', 'Pat']]);
  await api(p, 'todo', { key: c.key, op: 'on', id: 'a', on: false }, g.cookie);
  assert.equal((await api(p, 'todo', { key: c.key, op: 'run' }, g.cookie)).json.status, 'sent');
  await until(() => p.userTexts(c).length === 2, 15000, 'the list'); const text = p.userTexts(c)[1]; assert.ok(text.startsWith(PRE + 'To-do list (1)')); assert.match(text, /## 1\. yours\nyours$/);
  await api(p, 'todo', { key: c.key, op: 'remove', id: l.items[1].id }, g.cookie);
  assert.deepEqual((await p.host.call('todo-get', c.key)).items.map((x) => x.on), [false]);
}));
