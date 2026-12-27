// server/mobile-cli.js (Dec 27, 2026; docs/mobile-protocol.md, section 1): pairing and removing phones on the PC, run as the installed app runs it: with
// the app's own exe as Node (ELECTRON_RUN_AS_NODE=1) when Electron is here, with plain Node otherwise. The gateway is a process of its own.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { makePc, until, checkCode } = require('./helpers/mobile-rig.cjs');
const CLI = path.join(__dirname, '..', 'server', 'mobile-cli.js');
const EXE = (() => { try { const e = require('electron'); return fs.existsSync(e) ? e : process.execPath; } catch { return process.execPath; } })();
function cli(p, args, env = {}) {
  const c = spawn(EXE, [CLI, ...args], { cwd: p.tmp, env: { ...p.env, ELECTRON_RUN_AS_NODE: '1', ...env }, windowsHide: true }); const r = { out: '', child: c }; c.stdout.on('data', (d) => { r.out += d; }); c.stderr.on('data', (d) => { r.out += d; });
  r.done = new Promise((ok) => c.on('close', (code) => { r.code = code; ok(r); })); return r;
}
const run = (p, args, env) => cli(p, args, env).done;
async function pc(f) { const p = makePc({}); try { await f(p); } finally { await p.stop(); } }

test('pair, confirm, devices and remove from the command line: the phone gets in only after the yes, and is cut off soon after a removal', () => pc(async (p) => {
  p.chat('shop', [['hello', 'hi']]); await p.start(); const code = /Pairing code: ([A-Z0-9]{4}-[A-Z0-9]{4})/.exec((await run(p, ['pair'])).out); assert.ok(code, 'a code');
  const r = await p.pairRaw(code[1], { name: 'My phone' }); assert.equal(r.status, 200); const dev = r.json; const early = await p.phone(dev, { expectReady: false }); assert.equal(early.closed, 4425);
  const list = (await run(p, ['devices'])).out; assert.match(list, /My phone/); assert.ok(list.includes(checkCode(r.cn, dev.sn)), 'the digits to compare'); assert.ok(!list.includes(dev.key));
  assert.equal((await run(p, ['devices', 'confirm', 'nobody'])).code, 1); assert.match((await run(p, ['devices', 'confirm', dev.deviceId])).out, /Trusted My phone/);
  const a = await p.phone(dev); assert.ok((await a.call('sync', {})).chats.length); const t = Date.now(); assert.match((await run(p, ['remove', dev.deviceId])).out, /Removed My phone/); await until(() => a.closed !== null, 3000, 'the cut'); assert.equal(a.closed, 4403); assert.ok(Date.now() - t < 5000);
  assert.match((await run(p, ['devices'])).out, /No devices/);
}));

test('status says whether host mode is on, whether it runs and which phones there are', () => pc(async (p) => {
  const s = net.createServer().listen(0, '127.0.0.1'); await new Promise((ok) => s.once('listening', ok)); const { port } = s.address(); s.close(); const file = path.join(p.data, 'mobile-host.json');
  assert.match((await run(p, ['status'])).out, /Host mode: off/); fs.writeFileSync(file, JSON.stringify({ enabled: true, port, publicHost: 'tasmeer.example.com' }));
  assert.match((await run(p, ['status'])).out, /Host mode: on[\s\S]*tasmeer\.example\.com[\s\S]*Running: no/); await p.start(); fs.writeFileSync(file, JSON.stringify({ enabled: true, port: p.host.port })); await p.pair({ name: 'My phone' });
  assert.match((await run(p, ['status'])).out, /Running: yes[\s\S]*Phones: 1/);
}));

test('it finds the app\'s own data folder, makes none where there is none, and knows only its commands', { skip: process.platform !== 'win32' && 'the PC side is Windows' }, () => pc(async (p) => {
  const env = { CLAUDE_MULTI_DATA: '' }; const own = path.join(p.env.APPDATA, 'Tasmeer Multi'); const none = await run(p, ['pair'], env); assert.equal(none.code, 1); assert.ok(!fs.existsSync(own)); assert.match(none.out, /Tasmeer Multi/);
  fs.mkdirSync(own); assert.match((await run(p, ['pair'], env)).out, /Pairing code/); assert.ok(fs.existsSync(path.join(own, 'pairing.json'))); const bad = await run(p, ['terminal', 'on']); assert.equal(bad.code, 2); assert.match(bad.out, /usage/);
}));
