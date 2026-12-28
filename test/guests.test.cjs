// Working together (Dec 28, 2026; docs/guests.md): what a guest may do, on whose account it runs, and what a guest never gets.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makePc, until } = require('./helpers/mobile-rig.cjs');
const ORIGIN = 'https://tasmeer.example.com';
async function pc(f) { const p = makePc(); try { await f(p); } finally { await p.stop(); } }
const api = (p, m, a, cookie, headers = {}) => p.request('POST', '/m/g/api', { host: 'tasmeer.example.com', headers: { origin: ORIGIN, 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers }, body: JSON.stringify({ m, a }) });
function keyAccount(p, provider = 'anthropic') { // an API key account beside the logins
  const f = path.join(p.data, 'prefs.json'); const s = JSON.parse(fs.readFileSync(f, 'utf8'));
  s.accounts.push({ id: 'c-key', engine: 'claude', name: 'Key', byok: { provider, engine: 'claude', baseUrl: 'https://api.anthropic.com', model: 'claude-sonnet-5-6' } }); fs.writeFileSync(f, JSON.stringify(s));
  const d = path.join(p.data, 'accounts', 'claude', 'c-key'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'byok-key'), 'made-up-key-1');
}
async function join(p, cwd, name = 'Pat') {
  const { token } = await p.host.do('guests', 'invite', cwd); const r = await api(p, 'join', { token, name }); assert.equal(r.status, 200, r.raw);
  const cookie = String(r.headers['set-cookie']).split(';')[0]; const [w] = (await p.host.do('guests', 'status')).guests; return { token, cookie, id: w.id };
}

test('a link works once, the PC says yes, and only the shared folder is seen', () => pc(async (p) => {
  keyAccount(p); const shop = p.chat('shop', [['hello', 'hi there']]); const other = p.chat('other', [['private', 'things']]); await p.start();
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

test('a guest\'s message runs on the key account, cut off from the PC\'s own tools, and the chat keeps its account', () => pc(async (p) => {
  keyAccount(p); const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const g = await join(p, c.cwd); await p.host.do('guests', 'confirm', g.id);
  await p.host.call('set-prefs', c.key, { mode: 'full' });
  assert.match((await api(p, 'send', { key: c.key, text: 'do it' }, g.cookie)).json.error, /account/, 'no account chosen: nothing runs');
  assert.match((await p.host.do('guests', 'setup', { account: 'main-claude', limit: 5 })).error, /API key/, 'never a login');
  await p.host.do('guests', 'setup', { account: 'c-key', limit: 5 });
  assert.equal((await api(p, 'send', { key: c.key, text: 'do it' }, g.cookie)).status, 200);
  await until(() => p.userTexts(c).length === 2, 15000, 'the message'); const text = p.userTexts(c)[1];
  assert.equal(text, '[Tasmeer Multi: message from the chat "Pat (guest)" (guest)]\n\ndo it');
  const run = p.starts().at(-1); const at = (f) => run.argv[run.argv.indexOf(f) + 1];
  assert.equal(at('--permission-mode'), 'acceptEdits', 'never full'); assert.equal(at('--model'), 'claude-sonnet-5-6');
  assert.equal(at('--setting-sources'), 'project'); assert.equal(at('--max-budget-usd'), '5.00'); assert.ok(run.argv.includes('--strict-mcp-config')); assert.ok(run.argv.includes('--no-chrome'));
  assert.ok(!fs.existsSync(path.join(p.data, 'runs')) || !fs.readdirSync(path.join(p.data, 'runs')).some((f) => f.startsWith('mcp-')), 'no key to the app\'s tools');
  await until(async () => (await api(p, 'state', {}, g.cookie)).json.chats[0].state === 'idle', 15000, 'the end');
  assert.equal(JSON.parse(fs.readFileSync(path.join(p.data, 'prefs.json'), 'utf8')).chat[c.key]?.accountId === 'c-key', false);
  const s = (await api(p, 'state', { key: c.key }, g.cookie)).json; assert.deepEqual(s.open.items.filter((i) => i.text === 'do it').map((i) => i.who), ['Pat (guest)']);
}));

test('while the owner\'s reply runs a guest\'s message waits: it never goes into that reply', () => pc(async (p) => {
  keyAccount(p); const c = p.chat('shop', [['hello', 'hi']]); await p.start({ TM_FAKE_STEP_MS: '1500' }); const g = await join(p, c.cwd); await p.host.do('guests', 'confirm', g.id); await p.host.do('guests', 'setup', { account: 'c-key', limit: 5 });
  await p.host.call('send', c.key, '[STEP] a long step'); await until(() => p.starts().length === 1, 10000, 'the start');
  await api(p, 'send', { key: c.key, text: 'mine' }, g.cookie);
  const q = (await p.host.events('queue')).filter((x) => x.key === c.key).pop(); assert.equal(q.items.length, 1); assert.match(q.items[0].note, /Pat/);
  await until(() => p.starts().length === 2, 15000, 'a run of its own'); assert.ok(p.starts()[1].argv.includes('--max-budget-usd'));
}));

test('the month\'s limit stops guests, and the to-do list is one list for both', () => pc(async (p) => {
  keyAccount(p); const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const g = await join(p, c.cwd); await p.host.do('guests', 'confirm', g.id); await p.host.do('guests', 'setup', { account: 'c-key', limit: 1 });
  await p.host.do('guests', 'charge', 1.2);
  assert.match((await api(p, 'send', { key: c.key, text: 'more' }, g.cookie)).json.error, /limit/);
  await p.host.call('todo-save', c.key, { mode: 'one', items: [{ id: 'a', text: 'mine', prompt: '', on: true }] }, []);
  await api(p, 'todo', { key: c.key, op: 'add', text: 'yours' }, g.cookie);
  await p.host.call('todo-save', c.key, { mode: 'one', items: [{ id: 'a', text: 'mine, longer', prompt: '', on: true }] }, ['a']); // a window that has not seen the new one yet
  const l = await p.host.call('todo-get', c.key); assert.deepEqual(l.items.map((x) => [x.text, x.by || '']), [['mine, longer', ''], ['yours', 'Pat']]);
  await api(p, 'todo', { key: c.key, op: 'on', id: 'a', on: false }, g.cookie); await api(p, 'todo', { key: c.key, op: 'remove', id: l.items[1].id }, g.cookie);
  assert.deepEqual((await p.host.call('todo-get', c.key)).items.map((x) => x.on), [false]);
}));
