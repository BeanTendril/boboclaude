// The Remote tab (Dec 28, 2026; docs/guests.md): the window shows another PC's chats, and no call ever reaches the wrong PC.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { makePc, until } = require('./helpers/mobile-rig.cjs');
const { create } = require('../src/remote');
const guestLib = require('../src/guests');

// a guest's PC: its own guests.json, a window that keeps its events, and the host's gateway behind `post`
async function rig(f) {
  const p = makePc(); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-remote-')); let hold = null; let down = false; let r = null; const evs = []; const local = [];
  try {
    const shop = p.chat('shop', [['hello', 'hi there']]); const other = p.chat('other', [['private', 'things']]); await p.start();
    const store = guestLib.create({ dataDir: dir });
    const post = async (_url, cookie, body) => { if (hold) await hold; if (down) throw new Error('down'); const r = await p.request('POST', '/m/g/api', { host: 'tasmeer.example.com', headers: { origin: 'https://tasmeer.example.com', 'content-type': 'application/json', cookie }, body }); return { status: r.status, json: r.json, cookie: String(r.headers['set-cookie'] || '') }; };
    r = create({ emit: (ch, d) => evs.push([ch, d]), store: () => store, post, back: () => local.push('back'), every: 150 });
    const { token } = await p.host.do('guests', 'invite', shop.cwd, 0);
    const call = (name, ...a) => r.route(name, (_e, ...x) => { local.push([name, ...x]); return 'local'; }, [null, ...a]);
    const last = (ch) => (evs.filter((e) => e[0] === ch).at(-1) || [])[1];
    await f({ p, r, shop, other, call, last, evs, local, link: `https://tasmeer.example.com/m/g/#${token}`, hold: (x) => { hold = x; }, down: (x) => { down = x; }, letIn: async () => { const [g] = (await p.host.do('guests', 'status')).guests; await p.host.do('guests', 'confirm', g.id); return g.id; } });
  } finally { if (r) r.leave(); await p.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
}

test('join, wait, and then the same window with the other PC\'s chats; back to Local, nothing of it arrives any more', () => rig(async (x) => {
  assert.ok((await x.r.join('https://evil.example/x', 'Pat')).error); assert.equal((await x.r.join(x.link, 'Pat')).error, undefined);
  assert.equal(x.r.status().list.length, 1); assert.ok(!/key/.test(JSON.stringify(x.r.status())), 'the key stays in the main process');
  await until(() => /let you in/.test(JSON.stringify(x.last('view') || '')), 5000, 'the waiting room'); await x.letIn();
  await until(() => (x.last('sessions') || []).length === 1, 5000, 'the list'); const { key } = x.last('sessions')[0]; assert.match(key, /^r:[0-9a-f]{16}:claude:/);
  await x.call('open', key); await until(() => (x.last('view') || {}).key === key, 5000, 'the chat'); assert.deepEqual(x.last('view').items.map((i) => i.text), ['hello', 'hi there']);
  assert.equal(await x.call('send', key, 'from afar', []), 'sent'); await until(() => x.evs.some(([c, d]) => c === 'append' && d.key === key), 15000, 'the new words');
  assert.deepEqual(x.local, []);
  let go; x.hold(new Promise((r) => { go = r; })); await new Promise((r) => setTimeout(r, 300)); x.r.leave(); const n = x.evs.length; go(); await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual(x.evs.slice(n), [], 'a late answer is dropped'); assert.deepEqual(x.local, ['back']);
}));

test('on Remote only its few calls go out; every other call is refused unless it is about the app itself', () => rig(async (x) => {
  await x.r.join(x.link, 'Pat'); await x.letIn(); await until(() => (x.last('sessions') || []).length === 1, 5000, 'the list'); const { key } = x.last('sessions')[0];
  const names = [...fs.readFileSync(path.join(__dirname, '../src/preload.js'), 'utf8').matchAll(/invoke\('([a-z-]+)'/g)].map((m) => m[1]); const seen = [];
  const REMOTE = ['open', 'more', 'send', 'send-now', 'stop', 'init', 'todo-get', 'todo-save', 'todo-run', 'todo-prompt'];
  for (const n of new Set(names)) if (!REMOTE.includes(n)) { if (await x.call(n, x.shop.key, 'x', []) === 'local') seen.push(n); }
  for (const n of ['send', 'delete-chat', 'open-file', 'reveal-file', 'reveal', 'set-prefs', 'answer', 'term-run', 'rewind', 'project-create', 'recipe-start', 'chat-import-bundle', 'delete-chats', 'schedule-save', 'undo', 'mark-all-read']) assert.ok(!seen.includes(n), n);
  assert.ok(seen.includes('settings-menu') && seen.includes('refresh-usage')); x.local.length = 0;
  assert.equal(await x.call('send', x.shop.key, 'to a chat of this PC', []), 'refused'); assert.equal(await x.call('send', key, 'x', ['C:\\a.png']), 'refused');
  assert.equal(await x.call('organise', { kind: 'archive', key }), null); assert.equal(await x.call('act', 'fork', key), null); assert.deepEqual(x.local, []);
  assert.equal(await x.call('organise', { kind: 'theme', theme: 'light' }), 'local'); assert.equal(await x.call('act', 'share'), 'local');
  assert.equal(p2(x.p, x.other), 1, 'the other chat was not touched');
  x.r.leave(); x.local.length = 0; assert.notEqual(await x.call('send', key, 'x', []), 'local', 'a chat of the other PC never reaches this one'); assert.equal(await x.call('send', x.shop.key, 'x', []), 'local');
}));
const p2 = (p, c) => p.userTexts(c).length;

test('what this PC tells its window while Remote is on: the settings yes, its chats no', () => rig(async (x) => {
  await x.r.join(x.link, 'Pat');
  for (const ch of ['view', 'sessions', 'select', 'append', 'sides', 'projects', 'project-show', 'collapsed', 'undo-toast']) assert.equal(x.r.pass(ch, { key: 'claude:1' }), null, ch);
  assert.equal(x.r.pass('live', { key: 'new', live: {} }), null); assert.ok(x.r.pass('live', { key: 'claude:1', live: null }), 'a run that ends here is still told');
  const org = x.r.pass('org', { theme: 'light', meta: { 'claude:1': { pin: true } }, folders: [{ id: 'f' }], pinOrder: ['a'], listOrder: ['a'] }).d; assert.deepEqual([org.theme, org.meta, org.folders, org.pinOrder, org.listOrder], ['light', {}, [], [], null]);
  x.r.leave(); assert.ok(x.r.pass('view', { key: 'claude:1' }));
}));

test('out: the host removed me or the time is over; the host is off: said, and tried again', () => rig(async (x) => {
  await x.r.join(x.link, 'Pat'); const id = await x.letIn(); await until(() => x.r.status().state === 'ok', 5000, 'in');
  x.down(true); await until(() => x.r.status().state === 'offline', 5000, 'offline'); x.down(false); await until(() => x.r.status().state === 'ok', 8000, 'back');
  await x.p.host.do('guests', 'remove', id); await until(() => x.r.status().state === 'ended', 5000, 'the end'); assert.deepEqual(x.last('sessions'), []);
  assert.equal(x.r.status().list.length, 1, 'kept: the host may give more time');
}));
