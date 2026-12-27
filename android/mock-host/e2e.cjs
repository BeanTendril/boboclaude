// The app against the mock host on the test phone:  node e2e.cjs [test names, such as c3 k1 k2]     (needs: npm ci, both debug APKs built,
// emulator.ps1 start; --shots also takes pictures of the screens). Only ever talks to the device in outside.cjs. Without names: everything, from an empty app, with a real kill between k1 and k2.
const { spawn } = require('child_process'); const path = require('path'); const fs = require('fs');
const { adb, APP } = require('./outside.cjs');
const apk = (p) => path.join(__dirname, '..', 'app', 'build', 'outputs', 'apk', p);
const PC = Number(process.env.TM_MOCK_PORT || 7899); // another one when two run at once
const shots = process.argv.find((a) => /^--shots(=|$)/.test(a)); const only = process.argv.slice(2).filter((a) => a !== shots); // --shots=dark,large: only these looks
const src = path.join(__dirname, '..', 'app', 'src', 'androidTest', 'java', 'app', 'tasmeer', 'multi');
const has = (l) => l.filter((c) => fs.existsSync(path.join(src, c + '.kt')));
const home = new Map(); for (const c of has(['E2eTest', 'ActivityUiTest', 'VisualUiTest', 'PreviewTest'])) for (const m of fs.readFileSync(path.join(src, c + '.kt'), 'utf8').matchAll(/@Test fun (\w+)/g)) home.set(m[1], c); // which class a test is in
const all = [...home.keys()].sort(); const tests = only.length ? all.filter((t) => only.some((o) => t.startsWith(o))) : all;
// --shots: afterwards every main screen in each look, into mock-host/shots/ (git ignores it)
function takeShots() { // -> how many looks failed
  let bad = 0; const to = path.join(__dirname, 'shots'); const some = shots.split('=')[1]?.split(','); if (!some) fs.rmSync(to, { recursive: true, force: true }); fs.mkdirSync(to, { recursive: true }); const sh = (...a) => adb('shell', ...a); const from = `/sdcard/Android/data/${APP}/files/shots`;
  const look = ({ night = 'no', font = '1.0', lang = 'en' }) => { sh('cmd', 'uimode', 'night', night); sh('settings', 'put', 'system', 'font_scale', font); sh('cmd', 'locale', 'set-app-locales', APP, '--locales', lang); };
  // a slow start leaves Android's own "isn't responding" box over the app: the tests press right through it, a picture shows only the box (Dec 27, 2026)
  sh('settings', 'put', 'global', 'hide_error_dialogs', '1'); sh('am', 'broadcast', '-a', 'android.intent.action.CLOSE_SYSTEM_DIALOGS');
  const covered = () => /^ *Window #\d+ Window.*Application (Not Responding|Error)/m.test(sh('dumpsys', 'window', 'windows'));
  try {
    for (const [name, l] of Object.entries({ light: {}, dark: { night: 'yes' }, large: { night: 'yes', font: '2.0' }, hungarian: { lang: 'hu' }, landscape: { night: 'yes' } })) {
      if (some && !some.includes(name)) continue;
      look(l); const out = sh('am', 'instrument', '-w', '-e', 'class', has(['ShotsTest', 'ActivityShotsTest', 'VisualShotsTest']).map((c) => `${APP}.${c}`).join(','), '-e', 'look', name, `${APP}.test/androidx.test.runner.AndroidJUnitRunner`);
      if (!/OK \(/.test(out)) bad++, console.log(`shots ${name}: ${out.slice(0, 600)}`);
      if (covered()) bad++, console.log(`shots ${name}: a box of Android lies over the pictures`);
    }
    adb('pull', from + '/.', to); console.log(`${fs.readdirSync(to).length} pictures in ${to}`);
  } finally { look({}); }
  return bad;
}
const host = spawn(process.execPath, [path.join(__dirname, 'mock-host.cjs'), '--port', String(PC)], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
host.stdout.once('data', () => {
  let bad = 0;
  try {
    adb('install', '-r', '-t', apk('debug/app-debug.apk')); adb('install', '-r', '-t', apk('androidTest/debug/app-debug-androidTest.apk'));
    for (const n of [0, 1]) adb('reverse', 'tcp:' + (7899 + n), 'tcp:' + (PC + n)); // the phone always finds it at 7899
    if (!only.length || only.includes('a2')) adb('shell', 'pm', 'clear', APP);
    // one run for each stretch of one class (the runner takes a mixed list class by class, not in our order), and the app is killed after k1
    const groups = []; for (const t of tests) { if (!groups.length || t.startsWith('k2') || home.get(t) !== home.get(groups.at(-1)[0])) groups.push([]); groups.at(-1).push(t); }
    // the removal tests end with no PC: each stretch of them, and the pictures, starts from a fresh pairing
    const pair = () => { adb('shell', 'pm', 'clear', APP); adb('shell', 'am', 'instrument', '-w', '-e', 'class', `${APP}.E2eTest#a2_pairCompareConfirm`, `${APP}.test/androidx.test.runner.AndroidJUnitRunner`); };
    for (const g of groups) {
      if (g[0].startsWith('z')) pair();
      adb('shell', 'am', 'force-stop', APP);
      const out = adb('shell', 'am', 'instrument', '-w', '-r', '-e', 'class', g.map((t) => `${APP}.${home.get(t)}#${t}`).join(','), `${APP}.test/androidx.test.runner.AndroidJUnitRunner`);
      const seen = new Map(); const ran = new Set(); /* only what reported its own end counts */ let name = '';
      for (const block of out.split('INSTRUMENTATION_STATUS_CODE:')) { if (/^ 0\s/.test(block) && name) ran.add(name); const n = /test=(\w+)/.exec(block); if (n) name = n[1]; const st = /stack=([\s\S]*?)\nINSTRUMENTATION/.exec(block); if (st) seen.set(name, st[1].split('\n').slice(0, 3).join('\n   ')); }
      for (const t of g) { const why = seen.get(t) || (ran.has(t) ? '' : 'it did not run: not in the test APK, or the run broke off'); if (why) bad++; console.log((why ? 'FAIL ' : 'ok   ') + t + (why ? '\n   ' + why : '')); }
    }
    if (shots) { pair(); bad += takeShots(); }
  } catch (e) { bad++; console.error(e.message); }
  host.kill(); console.log(bad ? `${bad} failed` : `all ${tests.length} passed`); process.exitCode = bad ? 1 : 0;
});
