// Settings > Connect phone (Dec 28, 2026): what the window may do about the phone, so nobody has to type commands.
// Only the desktop's main process serves these (src/main.js): a phone or a web page must never be able to pair a phone.
const fs = require('fs');
const path = require('path');
const { createAuth } = require('../server/auth');

// a bare host name, as typed or pasted with https:// and a slash; '' when it is not one
function cleanHost(s) {
  const h = String(s || '').trim().toLowerCase().replace(/^https:\/\//, '').replace(/\/+$/, '');
  return h.length <= 253 && /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(h) ? h : '';
}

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
    confirm(id) { auth().confirm(String(id)); return status(); },
    remove(id) { auth().remove(String(id)); return status(); },
  };
}

module.exports = { create, cleanHost };
