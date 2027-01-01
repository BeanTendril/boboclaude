// A to-do list that was carried out empties itself (Jan 1, 2027): a real hub in a child Node with the fake Claude, as in
// test/hub-readnow.test.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const SRC = path.join(__dirname, '..', 'src');
const CHAT = 'claude:0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

function inChild(body, { env: extra = {} } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-hubtodo-'));
  const home = path.join(tmp, 'home'); const data = path.join(tmp, 'data');
  fs.cpSync(path.join(__dirname, 'fixtures', 'home'), home, { recursive: true });
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(home, '.claude', '.credentials.json'), '{}'); // a signed-in main account off Windows (made up)
  const argvFile = path.join(tmp, 'argv.jsonl'); const inFile = path.join(tmp, 'in.jsonl');
  const script = `
    const fs = require('fs');
    const { createAppHub } = require(${JSON.stringify(path.join(SRC, 'hub', 'index.js'))});
    const rec = [];
    const host = {
      emit: (ch, d) => rec.push([ch, d]), menu: () => {}, message: async () => ({ response: 0 }), saveText: async () => {}, pickFolder: async () => null,
      openExternal() {}, openPath() {}, reveal() {}, notify() {}, attention() {}, setTheme() {},
      isLooking: () => true, signIn() {}, restart() {}, clipboard: null, caps: { files: false },
    };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const until = async (f, ms = 10000, what = 'it') => { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error('timed out waiting for ' + what); await wait(25); } };
    const ev = (ch) => rec.filter(([c]) => c === ch).map(([, d]) => d);
    const K = ${JSON.stringify(CHAT)};
    const lives = () => ev('live').filter((d) => d.key === K).map((d) => d.live);
    const live = () => lives().pop();
    const stepping = () => { const l = live(); return !!(l && !l.done && l.running && l.running.length); };
    const ends = () => lives().filter((l, i, a) => i > 0 && a[i - 1] && !a[i - 1].done && (!l || l.done)).length; // runs that ended so far
    const PROJ = ${JSON.stringify(path.join(home, '.claude', 'projects'))};
    const texts = () => { const out = []; for (const d of fs.readdirSync(PROJ)) { let names = []; try { names = fs.readdirSync(PROJ + '/' + d); } catch { continue; } for (const n of names) if (n.endsWith('.jsonl')) for (const l of fs.readFileSync(PROJ + '/' + d + '/' + n, 'utf8').split('\\n')) { try { const o = JSON.parse(l); if (o.type === 'assistant') for (const c of o.message.content || []) if (c.type === 'text') out.push(c.text); } catch {} } } return out.join(' | '); }; // what Claude wrote, from its chat files
    const queue = () => { const q = ev('queue').filter((d) => d.key === K).pop(); return q ? q.items.map((i) => i.text) : []; };
    const PREFS_FILE = ${JSON.stringify(path.join(data, 'prefs.json'))};
    const inbox = () => { try { return fs.readFileSync(${JSON.stringify(inFile)}, 'utf8').split('\\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
    const starts = () => { try { return fs.readFileSync(${JSON.stringify(argvFile)}, 'utf8').trim().split('\\n').length; } catch { return 0; } };
    const hub = createAppHub({ root: ${JSON.stringify(data)}, host, opts: { where: 'desktop', browsers: false } });
    hub.start();
    (async () => { await hub.handlers.init(); await wait(300); ${body} })().then((v) => { process.stdout.write(JSON.stringify(v === undefined ? null : v)); process.exit(0); },
      (e) => { process.stdout.write(JSON.stringify({ threw: String(e && e.stack || e) })); process.exit(0); });`;
  const env = { ...process.env, HOME: home, USERPROFILE: home, LOCALAPPDATA: path.join(home, 'AppData', 'Local'), APPDATA: path.join(home, 'AppData', 'Roaming'),
    TM_CLAUDE_EXE: `node "${path.join(__dirname, 'fixtures', 'fake-claude.cjs')}"`, TM_FAKE_HOME_WRITE: '1', TM_FAKE_ARGV_FILE: argvFile, TM_FAKE_IN_FILE: inFile,
    TM_BG_GRACE_MS: '300', TM_FAKE_STEP_MS: '3000', TM_FAKE_NOW_GRACE_MS: '100', ...extra };
  for (const k of Object.keys(env)) if (/^(CLAUDE|ANTHROPIC)/.test(k)) delete env[k];
  delete env.ELECTRON_RUN_AS_NODE;
  const out = JSON.parse(execFileSync(process.execPath, ['-e', script], { env, encoding: 'utf8', windowsHide: true, timeout: 60000 }));
  if (out && out.threw) throw new Error(out.threw);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* a fake still closing */ }
  return out;
}

// The list: 1 and 2 are chosen, 3 is not ticked. `say` is what the fake Claude finds in the last prompt.
const HEAD = (say) => `
    const item = (id, prompt, on = true) => ({ id, text: 'task ' + id, prompt, on });
    const LIST = { mode: 'one', items: [item('a', 'do a'), item('b', 'do b ${say}'), item('c', 'do c', false)] };
    const left = async () => (await hub.handlers['todo-get'](null, K)).items.map((x) => x.id).join('');
    const seen = () => rec.some(([, d]) => JSON.stringify(d || null).includes('todo-done'));
    const asked = () => inbox().map((l) => JSON.stringify(l)).join('').split('todo-done').length - 1;
    await hub.handlers['todo-save'](null, K, LIST, []);
    const run = () => hub.handlers['todo-run'](null, K);`;

test('only the finished ones leave the list, and nobody sees the line that says so', () => {
  const got = inChild(HEAD('[DONE:2,3]') + `
    await hub.handlers.open(null, K);
    const r = await run(); await until(() => ends() >= 1, 15000, 'the reply'); await wait(400);
    return { r, left: await left(), seen: seen(), asked: asked(), told: ev('todo').length, file: texts().includes('todo-done'), run: (JSON.parse(fs.readFileSync(PREFS_FILE, 'utf8')).todoRuns || {})[K] };`);
  assert.ok(!got.r.error, JSON.stringify(got.r)); assert.equal(got.left, 'ac'); assert.ok(got.asked >= 1, 'Claude was asked'); assert.ok(got.file);
  assert.equal(got.seen, false); assert.equal(got.told, 2, 'saved, then finished'); assert.ok(got.run, 'a later reply may still finish the first');
});

test('no numbers, an error or a stop: everything stays', () => {
  for (const say of ['', '[DONE:]', '[DONE:1,2][THENERR]', '[ERR]']) {
    const got = inChild(HEAD(say) + `await run(); await until(() => ends() >= 1, 15000, 'the reply'); await wait(200); return { left: await left(), seen: seen() };`);
    assert.deepEqual(got, { left: 'abc', seen: false }, say);
  }
  const stopped = inChild(HEAD('[STEP]') + `await run(); await until(stepping, 8000, 'the step'); await hub.handlers.stop(null, K); await until(() => ends() >= 1, 15000, 'the end'); await wait(200); return await left();`);
  assert.equal(stopped, 'abc');
});

test('a late save of a window does not bring a finished one back; one added or changed during the run stays', () => {
  const got = inChild(HEAD('[DONE:1,2]') + `
    await run(); LIST.items[1].text = 'task b, and more'; LIST.items.push(item('d', 'do d'));
    await hub.handlers['todo-save'](null, K, LIST, ['a', 'b', 'c']);
    await until(() => ends() >= 1, 15000, 'the reply'); await wait(200); const after = await left();
    await hub.handlers['todo-save'](null, K, LIST, ['a', 'b', 'c', 'd']);
    return { after, late: await left() };`);
  assert.deepEqual(got, { after: 'bcd', late: 'bcd' });
});

test('the run is on disk before the message goes, so a restart does not lose it; a run that did not start leaves none', () => {
  const got = inChild(HEAD('[STEP]') + `
    const runs = () => (JSON.parse(fs.readFileSync(PREFS_FILE, 'utf8')).todoRuns || {})[K];
    await run(); const kept = runs(); await until(stepping, 8000, 'the step');
    const again = await run(); return { kept: kept.items.map(([id]) => id), again, same: runs().id === kept.id };`);
  assert.deepEqual(got.kept, ['a', 'b']); assert.match(got.again.error, /running/); assert.ok(got.same);
});
