// The shrunk app driven from outside, by what a person sees: what R8 breaks shows only here.
//   gradlew assembleDebug -Ptm.minify   then   node smoke.cjs      (emulator.ps1 start; it empties the app there first)
const { spawn } = require('child_process'); const path = require('path'); const assert = require('assert');
const { adb, wait, see, up, tap, fresh, say } = require('./outside.cjs'); const PC = Number(process.env.TM_MOCK_PORT || 7899); /* as in e2e.cjs */ const ctl = (p) => fetch(`http://127.0.0.1:${PC + 1}` + p, { method: 'POST' }).then((r) => r.json());
const host = spawn(process.execPath, [path.join(__dirname, 'mock-host.cjs'), '--port', String(PC)], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
host.stdout.once('data', async () => {
  try {
    await fresh(process.argv[2], PC, async () => (await ctl('/pair')).code);
    const [p] = await ctl('/pending'); await see(p.check); await ctl('/confirm'); console.log('ok   paired, both show ' + p.check);
    await tap('Every kind of entry'); await see('npm run watch'); console.log('ok   list, chat, entries'); await tap('Back');
    await tap('A quiet chat'); await say('hello from outside'); await see('console.log', 30e3); const s = await ctl('/stats'); assert.deepEqual(s.runs.map((r) => r.text), ['hello from outside']); console.log('ok   sent once, answer streamed');
    await tap('Back'); await tap('Everything that can be drawn'); await tap('counter.html'); const t0 = Date.now(); await see('A small page', 30e3); await tap('Tap me'); await see('network: no'); console.log(`ok   a page opens in its own process, without a network (${Date.now() - t0} ms)`); await tap('Back');
    await up('Picture: way.svg'); await up(/^Flow chart/); await up('Full screen'); await tap('Full screen'); await tap('Larger'); await tap('Back'); await see('Message'); console.log('ok   an SVG, a flow chart, full screen');
    await tap('Back');
    await ctl('/act?do=chats&key=claude:live'); await tap('An answer under way'); await ctl('/act?do=ask&kind=edit&key=claude:live'); await see('This is outside the folder of the chat.'); await tap('Allow'); for (let i = 0; i < 20 && !(await ctl('/stats')).answered.length; i++) await wait(250); assert.equal((await ctl('/stats')).answered.length, 1); console.log('ok   a card read whole and answered once');
    const log = adb('logcat', '-d'); assert(!/FATAL EXCEPTION/.test(log)); assert(!/"key"|hello from outside|hmac/i.test(log.split('\n').filter((l) => !/InputMethod|adbd|AiAi/i.test(l)).join('\n')), 'the log holds something of the chat'); console.log('ok   no crash, nothing of the chat in the log');
  } catch (e) { console.error('FAIL ' + e.message); process.exitCode = 1; } finally { host.kill(); }
});
