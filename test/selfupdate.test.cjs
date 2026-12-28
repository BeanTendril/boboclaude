// The update from GitHub releases (Dec 28, 2026): node --test test/selfupdate.test.cjs
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const u = require('../src/selfupdate');

const BASE = 'https://github.com/BeanTendril/boboclaude/releases/download/v1.5.0/';
const asset = (name, body) => ({ name, size: body.length, digest: 'sha256:' + crypto.createHash('sha256').update(body).digest('hex'), browser_download_url: BASE + name });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tm-upd-'));
const put = (root, files) => { for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t); } };
const read = (root, f) => fs.readFileSync(path.join(root, f), 'utf8');

test('newer, and never older', () => {
  assert.ok(u.newer('1.4.1', '1.4.0')); assert.ok(u.newer('v1.10.0', '1.9.9'));
  for (const [a, b] of [['1.4.0', '1.4.0'], ['1.3.9', '1.4.0'], ['nonsense', '1.0.0']]) assert.equal(u.newer(a, b), false, a);
});

test('only a newer release and only its own repository is taken', () => {
  const body = Buffer.from('x'); const rel = { tag_name: 'v1.5.0', assets: [asset('BoboClaude-1.5.0-windows.exe', body), asset('BoboClaude-app.zip', body)] };
  assert.equal(u.pick(rel, true, '1.4.0').name, 'BoboClaude-1.5.0-windows.exe');
  assert.equal(u.pick(rel, false, '1.4.0').name, 'BoboClaude-app.zip');
  assert.equal(u.pick(rel, false, '1.5.0'), null);
  rel.assets[1].browser_download_url = 'https://example.com/BoboClaude-app.zip';
  assert.equal(u.pick(rel, false, '1.4.0'), null);
  delete rel.assets[0].digest; assert.equal(u.pick(rel, true, '1.4.0'), null, 'nothing unchecked is installed');
});

test('a download that does not match is refused', () => {
  const a = asset('BoboClaude-app.zip', Buffer.from('good'));
  u.verify(a, Buffer.from('good'));
  assert.throws(() => u.verify(a, Buffer.from('evil')), /does not match/);
  assert.throws(() => u.verify(a, Buffer.from('good!')), /does not match/);
});

test('the app folder is swapped whole, or not at all', () => {
  const root = tmp();
  try {
    const app = path.join(root, 'app'); const stage = path.join(root, 'stage');
    put(app, { 'src/main.js': 'old', 'server/a.js': 'old', 'package.json': 'old', 'node_modules/ws/x': 'kept' });
    put(stage, { 'src/main.js': 'new', 'server/a.js': 'new', 'package.json': 'new' });
    u.swapApp(app, stage);
    assert.deepEqual(['src/main.js', 'server/a.js', 'package.json', 'node_modules/ws/x'].map((f) => read(app, f)), ['new', 'new', 'new', 'kept']);
    put(stage, { 'src/main.js': 'newer', 'server/a.js': 'newer' }); fs.rmSync(path.join(stage, 'package.json'), { force: true }); // a half stage
    assert.throws(() => u.swapApp(app, stage));
    assert.deepEqual(['src/main.js', 'server/a.js', 'package.json'].map((f) => read(app, f)), ['new', 'new', 'new'], 'put back');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('a release becomes a staged update, and apply puts it in place', async () => {
  const root = tmp();
  try {
    const exe = path.join(root, 'Bobo.exe'); fs.writeFileSync(exe, 'old exe');
    const body = Buffer.from('new exe'); const a = asset('BoboClaude-1.5.0-windows.exe', body);
    const fetch = async (url) => (url.includes('api.github.com')
      ? { ok: true, json: async () => ({ tag_name: 'v1.5.0', assets: [a] }) }
      : { ok: true, arrayBuffer: async () => body });
    const ran = []; const run = (cmd, args, o) => { ran.push(o); return { unref() {} }; };
    const up = u.create({ appDir: root, portableExe: exe, version: '1.4.0', fetch, run });
    assert.deepEqual(await up.check(), { version: '1.5.0' });
    assert.equal(fs.readFileSync(exe, 'utf8'), 'old exe', 'nothing moves before the click');
    assert.equal(up.apply(['--host']), true, 'the helper starts it again');
    assert.deepEqual([ran[0].env.BOBO_EXE, ran[0].env.BOBO_NEW, ran[0].env.BOBO_ARGS], [exe, exe + '.new', '--host']);
    assert.equal(fs.readFileSync(exe + '.new', 'utf8'), 'new exe');
    assert.equal(await u.create({ appDir: root, portableExe: exe, version: '1.5.0', fetch }).check(), null);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('the same needs: the installed package.json has no devDependencies', () => {
  const root = tmp();
  try {
    const app = path.join(root, 'app'); const stage = path.join(root, 'stage');
    put(app, { 'package.json': '{"dependencies":{"ws":"1"}}' });
    put(stage, { 'package.json': '{"dependencies":{"ws":"1"},"devDependencies":{"electron":"33.2.1"}}' });
    assert.equal(u.sameNeeds(app, stage, '33.2.1'), true);
    assert.equal(u.sameNeeds(app, stage, '32.0.0'), false, 'another Electron');
    put(stage, { 'package.json': '{"dependencies":{"ws":"2"}}' });
    assert.equal(u.sameNeeds(app, stage, '33.2.1'), false, 'another dependency');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
