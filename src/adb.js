// The phone app over a USB cable (Dec 28, 2026), with Google's adb: which phones are plugged in, what they run, install.
// `run(args)` runs adb and gives its output; it is passed in so the tests need no adb.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const PACKAGE = 'app.tasmeer.multi';

function find() {
  const exe = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const dirs = [process.env.ANDROID_HOME, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk')].filter(Boolean).map((d) => path.join(d, 'platform-tools'));
  return [...dirs, ...String(process.env.PATH || '').split(path.delimiter)].map((d) => path.join(d, exe)).find((p) => fs.existsSync(p)) || '';
}
const runner = (adb) => (args) => new Promise((ok, no) => execFile(adb, args, { windowsHide: true, timeout: 180000 }, (e, out, err) => (e ? no(new Error(`${out}\n${err}`.trim() || e.message)) : ok(out))));

const parseDevices = (out) => String(out).split('\n').map((l) => /^(\S+)\s+(device|unauthorized|offline)\b(.*)$/.exec(l.trim())).filter(Boolean)
  .map(([, serial, state, rest]) => ({ serial, state, model: (/model:(\S+)/.exec(rest)?.[1] || '').replace(/_/g, ' ') }));

async function list(run) {
  const found = parseDevices(await run(['devices', '-l']));
  return Promise.all(found.map(async (d) => ({ ...d, version: d.state === 'device' ? /versionName=(\S+)/.exec(await run(['-s', d.serial, 'shell', 'dumpsys', 'package', PACKAGE]))?.[1] || '' : '' })));
}

const WHY = [
  [/INSTALL_FAILED_UPDATE_INCOMPATIBLE/, 'The phone has this app signed with another key (one you built yourself). Remove it on the phone first; then pair again.'],
  [/INSTALL_FAILED_VERSION_DOWNGRADE/, 'The phone already has a newer version.'],
  [/INSTALL_FAILED_USER_RESTRICTED/, 'The phone refused. Allow installing over USB in its developer options.'],
];
async function install(run, serial, apk) {
  if (!parseDevices(await run(['devices', '-l'])).some((d) => d.serial === serial && d.state === 'device')) return { error: 'That phone is not connected, or has not allowed this PC.' };
  try { await run(['-s', serial, 'install', '-r', apk]); return { ok: true }; } catch (e) {
    return { error: (WHY.find(([re]) => re.test(e.message)) || [])[1] || 'It could not be installed: ' + e.message.split('\n').filter(Boolean).pop().slice(0, 200) };
  }
}

module.exports = { find, runner, parseDevices, list, install };
