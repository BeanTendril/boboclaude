// The Caddyfile next door in a real Caddy (Dec 27, 2026), in front of a stand-in for the app. By hand, on Windows:
//   $env:CADDY = 'C:\somewhere\caddy.exe'; node --test deploy/windows/test/proxy.test.cjs
// Only on 127.0.0.1 and high ports, with Caddy's own certificate, which is NOT put among the trusted ones: no firewall question, nothing stays behind.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const tls = require('node:tls');
const { spawn, execFileSync } = require('node:child_process');

const NAME = 'tasmeer.example.com'; const TICKET = 'SECRETSECRETSECRETSECRETSECRETSECRETSECRETS';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

// The shipped file with only the places and the certificate changed. A line that is not there any more fails here, not silently.
function forTest(text, { dir, port, app }) {
  const swap = (from, to) => { assert.ok(text.includes(from), `the Caddyfile has no "${from}"`); text = text.replaceAll(from, to); };
  swap('\tadmin off', `\tadmin off\n\tskip_install_trust\n\tdefault_bind 127.0.0.1`);
  swap('C:/ProgramData/Caddy', dir.replace(/\\/g, '/'));
  swap(`${NAME} {`, `${NAME}:${port} {`); swap('\n:443 {', `\n:${port} {`);
  swap('issuer acme {\n\t\t\tdisable_http_challenge\n\t\t}', 'issuer internal');
  swap('127.0.0.1:7879', `127.0.0.1:${app}`);
  return text;
}

function standIn() { // says what reached it
  const seen = []; const socks = new Set();
  const srv = http.createServer((q, s) => { let n = 0; q.on('data', (d) => { n += d.length; }); q.on('end', () => { seen.push(q.url); s.end(JSON.stringify({ url: q.url, host: q.headers.host, xff: q.headers['x-forwarded-for'], bytes: n })); }); q.on('error', () => {}); });
  srv.on('upgrade', (q, sock) => {
    sock.on('error', () => {}); const accept = crypto.createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    let f = Buffer.alloc(0); // one message of 126 to 65535 bytes: its length stands in two bytes, then the mask
    sock.on('data', (d) => { f = Buffer.concat([f, d]); const len = f.length < 8 ? Infinity : f.readUInt16BE(2); if (f.length < 8 + len) return; const words = String(Buffer.from(f.subarray(8, 8 + len).map((b, i) => b ^ f[4 + (i % 4)]))); const out = Buffer.from(JSON.stringify({ got: words.length, end: words.slice(-5), xff: q.headers['x-forwarded-for'] })); sock.write(Buffer.concat([Buffer.from([0x81, out.length]), out])); });
  });
  srv.on('connection', (s) => { socks.add(s); s.on('close', () => socks.delete(s)); });
  const stop = () => new Promise((r) => { srv.close(r); socks.forEach((s) => s.destroy()); }); // an upgraded socket is not among the server's own connections
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ seen, stop, port: srv.address().port })));
}

test('the Caddyfile in a real Caddy', { skip: !process.env.CADDY && 'set CADDY to the path of a caddy.exe', timeout: 30000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-proxy-')); const app = await standIn(); const port = await freePort(); const file = path.join(dir, 'Caddyfile'); let out = '';
  fs.writeFileSync(file, forTest(fs.readFileSync(path.join(__dirname, '..', 'Caddyfile'), 'utf8').replace(/\r\n/g, '\n'), { dir, port, app: app.port }));
  const env = { ...process.env, APPDATA: dir, LOCALAPPDATA: dir, XDG_DATA_HOME: dir, XDG_CONFIG_HOME: dir };
  execFileSync(process.env.CADDY, ['validate', '--config', file, '--adapter', 'caddyfile'], { env, windowsHide: true, stdio: 'pipe' });
  const caddy = spawn(process.env.CADDY, ['run', '--config', file, '--adapter', 'caddyfile'], { env, windowsHide: true, cwd: dir }); caddy.stdout.on('data', (d) => { out += d; }); caddy.stderr.on('data', (d) => { out += d; });
  t.after(async () => { app.stop(); caddy.kill(); await new Promise((r) => (caddy.exitCode === null && caddy.signalCode === null ? caddy.on('exit', r) : r())); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

  const root = path.join(dir, 'data', 'pki', 'authorities', 'local', 'root.crt');
  for (let i = 0; ; i += 1) { try { await raw('GET /m/health HTTP/1.1'); break; } catch (e) { if (i > 60) throw new Error(`Caddy does not answer: ${e.message}\n${out}`); await sleep(250); } }

  // one request over a checked certificate, as bytes: nothing between the test and the proxy tidies it up
  function raw(line, { headers = {}, host = NAME, body, says, sni = NAME, talk } = {}) {
    return new Promise((ok, no) => {
      const s = tls.connect({ host: '127.0.0.1', port, servername: sni, ca: fs.readFileSync(root), ALPNProtocols: ['http/1.1'] }); let b = ''; const over = () => { const [head, ...rest] = b.split('\r\n\r\n'); ok({ status: Number(head.split(' ')[1]), head, body: rest.join('\r\n\r\n') }); };
      s.setTimeout(8000, () => { s.destroy(); no(new Error('no answer: ' + b)); }); s.on('error', (e) => (b ? over() : no(e)));
      s.on('secureConnect', () => { s.write([line, `Host: ${host}`, ...(talk ? [] : ['Connection: close']), ...(body || says ? [`Content-Length: ${says || body.length}`] : []), ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`), '', ''].join('\r\n')); if (body) s.write(body); });
      s.on('data', (d) => { b += d.toString('latin1'); if (talk) talk(s, b, ok); }); s.on('end', over);
    });
  }

  await t.test('/m/ passes, with the name and the real address', async () => {
    const r = await raw('GET /m/health HTTP/1.1'); assert.equal(r.status, 200); assert.match(r.body, new RegExp(`"host":"${NAME}"`)); assert.match(r.body, /"xff":"127\.0\.0\.1"/);
    assert.match(r.head, /strict-transport-security: max-age=31536000/i); assert.doesNotMatch(r.head, /^server:/im);
  });
  await t.test('a made-up X-Forwarded-For does not get through', async () => {
    const r = await raw('GET /m/health HTTP/1.1', { headers: { 'X-Forwarded-For': '203.0.113.7', Forwarded: 'for=203.0.113.7' } }); assert.match(r.body, /"xff":"127\.0\.0\.1"/);
  });
  await t.test('everything else ends at the proxy with 404', async () => {
    const before = app.seen.length;
    for (const p of ['/', '/m', '/mm/health', '/api', '/app.html', '/m/../app.html', '/m/%2e%2e/app.html', '//m/health/../../x']) assert.equal((await raw(`GET ${p} HTTP/1.1`)).status, 404, p);
    assert.equal((await raw('GET /m/health HTTP/1.1', { host: 'other.example.com' })).status, 404, 'another name in the request');
    assert.deepEqual(app.seen.slice(before), [], 'nothing of it reached the app');
    await assert.rejects(raw('GET /m/health HTTP/1.1', { sni: 'other.example.com' }), 'another name in the handshake has no certificate');
  });
  await t.test('a WebSocket passes, both ways, also a message above the limit of the rest', async () => {
    const mask = crypto.randomBytes(4); const say = Buffer.from('x'.repeat(60000) + 'hello'); const frame = Buffer.concat([Buffer.from([0x81, 0x80 | 126, say.length >> 8, say.length & 255]), mask, Buffer.from(say.map((c, i) => c ^ mask[i % 4]))]); let sent = false;
    const r = await raw('GET /m/ws HTTP/1.1', { headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': crypto.randomBytes(16).toString('base64'), 'X-Forwarded-For': '203.0.113.7' }, talk: (s, b, ok) => { if (!sent && b.includes('\r\n\r\n')) { sent = true; s.write(frame); } if (b.includes('"got"')) { s.destroy(); ok({ status: Number(b.split(' ')[1]), body: b }); } } });
    assert.equal(r.status, 101); assert.match(r.body, /"got":60005,"end":"hello","xff":"127\.0\.0\.1"/);
  });
  await t.test('size limits: 25 MiB for an upload, 16 KB for the rest', async () => {
    const up = await raw(`POST /m/upload/${TICKET} HTTP/1.1`, { body: Buffer.alloc(25 * 1024 * 1024) }); assert.equal(up.status, 200); assert.match(up.body, /"bytes":26214400/);
    assert.equal((await raw(`POST /m/upload/${TICKET} HTTP/1.1`, { says: 27 * 1024 * 1024 })).status, 413);
    assert.equal((await raw('POST /m/pair HTTP/1.1', { says: 20 * 1024 })).status, 413);
  });
  await t.test('no ticket in any log, also when the app is not there', async () => {
    await raw(`GET /m/file/${TICKET}?x=${TICKET} HTTP/1.1`, { headers: { Cookie: TICKET, Referer: TICKET } });
    await app.stop();
    for (const p of [`/m/file/${TICKET}`, `/m/health?ticket=${TICKET}`]) assert.equal((await raw(`GET ${p} HTTP/1.1`)).status, 502);
    await sleep(500); const logs = fs.readdirSync(path.join(dir, 'logs')).map((f) => fs.readFileSync(path.join(dir, 'logs', f), 'utf8')); const all = logs.join('\n') + out;
    assert.equal(logs.length, 2); assert.match(all, /"uri":"\/m\/file\/-"/); assert.match(all, /"status":502/); assert.match(all, /connectex|refused/); assert.ok(!all.includes(TICKET), 'a ticket stands in a log');
  });
});
