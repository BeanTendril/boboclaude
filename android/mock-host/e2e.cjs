// The app against the mock host on the test phone:  node e2e.cjs [test names, such as c3 k1 k2]     (needs: npm ci, both debug APKs built,
// emulator.ps1 start; --shots also takes pictures of the screens). Only ever talks to emulator-5584. Without names: everything, from an empty app, with a real kill between k1 and k2.
const { spawn, spawnSync } = require('child_process'); const path = require('path'); const fs = require('fs');
const sdk = process.env.ANDROID_HOME || path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
const adbExe = path.join(sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb'); const SERIAL = 'emulator-5584'; const APP = 'app.tasmeer.multi';
const adb = (...a) => { const r = spawnSync(adbExe, ['-s', SERIAL, ...a], { encoding: 'utf8', windowsHide: true }); if (r.status) throw new Error(`adb ${a.join(' ')}: ${r.stdout}${r.stderr}`); return r.stdout; };
const apk = (p) => path.join(__dirname, '..', 'app', 'build', 'outputs', 'apk', p);
const shots = process.argv.includes('--shots'); const only = process.argv.slice(2).filter((a) => a !== '--shots');
const src = fs.readFileSync(path.join(__dirname, '..', 'app', 'src', 'androidTest', 'java', 'app', 'tasmeer', 'multi', 'E2eTest.kt'), 'utf8');
const all = [...src.matchAll(/@Test fun (\w+)/g)].map((m) => m[1]).sort(); const tests = only.length ? all.filter((t) => only.some((o) => t.startsWith(o))) : all;
// --shots: afterwards every main screen in each look, into mock-host/shots/ (git ignores it)
function takeShots() {
  const to = path.join(__dirname, 'shots'); fs.rmSync(to, { recursive: true, force: true }); fs.mkdirSync(to); const sh = (...a) => adb('shell', ...a); const from = `/sdcard/Android/data/${APP}/files/shots`;
  const look = ({ night = 'no', font = '1.0', lang = 'en', turn = '0' }) => { sh('cmd', 'uimode', 'night', night); sh('settings', 'put', 'system', 'font_scale', font); sh('cmd', 'locale', 'set-app-locales', APP, '--locales', lang); sh('settings', 'put', 'system', 'accelerometer_rotation', '0'); sh('settings', 'put', 'system', 'user_rotation', turn); };
  try {
    for (const [name, l] of Object.entries({ light: {}, dark: { night: 'yes' }, large: { night: 'yes', font: '2.0' }, hungarian: { lang: 'hu' }, landscape: { night: 'yes', turn: '1' } })) {
      look(l); const out = sh('am', 'instrument', '-w', '-e', 'class', `${APP}.ShotsTest`, '-e', 'look', name, `${APP}.test/androidx.test.runner.AndroidJUnitRunner`);
      if (!/OK \(/.test(out)) console.log(`shots ${name}: ${out.slice(0, 600)}`);
    }
    adb('pull', from + '/.', to); console.log(`${fs.readdirSync(to).length} pictures in ${to}`);
  } finally { look({}); }
}
const host = spawn(process.execPath, [path.join(__dirname, 'mock-host.cjs')], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
host.stdout.once('data', () => {
  let bad = 0;
  try {
    adb('install', '-r', '-t', apk('debug/app-debug.apk')); adb('install', '-r', '-t', apk('androidTest/debug/app-debug-androidTest.apk'));
    for (const p of ['7899', '7900']) adb('reverse', 'tcp:' + p, 'tcp:' + p);
    if (!only.length || only.includes('a2')) adb('shell', 'pm', 'clear', APP);
    // all in one run, but the app is killed after k1
    const groups = []; for (const t of tests) { if (!groups.length || t.startsWith('k2')) groups.push([]); groups.at(-1).push(t); }
    for (const g of groups) {
      adb('shell', 'am', 'force-stop', APP);
      const out = adb('shell', 'am', 'instrument', '-w', '-r', '-e', 'class', g.map((t) => `${APP}.E2eTest#${t}`).join(','), `${APP}.test/androidx.test.runner.AndroidJUnitRunner`);
      const seen = new Map(); let name = '';
      for (const block of out.split('INSTRUMENTATION_STATUS_CODE:')) { const n = /test=(\w+)/.exec(block); if (n) name = n[1]; const st = /stack=([\s\S]*?)\nINSTRUMENTATION/.exec(block); if (st) seen.set(name, st[1].split('\n').slice(0, 3).join('\n   ')); }
      const ended = /OK \(|Tests run:/.test(out);
      for (const t of g) { const why = seen.get(t) || (ended ? '' : 'the run broke off: ' + out.slice(-400)); if (why) bad++; console.log((why ? 'FAIL ' : 'ok   ') + t + (why ? '\n   ' + why : '')); }
    }
    if (shots) takeShots();
  } catch (e) { bad++; console.error(e.message); }
  host.kill(); console.log(bad ? `${bad} failed` : `all ${tests.length} passed`); process.exitCode = bad ? 1 : 0;
});
