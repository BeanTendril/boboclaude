// The app against the PC's real gateway (server/mobile) instead of the mock (Dec 27, 2026): a made-up PC in the Temp folder with the fake
// Claude Code, from the PC side's own test helper. No real chat or account is touched.
//   node gateway.cjs [folder of a copy of this repository that has server/mobile]      (emulator.ps1 start, the debug APK, and npm ci in that folder)
//   node gateway.cjs --https      the same over HTTPS and WSS through a real Caddy (https.cjs; both APKs, TM_PHONE set, ports 18443 and 17879)
const path = require('path'); const assert = require('assert');
const { APP, adb, screen, see, tap, fresh, say, wait } = require('./outside.cjs');
process.env.TEMP = process.env.TMP = require('fs').realpathSync.native(require('os').tmpdir()); // a short path (NAME~1) crashes Node's file watching on Windows
const web = process.argv.includes('--https') ? require('./https.cjs') : null; const folder = process.argv.slice(2).find((a) => !a.startsWith('--'));
const { makePc, until } = require(path.join(path.resolve(folder || path.join(__dirname, '..', '..')), 'test', 'helpers', 'mobile-rig.cjs'));
const shot = (n) => { const to = path.join(__dirname, 'shots'); require('fs').mkdirSync(to, { recursive: true }); adb('shell', 'screencap -p /sdcard/s.png'); adb('pull', '/sdcard/s.png', path.join(to, n + '.png')); };
const ok = (s) => console.log('ok   ' + s);
(async () => {
  const pc = makePc({ env: { TM_FAKE_STEP_MS: '60000', ...(web ? { TM_GW_PORT: String(web.GATEWAY) } : {}) } });
  const idle = () => { const x = screen(); return x && !/(text|desc)="Stop"/.test(x); };
  try {
    const shed = pc.chat('shop', [['Plan the shed', 'Base, frame, roof.'], ['And the door?', 'Last.']]); pc.chat('long', Array.from({ length: 130 }, (_x, i) => ['question ' + i, 'answer ' + i])); const said = (t) => pc.userTexts(shed).filter((x) => x === t).length;
    const papers = path.join(pc.tmp, 'work', 'papers'); const list = path.join(papers, 'list.txt'); const chart = path.join(papers, 'build.tmviz.json');
    pc.chat('papers', [['Send me the list', [{ type: 'tool_use', id: 't1', name: 'SendUserFile', input: { files: [list, chart], caption: 'Here they are' } }, 'Sent.']]]);
    require('fs').writeFileSync(list, 'made-up list from the PC\n'); require('fs').copyFileSync(path.join(__dirname, '..', '..', 'test', 'fixtures', 'tmviz', 'bar-filter.tmviz.json'), chart);
    if (web) await web.start();
    await pc.start(); await fresh('', web ? 0 : pc.host.port, async () => pc.auth().newPairing().code, web ? web.address : undefined);
    const [p] = pc.auth().pending(); await see(p.check); pc.auth().confirm(p.id); ok('paired, both show ' + p.check);
    await tap('Plan the shed'); await see('Base, frame, roof.'); await see('Last.'); ok('list, chat with its history');
    await say('And paint'); await see('ANSWER And paint'); assert.equal(said('And paint'), 1); ok('sent once, answered');
    await say('PERMIT.[PERM]'); await see('Allow'); const short = /may be shortened/.test(screen()); const old = !require('fs').existsSync(path.join(path.resolve(process.argv[2] || path.join(__dirname, '..', '..')), 'server', 'mobile', 'asks.js')); assert.equal(short, old, 'only an older PC sends a short form'); shot('permission'); ok(old ? 'an older PC: the card says that it may be shortened' : 'the card shows all that the PC sends'); await tap('Allow'); await see('PERM allow'); ok('allowed from the phone');
    await say('AGAIN.[PERM]'); await tap('Do not allow'); await see('PERM deny'); ok('refused from the phone');
    await say('[ASK]'); await see('Pick one'); await tap('Stop'); await see('Attach'); await until(async () => !/text="Stop"|desc="Stop"/.test(screen()), 15000, 'the stop'); ok('a question is shown; stopped from the phone'); await say('[ASK].again'); await see('Pick one'); await tap('Blue'); await tap('Send the answer'); await see(/PICKED .*Blue/); ok('a question answered from the phone');
    await say('[STEP].cut'); await see('running'); await say('meanwhile'); await see('You: meanwhile'); ok('a running step is shown, and a message sent into the reply stays to be seen');
    // Dec 27, 2026: the gateway sends no `queue` event for a message sent into a reply, so the phone learns that it waits only when it opens the chat again
    await tap('Back'); await tap('Plan the shed'); await tap('Take back'); await until(() => !/Take back/.test(screen()), 8000, 'the take back'); await tap('Stop'); await until(idle, 8000, 'the stop'); await wait(3000);
    assert(!/meanwhile|STEP DONE/.test(JSON.stringify(pc.linesOf(shed)))); ok('taken back, and stopped in the middle of an answer: neither reached the chat');
    await tap('Send'); await see('ANSWER meanwhile'); ok('its text was back in the box and could be sent after all');
    await say('[STEP].long'); await see('Stop'); await say('in between'); await see('STEP DONE, in between', 90e3); assert.equal(JSON.stringify(pc.linesOf(shed)).split('in between').length > 1, true); ok('a message while it works is read in the same answer');
    const NOTE = 'made-up file from the phone\n'; adb('shell', `mkdir -p /sdcard/Download && printf '${NOTE.trim()}\\n' > /sdcard/Download/tm-note.txt`); await tap('Attach'); await tap('Files'); await tap('Show roots'); await tap('Downloads'); await tap(/^tm-note\.txt$/); await see('Remove tm-note.txt'); await say('with a file'); await see('ANSWER with a file');
    const at = /- ([^\n]*tm-note[^\n]*)/.exec(pc.userTexts(shed).at(-1)); assert(at, 'the message names the file'); assert.equal(require('fs').readFileSync(at[1].trim(), 'utf8'), NOTE); ok("a file picked in the phone's own picker arrives whole");
    if (web) { // the line between the phone and the proxy goes while an answer is being made
      await say('[STEP].line'); await see('Stop'); await web.proxy(false); await see('cannot be reached'); await say('while cut'); await see('Goes out when'); assert.equal(said('while cut'), 0);
      // back in time it joins the running answer, later it gets one of its own: once either way
      await web.proxy(true); await see(/(STEP DONE, |ANSWER )while cut/, 90e3); await see('STEP DONE'); assert.equal(said('[STEP].line'), 1); assert.equal(JSON.stringify(pc.linesOf(shed)).match(/(STEP DONE, |ANSWER )while cut/g).length, 1); ok('the line was cut and restored: the answer came, and the waiting message went out once');
    }
    await see('Attach'); await pc.host.do('quit').catch(() => {}); await pc.host.gone(); await see('cannot be reached'); await say('while away'); await see('Goes out when'); assert.equal(said('while away'), 0);
    await pc.start(); if (!web) adb('reverse', 'tcp:7899', 'tcp:' + pc.host.port); await see('ANSWER while away', 60e3); assert.equal(said('while away'), 1); ok('the PC went away and came back: the waiting message went out once');
    await tap('Back'); await tap('question 0'); await see('answer 129'); ok('a long chat opens at its end'); await tap('Back');
    await tap('Send me the list'); await see('Build time by day'); ok('a visual is shown');
    await tap('list.txt'); await until(() => { try { return adb('shell', `run-as ${APP} sh -c 'cat cache/files/*'`).includes('made-up list from the PC'); } catch { return false; } }, 20000, 'the file on the phone'); ok('a file came down whole');
    for (let i = 0; i < 3 && !/text="Here they are"/.test(screen()); i++) { adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await wait(700); } await tap('Back');
    await tap('New chat'); await tap('shop'); await tap('Who answers'); await tap('Claude two'); await tap('Sonnet'); await tap('Close'); await see('Who answers: Claude two, Sonnet'); const before = pc.starts().length; await say('a new one', 'What should be done'); await see('ANSWER a new one', 30e3);
    const st = pc.starts().slice(before); assert.equal(st.length, 1); assert.match(st[0].env.CLAUDE_CONFIG_DIR || '', /c-two$/); assert.match(st[0].cwd, /shop$/); assert.equal(st[0].argv[st[0].argv.indexOf('--model') + 1], 'sonnet'); ok('new chat in the picked folder, on the picked account and model'); await tap('Back');
    await tap('Accounts'); await see('Claude two'); await see('90% left'); ok('accounts and limits'); await tap('Close');
    const pref = path.join(pc.data, 'claude-preference.json'); require('fs').writeFileSync(pref, JSON.stringify({ accountId: 'main-claude', only: true })); await tap('Plan the shed'); await tap('Who answers'); await tap('Claude two'); await wait(500); shot('locked'); await tap('Close'); await see('Who answers: Claude, ');
    await say('who is it'); await see('ANSWER who is it'); assert(!/c-two$/.test(pc.starts().at(-1).env.CLAUDE_CONFIG_DIR || '')); ok("one locked account: the picker stays on it, and it answers (the sentence is in shots/locked.png)"); await tap('Back');
    await tap('New chat'); await tap('Who answers'); await tap('Claude two'); await tap('Close'); await say('on the wrong one', 'What should be done'); await see('Only the account'); await tap('Take back'); await see('on the wrong one'); ok('a new chat on another account: refused in the words of the PC, the text is kept'); require('fs').unlinkSync(pref); await tap('Back');
    for (const d of pc.auth().devices()) pc.auth().remove(d.id || d.deviceId); await see('removed on your PC', 45e3); ok('removed on the PC: the phone is out');
    assert(!/FATAL EXCEPTION/.test(adb('logcat', '-d'))); ok('no crash');
    if (web) { await web.badCertificates(ok); await web.release(ok); }
  } catch (e) { const t = [...screen().matchAll(/ (?:text|content-desc)="([^"]+)"/g)].map((m) => m[1]).join(' | '); console.error('FAIL ' + e.message + '\non the screen: ' + t.slice(0, 900) + '\nhost: ' + (pc.host ? pc.host.err.slice(-600) : '')); process.exitCode = 1; } finally { await pc.stop(); if (web) await web.stop(); await wait(100); }
})();
