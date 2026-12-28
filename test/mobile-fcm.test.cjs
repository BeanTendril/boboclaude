// Phone notifications through Firebase (Dec 27, 2026; server/mobile/fcm.js), with a key made here and a stand-in for Google.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createFcm } = require('../server/mobile/fcm');

test('a notification is signed in and sent; a dead or unpaired phone gets none; no key, nothing', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fcm-'));
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const asked = []; const paired = new Set(['a', 'b']);
  const fetch = async (url, o) => {
    asked.push({ url, o });
    if (url.includes('oauth2')) return { ok: true, status: 200, json: async () => ({ access_token: 'at', expires_in: 3600 }) };
    const to = JSON.parse(o.body).message.token;
    if (to === 'cut') throw new Error('the line broke');
    if (to === 'dead') return { ok: false, status: 404, text: async () => '{"error":{"details":[{"errorCode":"UNREGISTERED"}]}}' };
    return to === 'lost' ? { ok: false, status: 404, text: async () => 'no such project' } : { ok: true, status: 200 };
  };
  const fcm = createFcm({ dataDir: dir, has: (d) => paired.has(d), fetch });
  assert.equal(fcm.register('a', 'tok-a'), true); fcm.register('b', 'dead'); fcm.register('gone', 'tok-g');
  for (const bad of ['', 5, 'x'.repeat(5000)]) assert.equal(fcm.register('a', bad), false);
  assert.equal(await fcm.send({ title: 'T', body: 'B', key: 'k' }), 0); assert.equal(asked.length, 0, 'no key: nobody is called');

  fs.writeFileSync(path.join(dir, 'fcm-key.json'), JSON.stringify({ project_id: 'p', private_key_id: '1', client_email: 'x@p', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }));
  assert.equal(await fcm.send({ title: 'T', body: 'B', key: 'k' }), 1);
  const jwt = asked[0].o.body.get('assertion').split('.');
  assert.ok(crypto.verify('RSA-SHA256', Buffer.from(jwt[0] + '.' + jwt[1]), publicKey, Buffer.from(jwt[2], 'base64url')));
  const to = asked.slice(1).map((x) => JSON.parse(x.o.body).message);
  assert.deepEqual(to.map((m) => m.token), ['tok-a', 'dead']); assert.deepEqual(to[0].data, { chat: 'k' }); assert.equal(asked[1].url, 'https://fcm.googleapis.com/v1/projects/p/messages:send');
  asked.length = 0; assert.equal(await fcm.send({ title: 'T', body: 'B', key: null }), 1);
  assert.equal(asked.length, 1, 'signed in already, and the dead token is gone'); assert.ok(!('data' in JSON.parse(asked[0].o.body).message));
  paired.add('c').add('d'); fs.rmSync(path.join(dir, 'fcm-tokens.json')); fcm.register('c', 'cut'); fcm.register('d', 'lost'); fcm.register('a', 'tok-a');
  assert.equal(await fcm.send({ title: 'T', body: 'B' }), 1, 'the broken send did not stop the rest');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'fcm-tokens.json'))).d, 'lost', 'a 404 that is not UNREGISTERED keeps the token');
  fs.rmSync(dir, { recursive: true, force: true });
});
