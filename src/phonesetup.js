// Settings > Connect phone (Dec 28, 2026): what the window may do about the phone, so nobody has to type commands.
// Only the desktop's main process serves these (src/main.js): a phone or a web page must never be able to pair a phone.
const fs = require('fs');
const path = require('path');
const { createAuth } = require('../server/auth');
const adb = require('./adb'); const { appOf } = require('../server/mobile/fcm');
const releases = require('./selfupdate');

// a bare host name, as typed or pasted with https:// and a slash; '' when it is not one
function cleanHost(s) {
  const h = String(s || '').trim().toLowerCase().replace(/^https:\/\//, '').replace(/\/+$/, '');
  return h.length <= 253 && /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(h) ? h : '';
}

// which phones run an older app than the one that would be installed
const mark = (devices, latest) => devices.map((d) => ({ ...d, old: !!d.version && releases.newer(latest, d.version) }));

// the person's own phone-app.apk, unless the released one is newer (Dec 29, 2026: the Update button left an old own one in the way); '' for the released one
function ownApk(dir, latest) { const apk = path.join(dir, 'phone-app.apk'); return fs.existsSync(apk) && !(latest && releases.newer(latest.version, adb.apkVersion(apk) || '0.0.0')) ? apk : ''; }

// dataDir() is asked late, as the app sets its data folder first; running() says whether this process serves the phone now
function create(dataDir, running) {
  const file = () => path.join(dataDir(), 'mobile-host.json');
  const settings = () => { try { const s = JSON.parse(fs.readFileSync(file(), 'utf8')); return s && typeof s === 'object' && !Array.isArray(s) ? s : {}; } catch { return {}; } };
  const auth = () => createAuth({ dataDir: dataDir() });
  const status = () => {
    const s = settings(); const a = auth();
    return { enabled: s.enabled === true, running: !!running(), address: String(s.publicHost || ''), port: Number.isInteger(s.port) ? s.port : 7879,
      devices: a.devices().map(({ id, name, lastSeen }) => ({ id, name, lastSeen })), pending: a.pending().map(({ id, name, check }) => ({ id, name, check })) };
  };
  return {
    status,
    save({ enabled, address } = {}) {
      const host = cleanHost(address);
      if (enabled && !host) return { error: 'Type the address only, such as my-pc.tail1234.ts.net' };
      fs.mkdirSync(dataDir(), { recursive: true });
      fs.writeFileSync(file(), JSON.stringify({ ...settings(), enabled: !!enabled, ...(host ? { publicHost: host } : {}) }, null, 2) + '\n');
      return status();
    },
    code: () => auth().newPairing(),
    prompt: () => fs.readFileSync(path.join(__dirname, 'setup-prompt.md'), 'utf8'), // for the person's own AI
    // phones on a USB cable. An .apk the person built themselves (phone-app.apk, say with notifications) goes before the release's, unless that is newer.
    async usb() {
      const exe = adb.find(); if (!exe) return { adb: false, devices: [] };
      try {
        const out = await releases.phoneApp().catch(() => null); const own = ownApk(dataDir(), out);
        const latest = own ? adb.apkVersion(own) : out?.version || '';
        return { adb: true, own: !!own, push: !!appOf(dataDir()), latest, devices: mark(await adb.list(adb.runner(exe)), latest) };
      } catch (e) { return { adb: true, devices: [], error: String(e.message).slice(0, 200) }; }
    },
    async install(serial) {
      const exe = adb.find(); if (!exe) return { error: 'adb is not on this PC.' };
      try {
        const latest = await releases.phoneApp().catch(() => null); let apk = ownApk(dataDir(), latest);
        if (!apk) {
          if (!latest) return { error: 'The newest release has no phone app, or GitHub cannot be reached.' };
          apk = await releases.download(latest.asset, path.join(dataDir(), 'phone-download.apk'));
        }
        return await adb.install(adb.runner(exe), String(serial), apk);
      } catch (e) { return { error: String(e.message).slice(0, 200) }; }
    },
    rename({ id, name } = {}) { auth().rename(String(id), String(name)); return status(); },
    confirm(id) { auth().confirm(String(id)); return status(); },
    remove(id) { auth().remove(String(id)); return status(); },
  };
}

module.exports = { create, cleanHost, mark, ownApk };
