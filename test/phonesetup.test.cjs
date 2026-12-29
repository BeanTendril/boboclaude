// Settings > Connect phone (Dec 28, 2026): node --test test/phonesetup.test.cjs
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { create, cleanHost, mark, ownApk } = require('../src/phonesetup');
const { apkVersion } = require('../src/adb');
const { createAuth } = require('../server/auth');

test('an address is a bare host name', () => {
  assert.equal(cleanHost(' https://My-PC.tail12.ts.net/ '), 'my-pc.tail12.ts.net');
  for (const bad of ['', 'localhost', 'a b.com', 'x.com/path', '192.168.1.5', 'http://x.com', 'x.com:7879']) assert.equal(cleanHost(bad), '', bad);
});

test('switch on, pair, confirm by the six digits, remove', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-phone-'));
  try {
    fs.writeFileSync(path.join(dir, 'mobile-host.json'), '{"port":7999}');
    const p = create(() => dir, () => false);
    assert.equal(p.save({ enabled: true, address: 'nonsense' }).error.length > 0, true);
    assert.equal(p.status().enabled, false);
    const s = p.save({ enabled: true, address: 'pc.example.com' });
    assert.deepEqual([s.enabled, s.address, s.port, s.running], [true, 'pc.example.com', 7999, false]);

    assert.match(p.prompt(), /tailscale serve/);
    const { code } = p.code();
    assert.match(code, /^.{4}-.{4}$/);
    createAuth({ dataDir: dir }).pair(code, 'Test phone', 'c'.repeat(24)); // the phone's side
    const [w] = p.status().pending;
    assert.equal(w.name, 'Test phone');
    assert.match(w.check, /^\d{3} \d{3}$/);
    assert.equal(p.confirm(w.id).devices.length, 1);
    assert.equal(p.status().devices[0].key, undefined, 'a key never reaches the window');
    assert.equal(p.rename({ id: w.id, name: '  Kitchen\n phone ' }).devices[0].name, 'Kitchen phone');
    assert.equal(p.rename({ id: w.id, name: '  ' }).devices[0].name, 'Kitchen phone', 'never an empty name');
    assert.equal(p.remove(w.id).devices.length, 0);

    assert.equal(p.save({ enabled: false, address: '' }).enabled, false);
    assert.equal(p.status().address, 'pc.example.com', 'switching off keeps the address');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// an .apk as small as it gets: a zip holding only a binary AndroidManifest.xml that says versionName
function fakeApk(version) {
  const u32 = (...n) => { const b = Buffer.alloc(4 * n.length); n.forEach((v, i) => b.writeUInt32LE(v >>> 0, 4 * i)); return b; };
  const strings = ['versionName', 'manifest', version].map((s) => Buffer.concat([Buffer.from([s.length, s.length]), Buffer.from(s + '\0')]));
  let at = 0; const offsets = strings.map((s) => { const o = at; at += s.length; return o; });
  const data = Buffer.concat(strings); const pool = Buffer.concat([u32(0x001c0001, 28 + 12 + data.length, 3, 0, 0x100, 40, 0), u32(...offsets), data]);
  const el = Buffer.concat([u32(0x00100102, 56, 1, -1, -1, 1, 0x00140014, 1, 0), u32(-1, 0, 2, 0x03000008, 2)]);
  const xml = Buffer.concat([u32(0x00080003, 8 + pool.length + el.length), pool, el]);
  const packed = zlib.deflateRawSync(xml); const name = Buffer.from('AndroidManifest.xml');
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt16LE(name.length, 26);
  const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(8, 10); cd.writeUInt32LE(packed.length, 20); cd.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 10); end.writeUInt32LE(30 + name.length + packed.length, 16);
  return Buffer.concat([local, name, packed, cd, name, end]);
}

test('the version of an .apk on disk, and which phones are behind it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-apk-'));
  try {
    const apk = path.join(dir, 'phone-app.apk');
    fs.writeFileSync(apk, fakeApk('1.4.0'));
    assert.equal(apkVersion(apk), '1.4.0');
    assert.equal(ownApk(dir, { version: '1.4.0' }), apk); assert.equal(ownApk(dir, null), apk, 'GitHub cannot be reached'); assert.equal(ownApk(dir, { version: '1.5.0' }), '', 'an old one of your own does not stand in the way of a newer release');
    fs.writeFileSync(apk, 'not an apk');
    assert.equal(apkVersion(apk), '');
    assert.deepEqual(mark([{ version: '1.3.0' }, { version: '1.4.0' }, { version: '1.5.0' }, { version: '' }], '1.4.0').map((d) => d.old), [true, false, false, false]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
