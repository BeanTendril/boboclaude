// The app against the PC's real gateway (server/mobile) instead of the mock (Dec 27, 2026): a made-up PC in the Temp folder with the fake
// Claude Code, from the PC side's own test helper. No real chat or account is touched.
//   node gateway.cjs [folder of a copy of this repository that has server/mobile]      (emulator.ps1 start and the debug APK)
const path = require('path'); const assert = require('assert');
const { adb, screen, see, tap, fresh, say, wait } = require('./outside.cjs');
process.env.TEMP = process.env.TMP = require('fs').realpathSync.native(require('os').tmpdir()); // a short path (NAME~1) crashes Node's file watching on Windows
const { makePc, until } = require(path.join(path.resolve(process.argv[2] || path.join(__dirname, '..', '..')), 'test', 'helpers', 'mobile-rig.cjs'));
const ok = (s) => console.log('ok   ' + s);
(async () => {
  const pc = makePc({ env: { TM_FAKE_STEP_MS: '6000' } });
  try {
    const shed = pc.chat('shop', [['Plan the shed', 'Base, frame, roof.'], ['And the door?', 'Last.']]); pc.chat('long', Array.from({ length: 130 }, (_x, i) => ['question ' + i, 'answer ' + i])); const said = (t) => pc.userTexts(shed).filter((x) => x === t).length;
    await pc.start(); await fresh('', pc.host.port, async () => pc.auth().newPairing().code);
    const [p] = pc.auth().pending(); await see(p.check); pc.auth().confirm(p.id); ok('paired, both show ' + p.check);
    await tap('Plan the shed'); await see('Base, frame, roof.'); await see('Last.'); ok('list, chat with its history');
    await say('And paint'); await see('ANSWER And paint'); assert.equal(said('And paint'), 1); ok('sent once, answered');
    await say('PERMIT.[PERM]'); await tap('Allow'); await see('PERM allow'); ok('allowed from the phone');
    await say('[ASK]'); await see('Pick one'); await tap('Stop'); await see('Attach'); await until(async () => !/text="Stop"|desc="Stop"/.test(screen()), 15000, 'the stop'); ok('a question is shown; stopped from the phone');
    await say('[STEP].long'); await see('Stop'); await say('meanwhile'); await until(() => /meanwhile/.test(JSON.stringify(pc.linesOf(shed))), 20000, 'the second message'); ok('a message while it works');
    await see('Attach'); await pc.host.do('quit').catch(() => {}); await pc.host.gone(); await see('cannot be reached'); await say('while away'); await see('Goes out when'); assert.equal(said('while away'), 0);
    await pc.start(); adb('reverse', 'tcp:7899', 'tcp:' + pc.host.port); await see('ANSWER while away', 60e3); assert.equal(said('while away'), 1); ok('the PC went away and came back: the waiting message went out once');
    await tap('Back'); await tap('question 0'); await see('answer 129'); ok('a long chat opens at its end'); await tap('Back');
    await tap('Accounts'); await see('Claude two'); await see('90% left'); ok('accounts and limits'); adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
    for (const d of pc.auth().devices()) pc.auth().remove(d.id || d.deviceId); await see('removed on your PC', 45e3); ok('removed on the PC: the phone is out');
    assert(!/FATAL EXCEPTION/.test(adb('logcat', '-d'))); ok('no crash');
  } catch (e) { const t = [...screen().matchAll(/ (?:text|content-desc)="([^"]+)"/g)].map((m) => m[1]).join(' | '); console.error('FAIL ' + e.message + '\non the screen: ' + t.slice(0, 900) + '\nhost: ' + (pc.host ? pc.host.err.slice(-600) : '')); process.exitCode = 1; } finally { await pc.stop(); await wait(100); }
})();
