// The shrunk app driven from outside, by what a person sees: what R8 breaks shows only here.
//   gradlew assembleDebug -Ptm.minify   then   node smoke.cjs      (emulator-5584; it empties the app there first)
const { spawn, spawnSync } = require('child_process'); const path = require('path'); const assert = require('assert');
const adbExe = path.join(process.env.ANDROID_HOME || path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk'), 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb'); const APP = 'app.tasmeer.multi';
const adb = (...a) => { const r = spawnSync(adbExe, ['-s', 'emulator-5584', ...a], { encoding: 'utf8', windowsHide: true }); if (r.status) throw new Error(`adb ${a.join(' ')}: ${r.stdout}${r.stderr}`); return r.stdout; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const ctl = (p) => fetch('http://127.0.0.1:7900' + p, { method: 'POST' }).then((r) => r.json());
const screen = () => { try { adb('shell', 'uiautomator', 'dump', '/sdcard/w.xml'); return adb('shell', 'cat', '/sdcard/w.xml'); } catch { return ''; } };
async function see(words, ms = 20e3) { // -> the middle of what shows these words
  const end = Date.now() + ms; let x = '';
  while (Date.now() < end) { x = screen(); for (const n of x.match(/<node .*?bounds="[^"]*"/g) || []) { const t = [/ text=("|')(.*?)\1/, / content-desc=("|')(.*?)\1/].map((r) => (r.exec(n) || [])[2] || ''); if (t.some((s) => s.includes(words))) { const b = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(n).slice(1).map(Number); return [(b[0] + b[2]) >> 1, (b[1] + b[3]) >> 1]; } } await wait(300); }
  throw new Error(`never saw "${words}"`);
}
const tap = async (words) => { const [x, y] = await see(words); adb('shell', 'input', 'tap', String(x), String(y)); await wait(400); };
const type = (t) => adb('shell', 'input', 'text', t.replace(/ /g, '%s'));
const host = spawn(process.execPath, [path.join(__dirname, 'mock-host.cjs')], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
host.stdout.once('data', async () => {
  try {
    adb('install', '-r', '-t', process.argv[2] || path.join(__dirname, '..', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk')); adb('shell', 'pm', 'clear', APP); adb('reverse', 'tcp:7899', 'tcp:7899'); adb('logcat', '-c');
    adb('shell', 'am', 'start', '-W', '-n', APP + '/.MainActivity');
    await tap('Address of your PC'); type('http://127.0.0.1:7899'); await tap('Pairing code'); type((await ctl('/pair')).code); adb('shell', 'input', 'keyevent', 'KEYCODE_ENTER');
    await see('Compare the number'); const [p] = await ctl('/pending'); await see(p.check); await ctl('/confirm'); console.log('ok   paired, both show ' + p.check);
    await tap('Every kind of entry'); await see('npm run watch'); console.log('ok   list, chat, entries'); await tap('Back');
    await tap('A quiet chat'); await tap('Message'); type('hello from outside'); await tap('Send'); await see('console.log', 30e3); const s = await ctl('/stats'); assert.deepEqual(s.runs.map((r) => r.text), ['hello from outside']); console.log('ok   sent once, answer streamed');
    const log = adb('logcat', '-d'); assert(!/FATAL EXCEPTION/.test(log)); assert(!/"key"|hello from outside|hmac/i.test(log.split('\n').filter((l) => !/InputMethod|adbd|AiAi/i.test(l)).join('\n')), 'the log holds something of the chat'); console.log('ok   no crash, nothing of the chat in the log');
  } catch (e) { console.error('FAIL ' + e.message); process.exitCode = 1; } finally { host.kill(); }
});
