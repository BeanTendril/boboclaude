// The PowerShell scripts next door on a made-up app, data folder and start-up folder (Dec 27, 2026). On Windows: node --test deploy/windows/test/scripts.test.cjs
// Nothing of the real installation is read or changed: every place is given, and the home folders point into the temp folder.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');

const DIR = path.join(__dirname, '..'); const WIN = { skip: process.platform !== 'win32' && 'Windows only', concurrency: 4, timeout: 90000 };
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

function pc(t) { // one made-up PC; a space, an accent and brackets in the way, as real folders have
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ps-')); const root = path.join(tmp, 'Kov\u00e1cs [x] home'); const p = { root, app: path.join(root, 'Programs', 'Tasmeer Multi'), data: path.join(root, 'data'), up: path.join(root, 'startup') };
  for (const d of [p.data, p.up]) fs.mkdirSync(d, { recursive: true });
  p.kids = []; p.end = (k) => new Promise((r) => { if (k.exitCode !== null || k.signalCode !== null) r(); else { k.on('exit', r); k.kill(); } });
  t.after(async () => { await Promise.all(p.kids.map(p.end)); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }); // the programs first: they hold files in it
  p.json = path.join(p.data, 'mobile-host.json'); p.settings = () => JSON.parse(fs.readFileSync(p.json, 'utf8')); // as the app reads it: a byte order mark fails here
  p.ps = (script, ...args) => new Promise((ok) => {
    const env = { ...process.env, USERPROFILE: root, LOCALAPPDATA: root, APPDATA: root }; for (const k of Object.keys(env)) if (/^(PSModulePath|CLAUDE_MULTI_DATA|ELECTRON_RUN_AS_NODE)$/i.test(k)) delete env[k];
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(DIR, script), ...args], { env, windowsHide: true }, (e, out, err) => ok({ code: e ? e.code : 0, out: out + err }));
  });
  p.host = (...a) => p.ps('tasmeer-host.ps1', ...a, '-AppFolder', p.app, '-DataFolder', p.data, '-StartupFolder', p.up);
  p.install = (...a) => p.ps('install-app.ps1', ...a, '-AppFolder', p.app);
  p.kept = () => fs.readdirSync(path.dirname(p.app)).filter((f) => f !== 'Tasmeer Multi').map((f) => f.replace(/\d{8}-\d{6}$/, 'DATE'));
  p.version = () => fs.readFileSync(path.join(p.app, 'resources', 'app', 'version'), 'utf8');
  return p;
}
function build(dir, version, { policy = true, phone = true } = {}) {
  put(path.join(dir, 'Tasmeer Multi.exe'), 'not a program'); const a = path.join(dir, 'resources', 'app');
  put(path.join(a, 'package.json'), '{}'); put(path.join(a, 'version'), version); put(path.join(a, 'src', 'main.js'), ''); put(path.join(a, 'src', 'hub', 'index.js'), policy ? 'function claudeAccountPolicy() {}' : ''); put(path.join(a, 'node_modules', 'ws', 'package.json'), '{}'); put(path.join(a, 'node_modules', '.hidden'), '');
  if (phone) put(path.join(a, 'server', 'mobile-cli.cmd'), '@echo CLI %* DATA %CLAUDE_MULTI_DATA% NODE [%ELECTRON_RUN_AS_NODE%]\r\n@exit /b 7\r\n');
  return dir;
}
const gateway = (t) => new Promise((ok) => { const s = http.createServer((q, r) => { r.writeHead(q.url === '/m/health' ? 200 : 404); r.end('{"ok":true,"api":1}'); }).listen(0, '127.0.0.1', () => ok(s)); t.after(() => { s.closeAllConnections(); s.close(); }); });

test('scripts', WIN, async (t) => {
  t.test('host mode on and off', async (t) => {
    const p = pc(t); build(p.app, '1');
    let r = await p.host('on', '-PublicHost', 'tasmeer.example.com', '-WhatIf'); assert.equal(r.code, 0, r.out); assert.match(r.out, /What if/); assert.ok(!fs.existsSync(p.json));
    for (const bad of ['https://tasmeer.example.com', 'tasmeer.example.com:443', 'tasmeer', 'a b.example.com', '192.0.2.1']) { r = await p.host('on', '-PublicHost', bad); assert.equal(r.code, 1, bad); assert.ok(!fs.existsSync(p.json), bad); }
    put(p.json, '{"other":[1,2],"port":7999}'); r = await p.host('on', '-PublicHost', 'Tasmeer.Example.com'); assert.equal(r.code, 0, r.out); assert.deepEqual(p.settings(), { other: [1, 2], port: 7999, enabled: true, publicHost: 'tasmeer.example.com' });
    r = await p.host('off', '-WhatIf'); assert.equal(p.settings().enabled, true); r = await p.host('off'); assert.equal(p.settings().enabled, false); assert.equal(p.settings().publicHost, 'tasmeer.example.com');
    put(p.json, '{broken'); r = await p.host('on', '-PublicHost', 'tasmeer.example.com'); assert.equal(r.code, 1); assert.equal(fs.readFileSync(p.json, 'utf8'), '{broken', 'a file we cannot read is left as it is'); assert.deepEqual(fs.readdirSync(p.data), ['mobile-host.json']);
  });
  t.test('at sign-in, and not any more', async (t) => {
    const p = pc(t); build(p.app, '1'); const links = () => fs.readdirSync(p.up);
    let r = await p.host('signin-on'); assert.equal(r.code, 1, 'host mode is off'); put(p.json, '{"enabled":true}');
    r = await p.host('signin-on', '-WhatIf'); assert.match(r.out, /What if/); assert.deepEqual(links(), []);
    r = await p.host('signin-on'); assert.equal(r.code, 0, r.out); assert.equal(links().length, 1); const link = fs.readFileSync(path.join(p.up, links()[0])); assert.ok(link.includes(Buffer.from('--host', 'utf16le'))); assert.ok(link.includes(Buffer.from('Tasmeer Multi.exe', 'utf16le')));
    r = await p.host('status'); assert.match(r.out, /sign-in: yes/);
    r = await p.host('signin-off', '-WhatIf'); assert.equal(links().length, 1); r = await p.host('signin-off'); assert.equal(r.code, 0, r.out); assert.deepEqual(links(), []);
  });
  t.test('phones go to the command of the app', async (t) => {
    const p = pc(t); build(p.app, '1');
    let r = await p.host('devices'); assert.match(r.out, /CLI devices DATA .*data NODE \[\]/); assert.equal(r.code, 7, 'its exit code comes back');
    r = await p.host('pair', '-WhatIf'); assert.doesNotMatch(r.out, /CLI/); r = await p.host('pair'); assert.match(r.out, /CLI pair/);
    r = await p.host('remove', 'ab12', '-WhatIf'); assert.doesNotMatch(r.out, /CLI/); r = await p.host('remove', 'ab12'); assert.match(r.out, /CLI devices remove ab12/); r = await p.host('confirm', 'ab12'); assert.match(r.out, /CLI devices confirm ab12/);
    r = await p.host('remove'); assert.equal(r.code, 1); r = await p.host('remove', 'a&calc'); assert.notEqual(r.code, 0); assert.doesNotMatch(r.out, /CLI/);
  });
  t.test('an app without the phone part is never started', async (t) => {
    const p = pc(t); build(p.app, '1', { phone: false }); put(p.json, '{"enabled":true}');
    for (const a of ['start', 'stop', 'signin-on', 'pair', 'status']) { const r = await p.host(a); assert.equal(r.code, 1, a); assert.match(r.out, /too old/); }
  });
  t.test('start and stop: -WhatIf, and what is there already', async (t) => {
    const p = pc(t); build(p.app, '1'); let r = await p.host('start'); assert.match(r.out, /Host mode is off/); const g = await gateway(t); put(p.json, JSON.stringify({ enabled: true, port: g.address().port }));
    r = await p.host('start'); assert.equal(r.code, 0, r.out); assert.match(r.out, /runs already/); r = await p.host('stop', '-WhatIf'); assert.equal(r.code, 0, r.out); assert.match(r.out, /What if/);
    r = await p.host('on', '-PublicHost', 'tasmeer.example.com', '-Port', '7990'); assert.match(r.out, /Run first: stop/); assert.equal(p.settings().port, g.address().port);
    g.closeAllConnections(); g.close(); r = await p.host('stop'); assert.match(r.out, /nothing to stop/); r = await p.host('start', '-WhatIf'); assert.equal(r.code, 0, r.out); assert.match(r.out, /What if/);
  });
  t.test('install a build, keep the old one, and go back', async (t) => {
    const p = pc(t); build(p.app, 'old'); const b = build(path.join(p.root, 'dist', 'win-unpacked'), 'new');
    let r = await p.install('-Build', b, '-WhatIf'); assert.equal(r.code, 0, r.out); assert.match(r.out, /What if/); assert.equal(p.version(), 'old'); assert.deepEqual(p.kept(), []);
    r = await p.install('-Build', b); assert.equal(r.code, 0, r.out); assert.equal(p.version(), 'new'); assert.deepEqual(p.kept(), ['Tasmeer Multi.old-DATE']); assert.ok(fs.existsSync(path.join(b, 'Tasmeer Multi.exe')), 'the build stays'); assert.ok(fs.existsSync(path.join(p.app, 'resources', 'app', 'node_modules', '.hidden')));
    r = await p.install('-Undo', '-WhatIf'); assert.equal(p.version(), 'new'); r = await p.install('-Undo'); assert.equal(r.code, 0, r.out); assert.equal(p.version(), 'old'); assert.deepEqual(p.kept(), ['Tasmeer Multi.undone-DATE']);
    r = await p.install('-Undo'); assert.equal(r.code, 1); assert.match(r.out, /no kept app/); assert.doesNotMatch(r.out, /CategoryInfo/); assert.equal(p.version(), 'old');
  });
  t.test('what is not installed: no account lock, no phone part, the app itself', async (t) => {
    const p = pc(t); build(p.app, 'old');
    let r = await p.install('-Build', build(path.join(p.root, 'b1'), 'new', { policy: false })); assert.equal(r.code, 1); assert.match(r.out, /claudeAccountPolicy/);
    r = await p.install('-Build', build(path.join(p.root, 'b2'), 'new', { phone: false })); assert.equal(r.code, 1); assert.match(r.out, /mobile-cli\.cmd is missing/);
    r = await p.install('-Build', p.app); assert.equal(r.code, 1); assert.match(r.out, /same place/); assert.equal(p.version(), 'old'); assert.deepEqual(p.kept(), []);
  });
  t.test('an open app is not closed and not replaced', async (t) => {
    const p = pc(t); build(p.app, 'old'); const b = build(path.join(p.root, 'b'), 'new'); const exe = path.join(p.app, 'Tasmeer Multi.exe'); fs.copyFileSync(process.execPath, exe);
    const open = spawn(exe, ['-e', 'setTimeout(() => {}, 30000)'], { windowsHide: true, stdio: 'ignore' }); p.kids.push(open); await new Promise((r) => open.on('spawn', r));
    for (const a of [['-Build', b], ['-Build', b, '-WhatIf']]) { const r = await p.install(...a); assert.equal(r.code, 1, r.out); assert.match(r.out, /is open/); }
    assert.equal(open.exitCode, null, 'it runs on'); assert.equal(p.version(), 'old'); assert.deepEqual(p.kept(), []); await p.end(open);
    // started by another name of the same folder: seen all the same
    const alias = path.join(p.root, 'alias'); fs.symlinkSync(p.app, alias, 'junction'); const again = spawn(path.join(alias, 'Tasmeer Multi.exe'), ['-e', 'setTimeout(() => {}, 30000)'], { windowsHide: true, stdio: 'ignore' }); p.kids.push(again); await new Promise((r) => again.on('spawn', r));
    const q = await p.install('-Build', b); assert.equal(q.code, 1, q.out); assert.match(q.out, /is open/); await p.end(again); fs.rmdirSync(alias); assert.equal(p.version(), 'old');
    // no program of the app runs, but another one holds a file of it: all stays as it was
    const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${path.join(p.app, 'resources', 'app', 'version')}', 'Open', 'Read', 'None'); 'held'; Start-Sleep 30`], { windowsHide: true }); p.kids.push(hold); await new Promise((r) => hold.stdout.once('data', r));
    const r = await p.install('-Build', b); assert.equal(r.code, 1); assert.match(r.out, /Nothing was changed/); await p.end(hold); assert.equal(p.version(), 'old'); assert.deepEqual(p.kept(), []);
  });
  t.test('the checker tells good from bad and changes nothing', async (t) => {
    const p = pc(t); const g = await gateway(t); const check = (...a) => p.ps('check.ps1', '-DataFolder', p.data, '-ProxyPort', '9', '-NoPublicAddress', ...a);
    let r = await check(); assert.equal(r.code, 1); assert.match(r.out, /BAD +Host mode is off/); assert.match(r.out, /BAD +No public name/); assert.deepEqual(fs.readdirSync(p.data), []);
    put(p.json, JSON.stringify({ enabled: true, port: g.address().port, publicHost: 'localhost.invalid' })); r = await check(); assert.equal(r.code, 1); assert.match(r.out, /OK +It answers on 127/); assert.match(r.out, /OK +Port \d+ is on this PC only/); assert.match(r.out, /BAD +The proxy does not answer/); assert.match(r.out, /not in DNS/); assert.doesNotMatch(r.out, /ipify/);
  });
});
