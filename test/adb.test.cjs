// The phone app over USB (Dec 28, 2026): node --test test/adb.test.cjs
const test = require('node:test');
const assert = require('node:assert');
const adb = require('../src/adb');

const LIST = 'List of devices attached\nR5CX0000001  device usb:1-2 product:a model:SM_G998B device:p3s transport_id:1\nemulator-5554  unauthorized transport_id:2\n* daemon started successfully *\n\n';

test('adb devices: serial, state, model', () => {
  assert.deepEqual(adb.parseDevices(LIST), [
    { serial: 'R5CX0000001', state: 'device', model: 'SM G998B' },
    { serial: 'emulator-5554', state: 'unauthorized', model: '' },
  ]);
});

const fake = (answers) => { const ran = []; return { ran, run: async (args) => { ran.push(args.join(' ')); for (const [k, v] of answers) if (args.join(' ').includes(k)) { if (v instanceof Error) throw v; return v; } return ''; } }; };

test('each ready phone says which version it has', async () => {
  const f = fake([['devices -l', LIST], ['dumpsys', '  versionCode=4\n    versionName=1.3.0\n']]);
  const l = await adb.list(f.run);
  assert.deepEqual(l.map((d) => d.version), ['1.3.0', '']);
  assert.equal(f.ran.filter((a) => a.includes('dumpsys')).length, 1, 'an unauthorized phone is not asked');
});

test('install only on a listed, ready phone, and say why it failed', async () => {
  const ok = fake([['devices -l', LIST], ['install', 'Performing Streamed Install\nSuccess\n']]);
  assert.deepEqual(await adb.install(ok.run, 'R5CX0000001', 'a.apk'), { ok: true });
  assert.ok(ok.ran.includes('-s R5CX0000001 install -r a.apk'));
  for (const s of ['nope', 'emulator-5554', '; rm -rf /']) assert.match((await adb.install(ok.run, s, 'a.apk')).error, /not connected/);
  const bad = fake([['devices -l', LIST], ['install', new Error('Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE: x]')]]);
  assert.match((await adb.install(bad.run, 'R5CX0000001', 'a.apk')).error, /another key/);
});
