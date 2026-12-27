// Host mode in the real app (Dec 27, 2026; docs/mobile-protocol.md, section 1): Electron with a made-up data folder and home, no window on the screen
// (test/helpers/host-hook.cjs) and the fake Claude. It starts the app itself, so it runs only with TM_E2E=1.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');
const { makePc, sleep, until, uuid } = require('./helpers/mobile-rig.cjs');
const ROOT = path.join(__dirname, '..'); const HOOK = path.join(__dirname, 'helpers', 'host-hook.cjs').replace(/\\/g, '/');
const E2E = { skip: !process.env.TM_E2E && 'set TM_E2E=1 (starts the real app)', timeout: 90000 };

// One start of the app, as a double click or a shortcut does it. Never without a data folder in the temp folder: the data folder is all that keeps
// this start apart from the person's own running app.
function app(p, ...args) {
  if (!p.env.CLAUDE_MULTI_DATA || !fs.realpathSync(p.env.CLAUDE_MULTI_DATA).startsWith(fs.realpathSync(os.tmpdir()))) throw new Error('not a made-up data folder');
  const child = spawn(require('electron'), [ROOT, ...args], { cwd: p.tmp, env: { ...p.env, NODE_OPTIONS: `--require "${HOOK}"` }, windowsHide: true }); const a = { child, out: '', exit: null }; p.apps.push(a);
  child.stdout.on('data', (d) => { a.out += d; }); child.stderr.on('data', (d) => { a.out += d; }); child.on('exit', (c) => { a.exit = c === null ? -1 : c; });
  a.gone = (ms = 15000) => until(() => a.exit !== null, ms, `the end of "${args}"\n${a.out}`);
  a.do = async (what, arg) => app.door({ door: Number((await until(() => /^DOOR (\d+)/m.exec(a.out), 15000, 'the door\n' + a.out))[1]) })(what, arg);
  a.windows = (n) => until(async () => { const w = await a.do('windows'); assert.ok(w.every((x) => !x.shown), 'nothing on the screen'); return w.length === n && w.every((x) => x.loaded); }, 15000, n + ' windows\n' + a.out);
  return a;
}
app.door = ({ door }) => (what, arg) => new Promise((ok, no) => { const q = http.request({ host: '127.0.0.1', port: door, method: 'POST' }, (r) => { let b = ''; r.on('data', (d) => { b += d; }); r.on('end', () => { const j = JSON.parse(b); if (j.e) no(new Error(j.e)); else ok(j.v); }); }); q.on('error', no); q.end(JSON.stringify({ what, a: arg })); });
const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
async function pc(f, o) {
  const p = makePc(o); p.apps = []; p.host = { port: await freePort() }; p.enable = (more = {}) => fs.writeFileSync(path.join(p.data, 'mobile-host.json'), JSON.stringify({ enabled: true, port: p.host.port, publicHost: 'tasmeer.example.com', ...more }));
  p.up = () => p.request('GET', '/m/health').then((r) => r.status === 200, () => false);
  try { await f(p); } finally { for (const a of p.apps) if (a.exit === null) { if (process.platform === 'win32') await new Promise((r) => execFile('taskkill', ['/PID', String(a.child.pid), '/T', '/F'], () => r())); else a.child.kill('SIGKILL'); } await p.stop(); }
}

test('host mode: no window at first, a normal start opens it in the same process, closing it leaves a reply alone, --stop-host ends it all', E2E, () => pc(async (p) => {
  const c = p.chat('shop', [['hello from before', 'hi']]); p.enable(); const host = app(p, '--host'); await until(p.up, 20000, 'the gateway\n' + host.out); await host.windows(0);
  const a = await p.phone(await p.pair()); await a.call('chat-open', { key: c.key }); await a.call('send', { clientId: uuid(), key: c.key, text: '[STEP] a long one' }); await a.wait('live', (d) => d.live && d.live.steps.length);
  const second = app(p); await second.gone(); assert.equal(second.exit, 0); assert.ok(!/HUB made/.test(second.out), 'a start that finds the app running never makes a hub on the same data folder'); await host.windows(1);
  await until(() => host.do('js', 'document.body.innerText.includes("hello from before")'), 10000, 'the chat list in the window');
  const again = app(p, '--host'); await again.gone(); assert.ok(!/HUB made/.test(again.out)); await host.windows(1);
  await host.do('close'); await host.windows(0); await sleep(300); assert.equal(host.exit, null); assert.equal(a.closed, null); assert.ok(!a.evs('items').some((d) => d.upsert.some((i) => /STEP DONE/.test(i.text || ''))), 'the reply is still under way');
  await a.wait('items', (d) => d.upsert.some((i) => /STEP DONE/.test(i.text || '')), 20000); assert.equal(p.starts().length, 1);
  await app(p).gone(); await host.windows(1); await until(() => host.do('js', 'document.body.innerText.includes("hello from before")'), 10000, 'the chat list in the second window'); await host.do('close'); await host.windows(0);
  const stop = app(p, '--stop-host'); await stop.gone(); assert.equal(stop.exit, 0); await host.gone(); assert.equal(host.exit, 0); assert.equal(await p.up(), false); assert.equal(a.closed, 1001, 'the phone hears it: reconnect later');
  assert.ok(!/DIALOG|TypeError|Error:/.test(host.out), host.out);
}, { env: { TM_FAKE_STEP_MS: '12000' } }));

test('a normal start with host mode on: the window opens, the phone can connect, and closing the window keeps the chats', E2E, () => pc(async (p) => {
  p.chat('shop', [['hello', 'hi']]); p.enable(); const host = app(p); await host.windows(1); await until(p.up, 10000, 'the gateway'); await host.do('close'); await host.windows(0); await sleep(500); assert.equal(host.exit, null); assert.equal(await p.up(), true);
  await app(p, '--stop-host').gone(); await host.gone();
}));

test('without the settings file nothing listens, --host and --stop-host end at once, and closing the window ends the app as before', E2E, () => pc(async (p) => {
  p.chat('shop', [['hello', 'hi']]); const before = fs.readFileSync(path.join(p.data, 'prefs.json'), 'utf8');
  for (const [arg, code] of [['--host', 2], ['--stop-host', 0]]) { const x = app(p, arg); await x.gone(); assert.equal(x.exit, code, arg + x.out); assert.ok(!/HUB made/.test(x.out)); } assert.equal(fs.readFileSync(path.join(p.data, 'prefs.json'), 'utf8'), before);
  p.enable({ enabled: 'yes' }); const d = app(p); await d.windows(1); assert.equal(await p.up(), false); const s = app(p, '--stop-host'); await s.gone(); await sleep(500); assert.equal(d.exit, null, 'the desktop is not a host: it stays');
  await d.do('close').catch(() => {}); await d.gone(); assert.equal(d.exit, 0); assert.ok(!fs.existsSync(path.join(p.data, 'mobile-ids.json')));
}));

test('a port that is taken: --host ends with an error instead of staying there unseen, a normal start is the plain desktop', E2E, () => pc(async (p) => {
  p.chat('shop', [['hello', 'hi']]); p.enable(); const taken = net.createServer().listen(p.host.port, '127.0.0.1'); await new Promise((r) => taken.once('listening', r));
  try { const x = app(p, '--host'); await x.gone(20000); assert.equal(x.exit, 1); assert.match(fs.readFileSync(path.join(p.data, 'mobile-host.log'), 'utf8'), /EADDRINUSE/); const d = app(p); await d.windows(1); await sleep(500); await d.do('close').catch(() => {}); await d.gone(); assert.equal(d.exit, 0); } finally { taken.close(); }
}));

test('a restart that waited for a reply, as after an update, comes back as it was: without a window, and still a host', E2E, () => pc(async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); p.enable(); const host = app(p); await host.windows(1); await until(p.up, 10000, 'the gateway'); const dev = await p.pair(); const a = await p.phone(dev); const epoch = a.msgs.find((m) => m.t === 'ready').epoch;
  await a.call('chat-open', { key: c.key }); await a.call('send', { clientId: uuid(), key: c.key, text: '[STEP] a long one' }); assert.equal(await host.do('js', 'window.multi.restart()'), 'waiting'); await host.do('close'); await host.windows(0); assert.equal(host.exit, null);
  await host.gone(45000); await until(p.up, 20000, 'the gateway of the restarted app'); const door = app.door({ door: Number(fs.readFileSync(path.join(p.tmp, 'door'), 'utf8')) });
  try { assert.deepEqual(await door('windows'), []); const b = await p.phone(dev); assert.notEqual(b.msgs.find((m) => m.t === 'ready').epoch, epoch); assert.ok(p.linesOf(c).some((l) => JSON.stringify(l).includes('STEP DONE')), 'the reply was finished first'); } finally { await app(p, '--stop-host').gone(); }
  await until(async () => !(await p.up()), 10000, 'the end');
}, { env: { TM_FAKE_STEP_MS: '5000' } }));
