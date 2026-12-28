// Pairing and proof for the mobile gateway (Dec 26, 2026): it is on the internet, so what a stranger does from one address
// must not lock the paired phone out at another; and devices.json has two writers now (the app and server/mobile-cli.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { createAuth } = require('../server/auth.js');

const CN = 'phone-nonce-0123456789';
function setup() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-mauth-')); const clock = { t: Date.UTC(2026, 11, 26, 10) };
  return { dataDir, clock, auth: createAuth({ dataDir, now: () => clock.t }) };
}
const sign = (key, nonce, id) => crypto.createHmac('sha256', Buffer.from(key, 'base64url')).update('tm-auth-1\n' + nonce + '\n' + id).digest('base64url');
const proof = (auth, d, addr, key = d.key) => { const n = auth.challenge(); return auth.check(d.deviceId, n, sign(key, n, d.deviceId), addr); };

test('five wrong codes from one address lock that address only', () => {
  const { auth, clock } = setup(); const { code } = auth.newPairing();
  for (let i = 0; i < 5; i += 1) assert.equal(auth.pair('AAAA-AAAA', 'x', CN, '203.0.113.7').error, 'wrong');
  assert.equal(auth.pair(code, 'x', CN, '203.0.113.7').error, 'locked');
  assert.ok(auth.pair(code, 'phone', CN, '198.51.100.4').deviceId, 'another address still pairs');
  clock.t += 15 * 60e3 + 1;
  assert.equal(auth.pair('AAAA-AAAA', 'x', CN, '203.0.113.7').error, 'wrong', 'the lock ends');
});

test('twenty failed proofs shut one address out, not the paired phone elsewhere', () => {
  const { auth, clock } = setup(); const d = auth.pair(auth.newPairing().code, 'phone');
  for (let i = 0; i < 20; i += 1) assert.equal(proof(auth, d, '203.0.113.7', 'A'.repeat(43)), 'bad');
  assert.equal(proof(auth, d, '203.0.113.7'), 'locked');
  assert.equal(proof(auth, d, '198.51.100.4'), 'ok');
  clock.t += 60e3 + 1; assert.equal(proof(auth, d, '203.0.113.7'), 'ok');
});

test('one IPv6 network (/64) counts as one address, and an IPv4 one written as IPv6 is itself', () => {
  const { auth } = setup(); auth.newPairing();
  for (let i = 1; i <= 5; i += 1) auth.pair('AAAA-AAAA', 'x', CN, `2001:db8:1:2::${i}`);
  assert.equal(auth.pair('AAAA-AAAA', 'x', CN, '2001:db8:1:2:ffff::9').error, 'locked');
  assert.equal(auth.pair('AAAA-AAAA', 'x', CN, '2001:db8:1:3::1').error, 'wrong');
  for (let i = 0; i < 5; i += 1) auth.pair('AAAA-AAAA', 'x', CN, '::ffff:203.0.113.9');
  assert.equal(auth.pair('AAAA-AAAA', 'x', CN, '203.0.113.9').error, 'locked');
  assert.equal(auth.pair('AAAA-AAAA', 'x', CN, '::ffff:203.0.113.10').error, 'wrong');
});

test('a device file that cannot be read for a moment is not an empty one: nobody is unpaired and nothing is wiped', () => {
  const { auth, dataDir } = setup(); const d = auth.pair(auth.newPairing().code, 'phone');
  const real = fs.readFileSync; let fail = 3;
  fs.readFileSync = (f, ...a) => { if (String(f).endsWith('devices.json') && fail > 0) { fail -= 1; throw Object.assign(new Error('busy'), { code: 'EBUSY' }); } return real(f, ...a); };
  try { assert.equal(auth.has(d.deviceId), true); fail = 1e9; assert.equal(auth.has(d.deviceId), true, 'as last read'); assert.throws(() => auth.touch(d.deviceId), /busy|read/i); } finally { fs.readFileSync = real; }
  assert.equal(JSON.parse(real(path.join(dataDir, 'devices.json'), 'utf8')).length, 1);
});

test('a device removed by another process while this one notes it was used stays removed', async () => {
  const { dataDir } = setup(); const auth = createAuth({ dataDir }); const keep = auth.pair(auth.newPairing().code, 'keep');
  const gone = []; for (let i = 0; i < 12; i += 1) gone.push(auth.pair(auth.newPairing().code, 'd' + i).deviceId);
  const script = `const a = require(${JSON.stringify(path.join(__dirname, '..', 'server', 'auth.js'))}).createAuth({ dataDir: ${JSON.stringify(dataDir)} }); for (const id of ${JSON.stringify(gone)}) { a.remove(id); }`;
  const child = spawn(process.execPath, ['-e', script], { windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'] });
  let over = false; const ended = new Promise((r) => child.on('close', (code) => { over = true; r(code); }));
  while (!over) { for (let i = 0; i < 20; i += 1) auth.touch(keep.deviceId); await new Promise((r) => setImmediate(r)); }
  assert.equal(await ended, 0);
  assert.deepEqual(auth.devices().map((d) => d.name), ['keep']);
});

test('a phone\'s name cannot move the cursor of the terminal that shows its digits', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-name-')); const a = createAuth({ dataDir: dir }); a.pair(a.newPairing().code, 'Nice\u001b[1A\u0007\u202e phone', 'x'.repeat(22));
  const { name } = a.pending()[0]; fs.rmSync(dir, { recursive: true, force: true }); assert.ok(!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e]/.test(name), JSON.stringify(name)); assert.match(name, /^Nice.*phone$/);
});
