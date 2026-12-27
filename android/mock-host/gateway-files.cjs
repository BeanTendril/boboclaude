// Visuals, pictures, files and artifacts against the PC's real gateway (Dec 27, 2026): a made-up PC in the Temp folder, as in gateway.cjs.
//   node gateway-files.cjs      (emulator.ps1 start, the debug APK, and npm ci in the root of this repository)
const path = require('path'); const fs = require('fs'); const assert = require('assert');
const { adb, screen, see, tap, fresh, wait, APP } = require('./outside.cjs');
process.env.TEMP = process.env.TMP = fs.realpathSync.native(require('os').tmpdir()); // see gateway.cjs
const root = path.join(__dirname, '..', '..'); const { makePc, until } = require(path.join(root, 'test', 'helpers', 'mobile-rig.cjs'));
const ok = (s) => console.log('ok   ' + s); let n = 0;
const show = (files, caption = '') => ({ type: 'tool_use', id: 'toolu_f' + ++n, name: 'mcp__tasmeer_multi__send_user_file', input: { files, caption } });
const up = async (w) => { for (let i = 0; ; i++) try { return await see(w, 6e3); } catch (e) { if (i > 5) throw e; adb('shell', 'input', 'swipe', '540', '700', '540', '1300', '400'); } }; // looks for it further up
const start = () => adb('shell', 'am', 'start', '-W', '-n', APP + '/.MainActivity'); const cached = () => adb('shell', `run-as ${APP} find cache -type f`).split(/\r?\n/).filter((l) => /cache\/files\//.test(l));
const shot = (n) => { const to = path.join(__dirname, 'shots'); fs.mkdirSync(to, { recursive: true }); adb('shell', 'screencap -p /sdcard/s.png'); adb('pull', '/sdcard/s.png', path.join(to, n + '.png')); };
(async () => {
  const pc = makePc();
  try {
    const at = path.join(pc.tmp, 'work', 'out'); fs.mkdirSync(at, { recursive: true }); const f = (name, data) => { const p = path.join(at, name); fs.writeFileSync(p, data); return p; };
    const bars = f('bars.tmviz.json', fs.readFileSync(path.join(root, 'test', 'fixtures', 'tmviz', 'bar-filter.tmviz.json'))); const { hills, SVG, PAGE } = require('./visuals.cjs');
    pc.chat('shop', [['Charts please', [show([bars], 'The builds'), 'There it is.']]]);
    pc.chat('garden', [['A picture please', [show([f('hills.png', hills), f('way.svg', SVG)], 'Two pictures'), show([f('notes.txt', 'made-up notes\n')], 'The notes'), show([f('counter.html', PAGE)], 'A page'), 'Here you are.']]]);
    await pc.start(); await fresh('', pc.host.port, async () => pc.auth().newPairing().code); const [p] = pc.auth().pending(); await see(p.check); pc.auth().confirm(p.id); ok('paired');
    await tap('A picture please'); await up('Picture: way.svg'); await up('Picture: hills.png'); ok('a picture and a drawing come by ticket and are shown'); await tap('Back'); await tap('A picture please'); await tap('notes.txt'); await see('made-up notes'); ok('a text opens'); await tap('Back');
    await tap('counter.html'); const t0 = Date.now(); await see('A small page', 30e3); await tap('Tap me'); await see('network: no'); shot('page'); ok(`a page opens under the bar of the app and its button works (${Date.now() - t0} ms)`); await tap('Back'); await tap('Back');
    const toCharts = async (when) => { await tap('Files from your chats'); await see('Build time by day'); await see('To the chat: A picture please'); await tap('To the chat: Charts please'); await see('There it is.'); await see(/^Bar chart\. .*Windows: Mon 83 s/); ok('the artifact leads to its own chat ' + when); await tap('Back'); };
    await toCharts('at first');
    adb('shell', 'am', 'force-stop', APP); start(); await toCharts('after the app was killed');
    await pc.host.do('quit').catch(() => {}); await pc.host.gone(); await see('cannot be reached', 40e3); await pc.start(); adb('reverse', 'tcp:7899', 'tcp:' + pc.host.port); await until(() => !/cannot be reached/.test(screen()), 60e3, 'the connection'); await toCharts('after the PC side was started again');
    fs.unlinkSync(path.join(at, 'notes.txt')); await tap('Files from your chats'); await see('The notes'); await see('not there any more'); ok('a file that is gone keeps its name and its words'); await tap('Back');
    assert(cached().length >= 3, 'files in the cache: ' + cached()); for (const d of pc.auth().devices()) pc.auth().remove(d.id || d.deviceId); await see('removed on your PC', 45e3); await wait(500); assert.deepEqual(cached(), []); ok('removed on the PC: the cache is empty');
    assert(!/FATAL EXCEPTION/.test(adb('logcat', '-d'))); ok('no crash');
  } catch (e) { const t = [...screen().matchAll(/ (?:text|content-desc)="([^"]+)"/g)].map((m) => m[1]).join(' | '); console.error('FAIL ' + e.message + '\non the screen: ' + t.slice(0, 900) + '\nhost: ' + (pc.host ? pc.host.err.slice(-600) : '')); process.exitCode = 1; } finally { await pc.stop(); await wait(100); }
})();
