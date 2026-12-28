// Settings > Connect phone (Dec 28, 2026): node --test test/phonesetup.test.cjs
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { create, cleanHost } = require('../src/phonesetup');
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
