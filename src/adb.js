// The phone app over a USB cable (Dec 28, 2026), with Google's adb: which phones are plugged in, what they run, install.
// `run(args)` runs adb and gives its output; it is passed in so the tests need no adb.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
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

// versionName of an .apk file: the binary AndroidManifest.xml out of the zip; '' when it cannot be read.
// Read here because a PC with only platform-tools has no aapt (Dec 28, 2026).
function apkVersion(file) { try { return versionIn(entry(file, 'AndroidManifest.xml')); } catch { return ''; } } // not an apk
// one file out of the zip; null when it is not in it
function entry(file, name) {
  const z = fs.readFileSync(file);
  let e = z.lastIndexOf('PK\x05\x06'); let p = z.readUInt32LE(e + 16);
  for (let n = z.readUInt16LE(e + 10); n > 0; n--, p += 46 + z.readUInt16LE(p + 28) + z.readUInt16LE(p + 30) + z.readUInt16LE(p + 32)) {
    if (z.toString('utf8', p + 46, p + 46 + z.readUInt16LE(p + 28)) !== name) continue;
    const l = z.readUInt32LE(p + 42); const from = l + 30 + z.readUInt16LE(l + 26) + z.readUInt16LE(l + 28);
    const raw = z.subarray(from, from + z.readUInt32LE(p + 20));
    return z.readUInt16LE(p + 10) ? zlib.inflateRawSync(raw) : raw;
  }
  return null;
}
function versionIn(x) {
  let text = () => '';
  for (let p = x.readUInt16LE(2); p < x.length; p += x.readUInt32LE(p + 4) || x.length) {
    const type = x.readUInt16LE(p);
    if (type === 1) { // the string pool
      const utf8 = x.readUInt32LE(p + 16) & 0x100; const base = p + x.readUInt32LE(p + 20); const head = x.readUInt16LE(p + 2);
      text = (i) => {
        let o = base + x.readUInt32LE(p + head + 4 * i);
        if (!utf8) return x.toString('utf16le', o + 2, o + 2 + 2 * x.readUInt16LE(o));
        o += x[o] & 0x80 ? 2 : 1; const len = x[o] & 0x80 ? ((x[o] & 0x7f) << 8) | x[o + 1] : x[o]; o += x[o] & 0x80 ? 2 : 1;
        return x.toString('utf8', o, o + len);
      };
    } else if (type === 0x102 && text(x.readUInt32LE(p + 20)) === 'manifest') {
      for (let i = 0, a = p + 16 + x.readUInt16LE(p + 24); i < x.readUInt16LE(p + 28); i++, a += x.readUInt16LE(p + 26)) {
        if (text(x.readUInt32LE(a + 4)) === 'versionName') return text(x.readUInt32LE(a + 16));
      }
    }
  }
  return '';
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

module.exports = { find, runner, parseDevices, list, install, apkVersion, entry, PACKAGE };
