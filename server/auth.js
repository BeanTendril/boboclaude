// Pairing and device keys (Dec 3, 2026).
// - Pairing: the server's own terminal makes a one-time code (`tasmeer-multi-server pair`): 8 letters and digits
//   that cannot be confused (no 0/O, 1/I/L), valid 10 minutes, kept only as a hash. The device sends it once over
//   HTTPS and gets an id and a 32-byte key, which it keeps.
// - Each connection: the server sends a fresh challenge (32 random bytes, valid 30 s, usable once) and the device
//   answers HMAC-SHA256(key, "tm-auth-1\n" + nonce + "\n" + deviceId). The key itself never travels again.
// - Limits: 5 wrong codes in 15 minutes lock pairing for 15 minutes; 20 failed proofs in 15 minutes shut every
//   proof for 60 s.
// - Pairing check (Dec 18, 2026, from Happy): a phone that sends a random value of its own with the code is not trusted yet.
//   The server adds its own random value; both sides derive the same 6 digits from the two values. The phone shows them,
//   the server's terminal shows them, and the phone is trusted only after the person confirms on the server that they match
//   (`tasmeer-multi-server pair` asks; `devices confirm <id>` does it later). Unconfirmed in 5 minutes: gone.
// - Files in dataDir, readable by the owner only (0600): pairing.json { codeHash, expires } and devices.json
//   [{ id, name, key, pairedAt, lastSeen }]. devices.json is read again on every proof, so a device removed by
//   `tasmeer-multi-server devices remove` is refused at once.
// - Dec 26, 2026, for the mobile gateway (server/mobile/), which is reachable from the internet: pair() and check() take the
//   caller's address and count per address, so a stranger cannot lock the paired phone out. Without one, everybody shares one
//   count, as before (server/main.js). Two processes change devices.json now (the app and server/mobile-cli.js): each change holds a lock file.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_MS = 10 * 60e3;
const NONCE_MS = 30e3;
const WINDOW_MS = 15 * 60e3;
const PAIR_TRIES = 5; const PAIR_LOCK_MS = 15 * 60e3;
const PROOF_TRIES = 20; const PROOF_LOCK_MS = 60e3;
const PENDING_MS = 5 * 60e3; const PENDING_MAX = 3;
const CN_RE = /^[A-Za-z0-9_-]{16,64}$/;

// the 6 digits both sides show: from the phone's value and the server's value, nothing else
function checkCode(cn, sn) {
  const h = crypto.createHash('sha256').update('tm-pair-check-1\n' + cn + '\n' + sn).digest();
  const n = String(h.readUInt32BE(0) % 1000000).padStart(6, '0');
  return n.slice(0, 3) + ' ' + n.slice(3);
}

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const tidy = (code) => String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function writePrivate(file, data) { // whole file at once, owner-only
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  try { fs.chmodSync(tmp, 0o600); } catch { /* Windows */ }
  for (let i = 0; ; i += 1) { try { fs.renameSync(tmp, file); return; } catch (e) { if (i >= 20 || !/^(EPERM|EACCES|EBUSY)$/.test(e.code)) throw e; pause(10); } } // Windows: another process is reading it right now
}
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// Only a missing file means "nothing there". On Windows a file another process is just replacing cannot be read for a moment, and
// taking that for an empty list would unpair every phone (Dec 26, 2026): tried again, then thrown.
function readJson(file, fallback) {
  for (let i = 0; ; i += 1) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; if (e instanceof SyntaxError) return fallback; if (i >= 5) throw e; pause(10); }
  }
}
// who counts as one address: an IPv4 one as it is (also written as ::ffff:1.2.3.4), an IPv6 one by its network (/64: one line has that many)
function addrKey(a) {
  a = String(a || '').trim().toLowerCase(); const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(a); if (v4) return v4[1]; if (!a.includes(':')) return a;
  const [head, tail] = a.split('%')[0].split('::'); const h = head ? head.split(':') : []; const t = tail ? tail.split(':') : [];
  const all = tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t]; return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

function createAuth({ dataDir, now = Date.now }) {
  fs.mkdirSync(dataDir, { recursive: true });
  const pairingFile = path.join(dataDir, 'pairing.json');
  const devicesFile = path.join(dataDir, 'devices.json');
  const nonces = new Map(); // nonce -> expiry
  const counts = new Map(); // address -> { pairFails, pairLockedUntil, proofFails, proofShutUntil, at }
  function countOf(from) {
    const k = addrKey(from); const c = counts.get(k) || { pairFails: [], pairLockedUntil: 0, proofFails: [], proofShutUntil: 0 };
    counts.delete(k); counts.set(k, c); while (counts.size > 10000) counts.delete(counts.keys().next().value); return c; // the longest unseen goes first
  }
  const removedFns = [];
  const lock = devicesFile + '.lock';
  const live = (d) => (Array.isArray(d) ? d.filter((x) => !(x.pending && x.pendingUntil < now())) : []); // an unconfirmed phone past its 5 minutes is gone
  let lastRead = null;
  const devicesNow = () => { try { lastRead = readJson(devicesFile, []); } catch (e) { if (!lastRead) throw e; } return live(lastRead); };
  // One change of the list, alone: change(list) returns the new list, or null for no change.
  function changeDevices(change) {
    fs.mkdirSync(dataDir, { recursive: true });
    for (let i = 0; ; i += 1) {
      try { fs.closeSync(fs.openSync(lock, 'wx')); break; } catch (e) {
        if (i >= 300 || !/^(EEXIST|EPERM|EACCES|EBUSY)$/.test(e.code)) throw e;
        try { if (Date.now() - fs.statSync(lock).mtimeMs > 10e3) fs.unlinkSync(lock); } catch { /* released meanwhile */ } // left by a process that was ended
        pause(10);
      }
    }
    try { const next = change(live(readJson(devicesFile, []))); if (next) { writePrivate(devicesFile, next); lastRead = next; } return !!next; }
    finally { for (let i = 0; i < 20; i += 1) { try { fs.unlinkSync(lock); break; } catch (e) { if (e.code === 'ENOENT') break; pause(5); } } }
  }
  const recent = (list) => list.filter((t) => now() - t < WINDOW_MS);

  function newPairing() {
    let raw = '';
    for (const b of crypto.randomBytes(8)) raw += ALPHABET[b % ALPHABET.length];
    writePrivate(pairingFile, { codeHash: sha(raw), expires: now() + CODE_MS });
    return { code: raw.slice(0, 4) + '-' + raw.slice(4) };
  }

  function pair(code, name, cn, from = '') {
    const c = countOf(from);
    if (now() < c.pairLockedUntil) return { error: 'locked' };
    const p = readJson(pairingFile, null);
    const given = tidy(code);
    const right = p && p.codeHash && given.length === 8 && crypto.timingSafeEqual(Buffer.from(sha(given)), Buffer.from(String(p.codeHash)));
    if (!right) {
      c.pairFails = recent([...c.pairFails, now()]);
      if (c.pairFails.length >= PAIR_TRIES) { c.pairLockedUntil = now() + PAIR_LOCK_MS; c.pairFails = []; }
      return { error: 'wrong' };
    }
    if (cn !== undefined && cn !== null && !(typeof cn === 'string' && CN_RE.test(cn))) return { error: 'bad' }; // a value that is not one: no pairing, the code stays valid
    const checked = typeof cn === 'string'; // a phone that sends its own value gets the check
    if (checked && devicesNow().filter((d) => d.pending).length >= PENDING_MAX) return { error: 'busy' }; // the code stays valid
    try { fs.unlinkSync(pairingFile); } catch { /* gone already */ } // a code works once
    if (now() > p.expires) return { error: 'expired' };
    const device = {
      id: crypto.randomBytes(6).toString('hex'),
      name: clean(name) || 'Device',
      key: crypto.randomBytes(32).toString('base64url'),
      pairedAt: now(), lastSeen: now(),
    };
    if (checked) Object.assign(device, { pending: true, pendingUntil: now() + PENDING_MS, cn, sn: crypto.randomBytes(16).toString('base64url') });
    changeDevices((list) => [...list, device]);
    return checked ? { deviceId: device.id, key: device.key, pending: true, sn: device.sn } : { deviceId: device.id, key: device.key };
  }

  function challenge() {
    for (const [n, exp] of nonces) if (exp < now()) nonces.delete(n);
    const nonce = crypto.randomBytes(32).toString('base64url');
    nonces.set(nonce, now() + NONCE_MS);
    return nonce;
  }

  // 'ok', or why not: 'locked' (too many failed proofs: try later), 'stale' (the challenge expired or was never
  // given: try again), 'unknown' (no such device: removed or never paired), 'bad' (the key does not match).
  // Only 'unknown' and 'bad' mean the device's key is no good; the others must never unpair a device.
  function check(deviceId, nonce, sig, from = '') {
    const c = countOf(from);
    const exp = nonces.get(String(nonce));
    nonces.delete(String(nonce)); // usable once, whatever the answer
    if (now() < c.proofShutUntil) return 'locked';
    const dev = devicesNow().find((d) => d.id === deviceId);
    let why = 'ok';
    if (!exp || exp < now()) why = 'stale';
    else if (!dev) why = 'unknown';
    else {
      const want = crypto.createHmac('sha256', Buffer.from(dev.key, 'base64url')).update('tm-auth-1\n' + nonce + '\n' + deviceId).digest();
      let got = null; try { got = typeof sig === 'string' ? Buffer.from(sig, 'base64url') : null; } catch { got = null; }
      if (!got || got.length !== want.length || !crypto.timingSafeEqual(got, want)) why = 'bad';
      else if (dev.pending) return 'pending'; // the right key, but the person has not confirmed the check code yet: not a failure
    }
    if (why !== 'ok') {
      c.proofFails = recent([...c.proofFails, now()]);
      if (c.proofFails.length >= PROOF_TRIES) { c.proofShutUntil = now() + PROOF_LOCK_MS; c.proofFails = []; }
    }
    return why;
  }
  const verify = (deviceId, nonce, sig) => check(deviceId, nonce, sig) === 'ok';

  function touch(deviceId) {
    changeDevices((list) => { const d = list.find((x) => x.id === deviceId); if (!d) return null; d.lastSeen = now(); return list; });
  }
  const devices = () => devicesNow().filter((d) => !d.pending).map(({ id, name, pairedAt, lastSeen }) => ({ id, name, pairedAt, lastSeen }));
  const clean = (name) => String(name || '').replace(/[\s\p{Cc}\p{Bidi_Control}]+/gu, ' ').trim().slice(0, 40);
  function rename(deviceId, name) { // the person's own name for a phone, on the PC (Dec 28, 2026)
    return !!clean(name) && !!changeDevices((list) => { const d = list.find((x) => x.id === deviceId); if (!d) return null; d.name = clean(name); return list; });
  }
  function remove(deviceId) {
    if (!changeDevices((list) => (list.some((d) => d.id === deviceId) ? list.filter((d) => d.id !== deviceId) : null))) return false;
    for (const fn of removedFns) { try { fn(deviceId); } catch { /* a listener's own problem */ } }
    return true;
  }
  // phones waiting for the person's yes, with the digits to compare
  const pending = () => devicesNow().filter((d) => d.pending).map((d) => ({ id: d.id, name: d.name, check: checkCode(d.cn, d.sn), until: d.pendingUntil }));
  function confirm(deviceId) {
    return changeDevices((list) => { const d = list.find((x) => x.id === deviceId && x.pending); if (!d) return null; delete d.pending; delete d.pendingUntil; delete d.cn; delete d.sn; d.pairedAt = now(); return list; });
  }
  const has = (deviceId) => devicesNow().some((d) => d.id === deviceId);
  const onRemoved = (fn) => { removedFns.push(fn); };

  return { newPairing, pair, challenge, check, verify, touch, devices, pending, confirm, rename, remove, has, onRemoved };
}

module.exports = { createAuth, ALPHABET, checkCode, addrKey, writePrivate, readJson };
