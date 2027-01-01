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
async function rig(f, before, env) { // before: what is on the host's disk before it starts
  const p = makePc(); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-remote-')); let hold = null; let down = false; let r = null; const evs = []; const local = []; const menus = [];
  try {
    const shop = p.chat('shop', [['hello', 'hi there']]); const other = p.chat('other', [['private', 'things']]); if (before) before(p, shop); await p.start(env);
    const store = guestLib.create({ dataDir: dir });
    const post = async (_url, cookie, body) => { if (hold) await hold; if (down) throw new Error('down'); const r = await p.request('POST', '/m/g/api', { host: 'tasmeer.example.com', headers: { origin: 'https://tasmeer.example.com', 'content-type': 'application/json', cookie }, body }); return { status: r.status, json: r.json, cookie: String(r.headers['set-cookie'] || '') }; };
    r = create({ emit: (ch, d) => evs.push([ch, d]), store: () => store, post, back: () => local.push('back'), menu: (m) => menus.push(m), sure: async () => true, every: 150 });
    const { token } = await p.host.do('guests', 'invite', shop.cwd, 0);
    const call = (name, ...a) => r.route(name, (_e, ...x) => { local.push([name, ...x]); return 'local'; }, [null, ...a]);
    const last = (ch) => (evs.filter((e) => e[0] === ch).at(-1) || [])[1];
    await f({ p, r, dir, shop, other, call, last, evs, local, menus, link: `https://tasmeer.example.com/m/g/#${token}`, hold: (x) => { hold = x; }, down: (x) => { down = x; }, letIn: async () => { const [g] = (await p.host.do('guests', 'status')).guests; await p.host.do('guests', 'confirm', g.id); return g.id; } });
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
  const REMOTE = ['open', 'more', 'send', 'send-now', 'stop', 'init', 'todo-get', 'todo-save', 'todo-run', 'todo-prompt', 'set-prefs', 'refresh-usage', 'chat-menu'];
  for (const n of new Set(names)) if (!REMOTE.includes(n)) { if (await x.call(n, x.shop.key, 'x', []) === 'local') seen.push(n); }
  for (const n of ['send', 'delete-chat', 'open-file', 'reveal-file', 'reveal', 'set-prefs', 'answer', 'term-run', 'rewind', 'project-create', 'recipe-start', 'chat-import-bundle', 'delete-chats', 'schedule-save', 'account-menu', 'use-reset', 'pick-folder', 'undo', 'mark-all-read']) assert.ok(!seen.includes(n), n);
  assert.ok(seen.includes('settings-menu') && seen.includes('commands')); x.local.length = 0;
  assert.equal(await x.call('send', x.shop.key, 'to a chat of this PC', []), 'refused'); assert.equal(await x.call('send', key, 'x', ['C:\\no-such.png']), 'refused');
  assert.equal(await x.call('organise', { kind: 'star', key, on: true }), null); assert.equal(await x.call('organise', { kind: 'account-off', id: 'main-claude', on: true }), null); assert.equal(await x.call('act', 'export', key), null); assert.deepEqual(x.local, []);
  assert.equal(await x.call('organise', { kind: 'theme', theme: 'light' }), 'local'); assert.equal(await x.call('act', 'share'), 'local');
  assert.equal(p2(x.p, x.other), 1, 'the other chat was not touched');
  x.r.leave(); x.local.length = 0; assert.notEqual(await x.call('send', key, 'x', []), 'local', 'a chat of the other PC never reaches this one'); assert.equal(await x.call('send', x.shop.key, 'x', []), 'local');
}));
const p2 = (p, c) => p.userTexts(c).length;

test('what this PC tells its window while Remote is on: the settings yes, its chats no', () => rig(async (x) => {
  await x.r.join(x.link, 'Pat');
  for (const ch of ['accounts', 'view', 'sessions', 'select', 'append', 'sides', 'projects', 'project-show', 'collapsed', 'undo-toast']) assert.equal(x.r.pass(ch, { key: 'claude:1' }), null, ch);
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

test('the host\'s accounts and settings show and can be changed; a pin is the guest\'s own', () => rig(async (x) => {
  await x.r.join(x.link, 'Pat'); await x.letIn(); await until(() => (x.last('sessions') || []).length === 1, 5000, 'the list'); const { key } = x.last('sessions')[0];
  assert.deepEqual(x.last('accounts').accounts.map((a) => a.label), ['Claude', 'Codex', 'Claude two']); await x.call('open', key); await until(() => (x.last('view') || {}).key === key, 5000, 'the chat');
  assert.equal(await x.call('set-prefs', key, { accountId: 'c-two', model: 'sonnet' }), true); await until(() => { const p = x.last('chat-prefs'); return p.key === key && p.accountId === 'c-two' && p.model === 'sonnet'; }, 5000, 'the change');
  await x.call('open', 'new'); await until(() => x.last('chat-prefs').key === 'new' && x.last('chat-prefs').accountId === 'c-two', 5000, 'what a new chat runs with'); await x.call('set-prefs', 'new', { model: 'opus' }); assert.equal(x.last('chat-prefs').model, 'opus');
  await x.call('chat-menu', key); x.menus.at(-1).find((i) => i.label === 'Pin to top').click(); assert.deepEqual(x.last('org').pinOrder, [key]); assert.equal(x.last('org').meta[key].pin, true);
  x.r.leave(); x.r.enter(x.r.status().list[0].id); assert.deepEqual(x.last('org').pinOrder, [key], 'kept'); await x.call('organise', { kind: 'pin', key, on: false }); assert.deepEqual(x.last('org').pinOrder, []);
  assert.deepEqual(x.local.filter((l) => l !== 'back'), []);
}));

test('the guest works there as at home: answers, terminal, a file, a new name, a fork, deleting; and the host can switch each off', () => rig(async (x) => {
  await x.r.join(x.link, 'Pat'); const id = await x.letIn(); await until(() => (x.last('sessions') || []).length === 1, 5000, 'the list'); const { key } = x.last('sessions')[0]; await x.call('open', key); await until(() => (x.last('view') || {}).key === key, 5000, 'the chat');
  const file = path.join(x.dir, 'big notes.txt'); fs.writeFileSync(file, 'line\n'.repeat(6000)); assert.equal(await x.call('send', key, '[ASK] choose', [file]), 'sent');
  await until(() => { const l = x.last('live'); return l && l.live && l.live.ask; }, 15000, 'the question'); const { ask } = x.last('live').live; assert.equal(ask.input.questions[0].question, 'Pick one');
  const at = /- (.+big notes\.txt)/.exec(x.p.userTexts(x.shop).join('\n')); assert.ok(at, 'its path on that PC'); assert.equal(fs.readFileSync(at[1], 'utf8').length, 30000);
  assert.equal(await x.call('answer', key, ask.id, { decision: 'allow', answers: { 'Pick one': 'Red' } }), true); await until(() => x.evs.some(([c, d]) => c === 'append' && /PICKED Red/.test(JSON.stringify(d))), 15000, 'it went on'); await until(() => !x.last('live').live, 10000, 'the end');
  const t = await x.call('term-open', key, {}); await x.call('term-run', key, t.terms[0].id, 'echo hello-there'); await until(() => x.evs.some(([c, d]) => c === 'term' && d.key === key && /hello-there/.test(JSON.stringify(d.lines))), 15000, 'the terminal');
  assert.equal(await x.call('set-prefs', key, { mode: 'full' }), true); assert.equal(await x.call('organise', { kind: 'rename', key, title: 'Ours' }), true); await until(() => x.last('sessions')[0].title === 'Ours', 5000, 'the name');
  const f = await x.call('fork-chat', key); assert.match(f.key, /^r:/); await until(() => x.last('sessions').some((s) => s.key === f.key), 5000, 'the fork'); await x.call('delete-chat', f.key); await until(() => !x.last('sessions').some((s) => s.key === f.key), 5000, 'gone');
  const many = await Promise.all(Array.from({ length: 45 }, () => x.call('term-buffer', key, t.terms[0].id))); assert.ok(many.every((r) => r && r.ok), 'more in one second than the host takes: they wait, none is lost');
  await x.p.host.do('guests', 'right', id, 'terminal', false); await new Promise((r) => setTimeout(r, 400)); assert.match((await x.call('term-new', key)).error, /host/); await until(async () => { await x.call('chat-menu', key); return !x.menus.at(-1).some((i) => i.label === 'Terminal'); }, 5000, 'the menu without it'); assert.deepEqual(x.local, []);
}));

test('an answer that cannot be given says why: the host is off, or has switched it off; one for a question that is gone is just not taken (Dec 29, 2026)', () => rig(async (x) => {
  await x.r.join(x.link, 'Pat'); const id = await x.letIn(); await until(() => (x.last('sessions') || []).length === 1, 5000, 'the list'); const { key } = x.last('sessions')[0]; await x.call('open', key); await until(() => (x.last('view') || {}).key === key, 5000, 'the chat');
  assert.equal(await x.call('send', key, '[ASK] choose', []), 'sent'); await until(() => { const l = x.last('live'); return l && l.live && l.live.ask; }, 15000, 'the question'); const { ask } = x.last('live').live; const say = (to) => x.call('answer', key, to, { decision: 'allow', answers: { 'Pick one': 'Red' } });
  x.down(true); assert.match((await say(ask.id)).error, /cannot be reached/); x.down(false);
  await x.p.host.do('guests', 'right', id, 'answer', false); assert.match((await say(ask.id)).error, /switched that off/); await x.p.host.do('guests', 'right', id, 'answer', true);
  assert.equal(await say('gone'), false); assert.equal(await say(ask.id), true, 'and then it goes through'); await until(() => x.evs.some(([c, d]) => c === 'append' && /PICKED Red/.test(JSON.stringify(d))), 15000, 'it went on');
}));

test('the projects of the shared folder: the Tasks panel has them, a new one starts there, workers run with what the guest may set', () => rig(async (x) => {
  await x.p.host.call('project-create', { name: 'Theirs', folder: x.other.cwd, leadKey: x.other.key }); await x.p.host.call('project-create', { name: 'Shop', folder: x.shop.cwd, leadKey: x.shop.key });
  await x.r.join(x.link, 'Pat'); const id = await x.letIn(); await until(() => (x.last('projects') || []).length === 1, 5000, 'the project'); const [p] = x.last('projects'); assert.equal(p.name, 'Shop'); assert.equal(p.folder, 'shop'); await until(() => (x.last('sessions') || []).length === 1, 5000, 'the list'); assert.equal(p.leadKey, x.last('sessions')[0].key); assert.equal(x.last('sessions')[0].project.name, 'Shop');
  assert.deepEqual(await x.call('project-update', p.id, { worker: { model: 'sonnet', mode: 'full' }, cloudOk: true }), { ok: true }); await until(() => x.last('projects')[0].worker.model === 'sonnet', 5000, 'the setting'); assert.ok(!JSON.stringify(x.last('projects')).includes('cloudOk'));
  await x.p.host.do('guests', 'right', id, 'pick', false); assert.match((await x.call('project-update', p.id, { worker: { model: 'opus', mode: 'full' } })).error, /host/);
  assert.match((await x.call('project-create', { name: 'Out', folder: x.other.cwd })).error, /shared folder/); const n = await x.call('project-create', { name: 'New', folder: 'shop' }); assert.ok(n.id, JSON.stringify(n));
  await x.call('set-prefs', 'new', { cwd: 'shop', projectId: n.id }); assert.equal(x.last('chat-prefs').projectId, n.id); assert.equal(await x.call('send', 'new', 'lead it', []), 'sent'); await until(() => (x.last('projects').find((y) => y.id === n.id) || {}).leadKey, 8000, 'its lead');
  assert.match((await x.call('project-task', 'nope', 't', 'stop')).error, /not shared/); assert.deepEqual(x.local, []);
}));

test('a worker\'s chat is under its lead, and a picture the model showed is seen; nothing else can be fetched (Dec 30, 2026)', () => { let w; let pic; return rig(async (x) => {
  await x.r.join(x.link, 'Pat'); await x.letIn(); const rows = await until(() => (x.last('sessions') || []).length === 2 && x.last('sessions'), 5000, 'both chats'); const lead = rows.find((r) => r.key.endsWith(x.shop.key)); const sub = rows.find((r) => r.key.endsWith(w.key));
  assert.equal(sub.parent, lead.key); assert.equal(sub.worker.title, 'Draw it');
  x.call('open', sub.key); await until(() => (x.last('view') || {}).key === sub.key && x.last('view').items.some((i) => i.role === 'files'), 5000, 'its words and the picture');
  assert.equal(await x.call('picture', sub.key, pic), 'data:image/png;base64,' + Buffer.from('a picture').toString('base64'));
  assert.equal(await x.call('picture', sub.key, path.join(path.dirname(pic), 'secret.png')), ''); assert.equal(await x.call('picture', sub.key, path.join(path.dirname(pic), 'notes.txt')), ''); assert.deepEqual(x.local, []);
}, (p, shop) => {
  const dir = path.join(p.tmp, 'out'); fs.mkdirSync(dir); pic = path.join(dir, 'a.png'); const txt = path.join(dir, 'notes.txt'); fs.writeFileSync(pic, 'a picture'); fs.writeFileSync(txt, 'words'); fs.writeFileSync(path.join(dir, 'secret.png'), 'not shown');
  w = p.chat(path.join('shop', 'copy'), [['draw', ['here', { type: 'tool_use', id: 'toolu_f', name: 'mcp__tasmeer_multi__send_user_file', input: { files: [pic, txt] } }]]]);
  fs.writeFileSync(path.join(p.data, 'projects.json'), JSON.stringify({ projects: [{ id: 'p1', name: 'Shop', goal: '', folder: shop.cwd, leadKey: shop.key, where: 'folder', worker: {}, memory: [], createdAt: 1, tasks: [{ id: 't1', title: 'Draw it', brief: 'draw', state: 'done', key: w.key, createdAt: 1, after: [], log: [] }] }] }));
}); });

test('a to-do\'s prompt is written by Claude on the host (Jan 1, 2027)', () => rig(async (x) => {
  await x.r.join(x.link, 'Pat'); await x.letIn(); await until(() => (x.last('sessions') || []).length === 1, 5000, 'the list'); const { key } = x.last('sessions')[0];
  assert.deepEqual(await x.call('todo-prompt', key, 'the button'), { prompt: 'do it well' });
  assert.ok((await x.call('todo-prompt', key, ' ')).error); assert.ok((await x.call('todo-prompt', 'claude:x', 'the button')).error); assert.deepEqual(x.local, []);
  x.down(true); assert.match((await x.call('todo-prompt', key, 'the button')).error, /cannot be reached/);
}, null, { TM_FAKE_ANSWER: 'do it well' }));
