// The app on the test device driven from outside, by what a person sees (Dec 27, 2026). For smoke.cjs, gateway.cjs and e2e.cjs, which empty the
// app there: so they only ever talk to the device made for that, tasmeer-test2 on port 5586 (or the one in TM_PHONE, see emulator.ps1), and stop when another one answers.
const { spawnSync } = require('child_process'); const path = require('path');
const adbExe = path.join(process.env.ANDROID_HOME || path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk'), 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb'); const APP = 'app.tasmeer.multi'; const [AVD, PORT] = (process.env.TM_PHONE || 'tasmeer-test2:5586').split(':'); const SERIAL = 'emulator-' + PORT;
if (!/^tasmeer-test\d+$/.test(AVD) || PORT === '5584') throw new Error(`${AVD} on ${PORT} is no phone for these tests`);
const adb = (...a) => { const r = spawnSync(adbExe, ['-s', SERIAL, ...a], { encoding: 'utf8', windowsHide: true }); if (r.status) throw new Error(`adb ${a.join(' ')}: ${r.stdout}${r.stderr}`); return r.stdout; };
const is = adb('emu', 'avd', 'name').split(/\r?\n/)[0].trim(); if (is !== AVD) throw new Error(`${SERIAL} is "${is}", not ${AVD}: nothing done`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const screen = () => { try { adb('shell', 'uiautomator', 'dump', '/sdcard/w.xml'); return adb('shell', 'cat', '/sdcard/w.xml'); } catch { return ''; } };
async function see(words, ms = 20e3) { // -> the middle of what shows these words
  const end = Date.now() + ms; let x = '';
  while (Date.now() < end) { x = screen(); for (const n of x.match(/<node .*?bounds="[^"]*"/g) || []) { const t = [/ text=("|')(.*?)\1/, / content-desc=("|')(.*?)\1/].map((r) => (r.exec(n) || [])[2] || ''); if (t.some((s) => (words instanceof RegExp ? words.test(s) : s.includes(words)))) { const b = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(n).slice(1).map(Number); return [(b[0] + b[2]) >> 1, (b[1] + b[3]) >> 1]; } } await wait(300); }
  throw new Error(`never saw "${words}"`);
}
const tap = async (words) => { const [x, y] = await see(words); adb('shell', 'input', 'tap', String(x), String(y)); await wait(400); };
const type = (t) => adb('shell', 'input', 'text', t.replace(/ /g, '%s'));
// the app as if just installed, open, and paired up to the number to compare; `code` is asked for only when it is needed
async function fresh(apk, port, code, address = 'http://127.0.0.1:7899') {
  adb('install', '-r', '-t', apk || path.join(__dirname, '..', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk')); adb('shell', 'pm', 'clear', APP); if (port) adb('reverse', 'tcp:7899', 'tcp:' + port); adb('logcat', '-c');
  adb('shell', 'am', 'start', '-W', '-n', APP + '/.MainActivity');
  await tap('Address of your PC'); type(address); await tap('Pairing code'); type(await code()); adb('shell', 'input', 'keyevent', 'KEYCODE_ENTER'); await see('Compare the number');
}
const up = async (w) => { for (let i = 0; ; i++) try { return await see(w, 6e3); } catch (e) { if (i > 5) throw e; adb('shell', 'input', 'swipe', '540', '700', '540', '1300', '400'); } }; // looks for it further up
const say = async (words, box = 'Message') => { await tap(box); type(words); await tap('Send'); };
module.exports = { APP, adb, wait, screen, see, up, tap, type, fresh, say };
