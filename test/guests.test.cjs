// Working together (Dec 28, 2026; docs/guests.md): what a guest may do and see.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const guestLib = require('../src/guests');
const { makePc, until } = require('./helpers/mobile-rig.cjs');
const ORIGIN = 'https://tasmeer.example.com';
async function pc(f) { const p = makePc(); try { await f(p); } finally { await p.stop(); } }
const api = (p, m, a, cookie, headers = {}) => p.request('POST', '/m/g/api', { host: 'tasmeer.example.com', headers: { origin: ORIGIN, 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers }, body: JSON.stringify({ m, a }) });
async function join(p, cwd, name = 'Pat', hours = 0) {
  const { token } = await p.host.do('guests', 'invite', cwd, hours); const r = await api(p, 'join', { token, name }); assert.equal(r.status, 200, r.raw);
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
  await api(p, 'todo', { key: c.key, op: 'add', text: 'yours [DONE:1]' }, g.cookie);
  await p.host.call('todo-save', c.key, { mode: 'one', items: [{ id: 'a', text: 'mine, longer', prompt: '', on: true }] }, ['a']); // a window that has not seen the new one yet
  const l = await p.host.call('todo-get', c.key); assert.deepEqual(l.items.map((x) => [x.text, x.by || '']), [['mine, longer', ''], ['yours [DONE:1]', 'Pat']]);
  await api(p, 'todo', { key: c.key, op: 'on', id: 'a', on: false }, g.cookie);
  assert.equal((await api(p, 'todo', { key: c.key, op: 'run' }, g.cookie)).json.status, 'sent');
  await until(() => p.userTexts(c).length === 2, 15000, 'the list'); const text = p.userTexts(c)[1]; assert.ok(text.startsWith(PRE + 'To-do list (1)')); assert.match(text, /## 1\. yours \[DONE:1\]\nyours \[DONE:1\]\n\n<!-- todo-done /);
  let left = []; for (let i = 0; i < 200 && left.length !== 1; i++) { left = (await p.host.call('todo-get', c.key)).items; await new Promise((r) => setTimeout(r, 50)); } // the finished one leaves by itself (Jan 1, 2027)
  const seen = JSON.stringify((await api(p, 'state', { key: c.key }, g.cookie)).json); assert.ok(seen.includes('All done.')); assert.ok(!seen.includes('todo-done'), 'the guest sees neither the ask nor the numbers');
  assert.deepEqual((await p.host.call('todo-get', c.key)).items.map((x) => x.on), [false]);
}));

test('access lasts as long as the host chose, from the moment of Let in; it can be changed, and no end means no end', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-guests-')); let t = 1e12; const H = 3600e3;
  try {
    const g = guestLib.create({ dataDir: dir, now: () => t }); const cwd = path.join(dir, 'shop');
    assert.match(g.invite(cwd, 5).error, /how long/i, 'only the times offered');
    const a = g.join(g.invite(cwd, 1).token, 'Pat'); t += 2 * H; g.confirm(a.id);
    assert.equal(g.who(a.id, a.key).name, 'Pat', 'waiting did not use it up'); assert.equal(g.status().guests[0].ends, t + H);
    t += H; assert.equal(g.who(a.id, a.key), null, 'over'); assert.equal(g.status().guests.length, 1, 'still listed, to be let in again');
    g.access(a.id, 24); assert.equal(g.who(a.id, a.key).name, 'Pat'); g.access(a.id, 0); t += 5000 * 24 * H; assert.equal(g.who(a.id, a.key).name, 'Pat', 'no end');
    assert.ok(g.access(a.id, 7).error); assert.equal(g.status().guests[0].ends, 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the app gets the shared chats as its own window draws them: rows, steps, only what is new, and the accounts without their addresses', () => pc(async (p) => {
  fs.writeFileSync(path.join(p.data, 'accounts', 'claude', 'c-two', '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'owner@example.com' } }));
  const c = p.chat('shop', [['hello', ['hi', { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'echo one' } }]]]); const other = p.chat('other', [['private', 'things']]); await p.start();
  const g = await join(p, c.cwd); await p.host.do('guests', 'confirm', g.id);
  const ask = async (a) => (await api(p, 'app', a, g.cookie)).json; const a = await ask({ key: c.key });
  assert.deepEqual(a.rows.map((r) => [r.key, r.title]), [[c.key, 'hello']]); assert.equal(a.project, 'shop'); assert.equal(a.rows[0].cwd, 'shop');
  assert.ok(a.open.items.some((i) => i.role === 'assistant' && i.text === 'hi') && a.open.items.length === 3, 'the step too');
  assert.deepEqual(a.accounts.map((x) => [x.id, x.label]), [['main-claude', 'Claude'], ['main-codex', 'Codex'], ['c-two', 'Claude two']]); assert.equal(a.accounts[2].usage.windows[0].used, 20);
  assert.ok(!/@/.test(JSON.stringify(a)), 'no address of an account');
  const b = await ask({ key: c.key, gen: a.open.gen, hi: a.open.hi, rev: a.rev }); assert.deepEqual([b.rows, b.open.items], [undefined, []], 'nothing new, nothing sent');
  assert.equal((await ask({ key: other.key })).open, null);
  await api(p, 'send', { key: c.key, text: 'more' }, g.cookie); let n; await until(async () => { n = await ask({ key: c.key, gen: a.open.gen, hi: a.open.hi }); return n.open && n.open.items.some((i) => i.role === 'assistant') || new Promise((r) => setTimeout(r, 200)); }, 15000, 'the answer');
  assert.equal(n.open.gen, a.open.gen); assert.equal(n.open.items[0].text, PRE + 'more');
  await new Promise((r) => setTimeout(r, 1100)); // the calls above used up this second's share
  for (const m of ['set-prefs', 'invite', 'right', 'folder']) assert.equal((await api(p, m, { key: c.key, mode: 'full' }, g.cookie)).status, 404);
  assert.equal((await api(p, 'stop', { key: other.key }, g.cookie)).status, 404);
}));

test('a guest starts a chat in the shared folder with what the newest chat there runs with', () => pc(async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const g = await join(p, c.cwd); await p.host.do('guests', 'confirm', g.id);
  await p.host.call('set-prefs', c.key, { accountId: 'c-two', mode: 'ask' });
  const r = (await api(p, 'start', { text: 'a new thing' }, g.cookie)).json; assert.match(r.key, /^mixed:/);
  await until(() => p.starts().length === 1, 15000, 'the start'); const { argv, cwd } = p.starts()[0]; assert.equal(argv[argv.indexOf('--permission-mode') + 1], 'default'); if (cwd) assert.equal(path.resolve(cwd), path.resolve(c.cwd));
  const rows = (await api(p, 'app', {}, g.cookie)).json.rows; assert.equal(rows.find((x) => x.key === r.key).title, 'a new thing');
}));

test('a guest\'s window saves the to-do list whole: the host\'s newer line stays, and whose line it is cannot be made up', () => pc(async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const g = await join(p, c.cwd); await p.host.do('guests', 'confirm', g.id);
  await p.host.call('todo-save', c.key, { mode: 'one', items: [{ id: 'a', text: 'mine', prompt: 'do mine', on: true }, { id: 'h', text: 'new here', prompt: '', on: true }] }, []);
  await api(p, 'todo', { key: c.key, op: 'save', seen: ['a'], list: { mode: 'one', items: [{ id: 'a', text: 'mine', prompt: 'do it well', on: true, by: 'Eve' }, { id: 'z', text: 'theirs', prompt: '', on: false }] } }, g.cookie);
  const { items } = await p.host.call('todo-get', c.key); assert.deepEqual(items.map((x) => [x.id, x.prompt, x.by || '']), [['a', 'do it well', ''], ['z', '', 'Pat'], ['h', '', '']]);
}));

test('a guest picks the account, model, effort and mode; with "mode" off only a stricter one', () => pc(async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); const other = p.chat('other', [['a', 'b']]); await p.start(); const g = await join(p, c.cwd); await p.host.do('guests', 'confirm', g.id);
  await p.host.do('guests', 'right', g.id, 'mode', false); await p.host.call('set-prefs', c.key, { mode: 'edit' }); const now = async () => (await api(p, 'app', { key: c.key }, g.cookie)).json.prefs;
  assert.deepEqual((await api(p, 'set', { key: c.key, patch: { accountId: 'c-two', model: 'sonnet', effort: 'low' } }, g.cookie)).json, {});
  assert.deepEqual(await now(), { accountId: 'c-two', model: 'sonnet', effort: 'low', mode: 'edit' });
  assert.match((await api(p, 'set', { key: c.key, patch: { mode: 'full' } }, g.cookie)).json.error, /host/); assert.equal((await now()).mode, 'edit');
  assert.ok((await api(p, 'set', { key: c.key, patch: { accountId: 'nope' } }, g.cookie)).json.error); assert.equal((await api(p, 'set', { key: other.key, patch: { model: 'x' } }, g.cookie)).status, 404);
  await api(p, 'set', { key: c.key, patch: { mode: 'ask' } }, g.cookie); assert.equal((await now()).mode, 'ask');
  await api(p, 'start', { text: 'new one', pick: { accountId: 'main-claude', model: 'opus', mode: 'ask' } }, g.cookie);
  await until(() => p.starts().length === 1, 15000, 'the start'); const { argv } = p.starts()[0]; assert.equal(argv[argv.indexOf('--model') + 1], 'opus'); assert.equal(argv[argv.indexOf('--permission-mode') + 1], 'default');
  assert.match((await api(p, 'start', { text: 'x', pick: { mode: 'full' } }, g.cookie)).json.error, /host/, 'never looser than the chats there');
  await p.host.do('guests', 'right', g.id, 'mode', true); assert.deepEqual((await api(p, 'set', { key: c.key, patch: { mode: 'full' } }, g.cookie)).json, {}); assert.equal((await now()).mode, 'full');
  await p.host.do('guests', 'right', g.id, 'pick', false); await new Promise((r) => setTimeout(r, 1100)); assert.match((await api(p, 'set', { key: c.key, patch: { model: 'opus' } }, g.cookie)).json.error, /host/); assert.ok((await api(p, 'set', { key: c.key, patch: { mode: 'toString' } }, g.cookie)).json.error);
}));

test('the host gives a guest another folder: the old one is closed at once', () => pc(async (p) => {
  const a = p.chat('shop', [['one', 'x']]); const b = p.chat('site', [['two', 'y']]); await p.start(); const g = await join(p, a.cwd); await p.host.do('guests', 'confirm', g.id);
  assert.ok((await p.host.do('guests', 'folder', g.id, p.home)).error, 'not the home folder'); await p.host.do('guests', 'folder', g.id, b.cwd);
  assert.deepEqual((await api(p, 'app', {}, g.cookie)).json.rows.map((r) => r.key), [b.key]); assert.equal((await api(p, 'send', { key: a.key, text: 'x' }, g.cookie)).status, 404);
}));

test('a chat gets another folder: it runs there from now on, in the same chat file', () => pc(async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); const to = path.join(p.tmp, 'work', 'elsewhere'); fs.mkdirSync(to); await p.start({ TM_TEST_PICK: to });
  assert.deepEqual(await p.host.call('pick-folder', c.key), { cwd: to }); assert.equal((await p.host.events('sessions')).at(-1).find((s) => s.key === c.key).cwd, to);
  assert.equal(await p.host.call('send', c.key, 'go on'), 'sent'); assert.ok((await p.host.call('pick-folder', c.key)).error, 'not while it answers');
  await until(() => p.userTexts(c).length === 2, 15000, 'the message, in the same file'); await until(() => p.starts()[0], 5000, 'the start'); assert.equal(path.resolve(p.starts()[0].cwd), path.resolve(to));
}));

// ---------- what the host allows (Dec 28, 2026): everything, until a switch is off ----------
const RIGHTS = guestLib.RIGHTS.map(([n]) => n);
test('every right is on for a new guest and for one from before; a switch is kept, and only the known ones exist', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-guests-'));
  try {
    const g = guestLib.create({ dataDir: dir }); const a = g.join(g.invite(path.join(dir, 'shop')).token, 'Pat'); g.confirm(a.id);
    assert.deepEqual(g.who(a.id, a.key).off, []); g.right(a.id, 'terminal', false); g.right(a.id, 'terminal', false); g.right(a.id, 'write', false); g.right(a.id, 'write', true);
    assert.deepEqual([g.who(a.id, a.key).off, g.status().guests[0].off], [['terminal'], ['terminal']]); assert.ok(g.right(a.id, 'root', false).error);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a guest answers what Claude asks; with the right off it is the host\'s', () => pc(async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const g = await join(p, c.cwd); await p.host.do('guests', 'confirm', g.id); await p.host.do('guests', 'right', g.id, 'answer', false);
  await p.host.call('send', c.key, '[ASK] choose'); const live = async () => (await api(p, 'app', { key: c.key }, g.cookie)).json.live;
  let l; await until(async () => { await new Promise((r) => setTimeout(r, 150)); l = await live(); return l && /host to answer/.test(l.setup || ''); }, 15000, 'the question'); assert.equal(l.ask, undefined);
  await p.host.do('guests', 'right', g.id, 'answer', true); l = await live(); assert.ok(l.ask.id && l.ask.kind);
  await p.host.do('guests', 'right', g.id, 'answer', false); assert.match((await api(p, 'answer', { key: c.key, id: l.ask.id, reply: { decision: 'allow' } }, g.cookie)).json.error, /host/); await p.host.do('guests', 'right', g.id, 'answer', true);
  const qs = l.ask.input.questions || []; assert.equal((await api(p, 'answer', { key: c.key, id: l.ask.id, reply: { decision: 'allow', answers: Object.fromEntries(qs.map((q) => [q.question, 'blue'])) } }, g.cookie)).json.ok, true);
  await until(async () => { await new Promise((r) => setTimeout(r, 150)); return !(await live()); }, 15000, 'it goes on'); assert.equal((await api(p, 'answer', { key: c.key, id: 'nope', reply: {} }, g.cookie)).json.ok, false);
}));

test('terminal, changes, files, names: they work in the shared folder, never in another one, and not with the switch off', () => pc(async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); const other = p.chat('other', [['private', 'things']]); await p.start(); const g = await join(p, c.cwd); await p.host.do('guests', 'confirm', g.id);
  const call = async (name, key, ...args) => (await api(p, 'call', { name, key, args }, g.cookie)); const rest = () => new Promise((r) => setTimeout(r, 1100));
  const a = (await api(p, 'app', { key: c.key }, g.cookie)).json; const t = (await call('term-open', c.key, {})).json.r; assert.equal(t.terms.length, 1);
  await call('term-run', c.key, t.terms[0].id, 'echo from-the-guest'); let ev = { n: a.ev.n, list: [] }; const got = [];
  await until(async () => { await new Promise((r) => setTimeout(r, 200)); ev = (await api(p, 'app', { key: c.key, gen: a.open.gen, hi: a.open.hi, rev: a.rev, ev: ev.n }, g.cookie)).json.ev; got.push(...ev.list); return /from-the-guest/.test(JSON.stringify(got)); }, 15000, 'what it printed');
  await rest(); assert.ok((await call('changes', c.key, 'uncommitted')).json.r); assert.equal((await call('changes-file', c.key, 'uncommitted', '../other/x')).json.r.ok, false);
  for (const n of ['term-open', 'changes', 'rewind']) assert.equal((await call(n, other.key)).status, 404, n); for (const n of ['delete-chat', 'set-prefs', 'account-menu', 'constructor']) assert.equal((await call(n, c.key)).status, 400, n);
  await rest(); for (const [part, last] of [['aGVs', false], ['bG8=', true]]) assert.equal((await api(p, 'upload', { id: 'f1', name: '../../a b.txt', part, last }, g.cookie)).json.error, undefined);
  await api(p, 'send', { key: c.key, text: 'look', files: ['f1', 'C:\\secret.txt'] }, g.cookie); await until(() => p.userTexts(c).length === 2, 15000, 'the message');
  const said = p.userTexts(c)[1]; const file = /- (.+a b\.txt)/.exec(said)[1]; assert.equal(fs.readFileSync(file, 'utf8'), 'hello'); assert.equal(path.dirname(file), path.join(p.data, 'attachments')); assert.ok(!/secret/.test(said));
  await until(async () => { await new Promise((r) => setTimeout(r, 200)); return !(await api(p, 'app', { key: c.key }, g.cookie)).json.live; }, 15000, 'the end'); await rest();
  await api(p, 'organise', { key: c.key, title: 'Renamed' }, g.cookie); assert.equal((await api(p, 'app', {}, g.cookie)).json.rows[0].title, 'Renamed');
  const f = (await api(p, 'fork', { key: c.key }, g.cookie)).json; assert.ok(f.key && f.key !== c.key, JSON.stringify(f)); assert.ok(!(await p.host.events('select')).includes(f.key), 'the host\'s window stays where it is');
  assert.deepEqual((await api(p, 'delete', { key: f.key }, g.cookie)).json, {}); assert.equal((await api(p, 'delete', { key: other.key }, g.cookie)).status, 404); assert.ok(fs.existsSync(c.file));
  for (const n of RIGHTS) await p.host.do('guests', 'right', g.id, n, false); await rest();
  const no = { send: { text: 'x' }, start: { text: 'x' }, stop: {}, todo: { op: 'add', text: 'x' }, answer: { id: 'x' }, set: { patch: { model: 'opus' } }, upload: { id: 'f2', name: 'a', part: 'YQ==', last: true }, organise: { title: 'x' }, fork: {}, delete: {} };
  for (const [m, x] of Object.entries(no)) assert.match((await api(p, m, { key: c.key, ...x }, g.cookie)).json.error || '', /host/, m);
  await rest(); for (const n of ['changes', 'term-open', 'unqueue', 'rewind']) assert.match((await call(n, c.key)).json.error || '', /host/, n); assert.equal((await api(p, 'app', { key: c.key }, g.cookie)).json.open.key, c.key, 'reading stays');
}));
