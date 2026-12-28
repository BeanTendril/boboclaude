// The phone sets what the window sets (Dec 29, 2026; docs/mobile-protocol.md, "The PC's settings" and "Projects"): a chat's mode, a project with its workers, the app's own settings.
const test = require('node:test');
const assert = require('node:assert/strict');
const { makePc, uuid } = require('./helpers/mobile-rig.cjs');
async function pc(o, f) { const p = makePc(o); try { await f(p); } finally { await p.stop(); } }

test('the mode of a chat and of a new one: every mode the window has, and no other', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const a = await p.phone(await p.pair()); const s = await a.call('sync', {});
  for (const mode of ['ask', 'plan', 'full', 'edit']) assert.equal((await a.call('set-chat', { key: c.key, mode })).chat.mode, mode);
  for (const mode of ['bypass', '', null, 5, '__proto__']) assert.equal((await a.ret('set-chat', { key: c.key, mode })).e.code, 'bad-request', String(mode));
  const n = await a.call('chat-new', { clientId: uuid(), folderId: s.folders[0].id, accountId: 'main-claude', text: 'start', mode: 'full' });
  assert.equal((await a.call('chats', {})).chats.find((x) => x.key === n.key).mode, 'full');
}));

test('a project from the phone: its workers\' settings one at a time, what they remember, and the other phone hears it', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); const h = await p.start(); const a = await p.phone(await p.pair()); const b = await p.phone(await p.pair({ name: 'B' })); await a.call('sync', {}); assert.deepEqual((await b.call('projects', {})).projects, []);
  const { id } = await a.call('project', { op: 'create', args: { name: 'Shop', goal: 'Faster', leadKey: c.key } }); await b.wait('projects', (d) => d.projects.some((x) => x.id === id));
  const now = async () => (await a.call('projects', {})).projects.find((x) => x.id === id); let x = await now();
  assert.equal(x.leadKey, c.key); assert.equal(x.folder, 'shop', 'the name of the folder, not where it is'); assert.ok(!JSON.stringify(x).includes(p.tmp.replace(/\\/g, '\\\\')));
  const model = (await a.call('sync', {})).accounts.find((y) => y.id === 'c-two').models.find((m) => m.id).id; const put = (worker) => a.call('project', { op: 'update', id, args: { worker } });
  await put({ accountId: 'c-two' }); await put({ model }); await put({ effort: 'high' }); await put({ mode: 'full' }); assert.deepEqual((await now()).worker, { accountId: 'c-two', model, effort: 'high', mode: 'full' }, 'one change leaves the others');
  assert.deepEqual((await h.call('projects'))[0].worker, { accountId: 'c-two', model, effort: 'high', mode: 'full' });
  await put({ accountId: '' }); assert.deepEqual((await now()).worker, { mode: 'full' }, 'another account: its own model and effort');
  for (const w of [{ accountId: 'nobody' }, { model: 'x; rm -rf' }, { effort: 'nonsense' }, { mode: 'root' }, { mode: 5 }]) assert.equal((await a.ret('project', { op: 'update', id, args: { worker: w } })).ok, false, JSON.stringify(w));
  await a.call('project', { op: 'remember', id, args: { line: 'Use tabs' } }); x = await now(); assert.equal(x.memory[0].text, 'Use tabs'); await a.call('project', { op: 'forget', id, args: { line: x.memory[0].id } }); assert.deepEqual((await now()).memory, []);
  await a.call('project', { op: 'update', id, args: { name: 'Store', cloudOk: true, folder: p.tmp } }); x = await now(); assert.equal(x.name, 'Store'); assert.equal(x.folder, 'shop');
  for (const [op, more] of [['nothing', {}], ['task', { args: { task: 'x', what: 'constructor' } }], ['task', { args: { task: 'x', what: 'stop' } }], ['__proto__', {}]]) assert.equal((await a.ret('project', { op, id, ...more })).ok, false, op);
  assert.equal((await a.ret('project', { op: 'update', id: 'none', args: {} })).e.code, 'not-found'); assert.equal((await a.ret('project', { op: 'create', args: { name: 'X', folderId: 'C:\\Windows' } })).ok, false);
  await a.call('project', { op: 'remove', id }); assert.deepEqual((await a.call('projects', {})).projects, []);
}));

test('the settings of the app: the PC says what there is, the phone sets one, and the PC has it', () => pc({}, async (p) => {
  const h = await p.start(); const a = await p.phone(await p.pair()); const rows = async () => (await a.call('settings', {})).rows; const at = async (id) => (await rows()).find((x) => x.id === id);
  for (const r of await rows()) { assert.ok(r.section && r.label && ['switch', 'choice', 'number', 'text'].includes(r.type), JSON.stringify(r)); if (r.type === 'choice') assert.ok(r.options.some((o) => o.id === r.value), JSON.stringify(r)); }
  const set = (id, value, was) => a.call('setting', { id, value, was });
  assert.equal((await set('folder-names', true)).rows.find((x) => x.id === 'folder-names').value, true); assert.equal((await h.events('org', 0)).pop().folderNames, true); await set('folder-names', true); assert.equal((await at('folder-names')).value, true, 'the same call twice changes nothing back');
  await set('auto-switch', false); assert.equal((await at('auto-switch')).value, false); await set('rule:main-claude:fiveHour', 20); await set('rule:main-claude:to', 'c-two'); assert.equal((await at('rule:main-claude:fiveHour')).value, 20); assert.equal((await at('rule:main-claude:to')).value, 'c-two');
  await set('checkpoints', 'risky'); assert.equal((await at('checkpoints')).value, 'risky'); await set('ask-timeout', 45); assert.equal((await h.call('unattended')).askTimeoutMin, 45); await set('learn', true); assert.equal((await h.call('learn-settings')).auto, true);
  await set('notes', 'Be short', ''); assert.equal((await h.call('notes')).text.trim(), 'Be short'); assert.equal((await a.ret('setting', { id: 'notes', value: 'Mine', was: 'an old text' })).e.code, 'busy', 'words written on the PC meanwhile are not lost'); assert.equal((await h.call('notes')).text.trim(), 'Be short');
  for (const [id, value] of [['nothing', true], ['__proto__', true], ['folder-names', 'yes'], ['ask-timeout', 0], ['ask-timeout', '5'], ['checkpoints', 'x'], ['rule:main-claude:to', 'main-codex'], ['rule:main-claude:fiveHour', 99], ['notes', 5]]) assert.equal((await a.ret('setting', { id, value })).ok, false, id + ' ' + value);
  assert.deepEqual(await h.events('ask', 0), [], 'nothing opens on the PC');
}));
