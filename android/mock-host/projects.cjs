// Projects, workers, the mode and the PC's settings on the phone, against the PC's real gateway (Dec 29, 2026). A made-up PC, as in gateway.cjs.
//   node projects.cjs [an APK]      (emulator.ps1 start, and the debug APK built; one built without google-services.json shows that the PC's project is enough)
const fs = require('fs'); const path = require('path'); const assert = require('assert'); const { APP, adb, screen, see, tap, fresh } = require('./outside.cjs');
process.env.TEMP = process.env.TMP = fs.realpathSync.native(require('os').tmpdir());
const { makePc, until } = require('../../test/helpers/mobile-rig.cjs');
const shot = (n) => { const to = path.join(__dirname, 'shots'); fs.mkdirSync(to, { recursive: true }); adb('shell', 'screencap -p /sdcard/s.png'); adb('pull', '/sdcard/s.png', path.join(to, n + '.png')); };
const ok = (s) => console.log('ok   ' + s); const down = () => adb('shell', 'input swipe 540 1900 540 700 300');
(async () => {
  const pc = makePc({ env: { TM_FAKE_HELPER_MS: '600000' } });
  try {
    const lead = pc.chat('shop', [['Build the shop', 'I will split it up.']]); const t0 = Date.now() - 13 * 3600e3;
    const task = (id, title, state, more) => ({ id, title, brief: 'Do it', state, where: 'pc', key: '', keys: [], cloudId: '', cloudUrl: '', accountId: 'c-two', model: '', effort: '', own: false, copy: null, steps: [{ text: 'Look', done: true }, { text: 'Build', done: state === 'done' }], note: '', question: '', outputs: [], after: [], createdAt: t0, startedAt: t0, stateAt: t0, ...more });
    const pr = (n, more) => ({ kind: 'pr', label: 'shop #' + n, url: 'https://github.com/example/shop/pull/' + n, ...more });
    fs.writeFileSync(path.join(pc.data, 'projects.json'), JSON.stringify({ v: 1, projects: [{ id: 'p1', name: 'Shop', goal: 'A shop', folder: lead.cwd, leadKey: lead.key, where: 'pc', worker: {}, memory: [], createdAt: t0, tasks: [
      task('a', 'Put it together', 'done', { note: 'Done and looked over. It went to the main branch with the fifth pull request, and nobody has tried it with a real mouse yet.', outputs: [pr(5, { state: 'merged' })] }),
      task('b', 'The walking part', 'review', { note: 'Ready to look at.', outputs: [pr(3, { draft: true }), pr(4, { state: 'open', checks: 'pass' })] })] }] }));
    const app = { appId: '1:123456789012:android:0123456789abcdef012345', apiKey: 'AIza' + 'x'.repeat(35) };
    fs.writeFileSync(path.join(pc.data, 'fcm-key.json'), JSON.stringify({ project_id: 'made-up', private_key: 'none' })); fs.writeFileSync(path.join(pc.data, 'google-services.json'), JSON.stringify({ project_info: { project_id: 'made-up' }, client: [{ client_info: { mobilesdk_app_id: app.appId, android_client_info: { package_name: APP } }, api_key: [{ current_key: app.apiKey }] }] }));
    const h = await pc.start(); await fresh(process.argv[2] || '', h.port, async () => pc.auth().newPairing().code); const [p] = pc.auth().pending(); await see(p.check); pc.auth().confirm(p.id);
    await tap(/^Allow$|^ALLOW$/);
    assert(adb('shell', `run-as ${APP} cat shared_prefs/push.xml`).includes(app.appId)); ok('asked for notifications, with the project the PC gave');
    const project = async () => (await h.call('projects'))[0];
    await tap('Build the shop'); await see('Tasks 2'); await see(/Workers: /); await see('Lead'); shot('p1-chat'); ok('the lead chat has its tasks and its workers');
    await tap(/^Workers: /); await see(/For the workers that start/); shot('p2-workers'); await tap('Claude two'); await until(async () => (await project()).worker.accountId === 'c-two', 10000, 'the account'); ok('the workers got another account'); await tap('Close');
    await tap('Tasks 2'); await see('Put it together'); await see('shop #5'); shot('p3-tasks'); ok('the tasks, as in the window');
    await tap('The walking part'); await see('Verify'); shot('p4-task'); await tap('Mark as done'); await until(async () => (await project()).tasks.every((t) => t.state === 'done'), 10000, 'done'); ok('a task marked as done from the phone'); await tap('Close');
    await h.call('send', lead.key, '[TWO] go', []); await see('Helpers in this chat'); await see('sleeper'); shot('p4-helpers'); ok('the helper agents of the lead chat, in its tasks');
    down(); await see('Add a rule'); shot('p5-settings'); ok('the settings of the project'); await tap('Back');
    await tap(/^Who answers/); for (let i = 0; i < 6 && !/Bypass: do everything/.test(screen()); i++) down(); await tap(/^Edit files, ask/); await tap(/^Bypass: do everything/); await see('Let it do everything?'); shot('p6-bypass'); await tap('Switch on'); await until(async () => /"mode":"full"/.test(JSON.stringify(JSON.parse(fs.readFileSync(path.join(pc.data, 'prefs.json'), 'utf8')).chat || {})), 10000, 'the mode'); ok('Bypass, after a question'); await tap('Close'); await tap('Back');
    await see('sleeper'); shot('p6-list-helpers'); ok('and under the chat in the list'); await tap('Projects'); await see('Shop'); shot('p7-projects'); await tap('Back');
    await tap('Settings'); await see('Settings of your PC'); await tap('Near a limit'); await see('Move a chat to another account'); shot('p8-pc'); await tap('Move a chat to another account'); await until(async () => (await h.events('org', 0)).pop()?.autoSwitch.on === false, 10000, 'the switch'); ok('a setting of the PC');
  } catch (e) { shot('p-failed'); console.log('FAILED ' + e.message); process.exitCode = 1; } finally { await pc.stop(); }
})();
