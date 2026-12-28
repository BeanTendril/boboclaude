// The PC side for the mobile gateway's tests (Dec 26, 2026): a real hub and the gateway in a process of its own, as the desktop app runs them,
// with a stand-in for the window that keeps every event it was sent. Told what to do in JSON lines on stdin; answers start with "@@".
const path = require('path'); const SRC = path.join(__dirname, '..', '..');
const { createAppHub } = require(path.join(SRC, 'src', 'hub'));
const DATA = process.env.CLAUDE_MULTI_DATA; const events = [];
const host = { emit: (ch, d) => events.push([ch, d === undefined ? null : JSON.parse(JSON.stringify(d))]), menu() {}, message: async (m) => { events.push(['(message)', m]); return { response: 0 }; }, saveText: async () => {}, pickFolder: async () => process.env.TM_TEST_PICK || null,
  openExternal() {}, openPath() {}, reveal() {}, notify() {}, attention() {}, setTheme() {}, isLooking: () => false, signIn() {}, restart() {}, clipboard: null, caps: { files: false } };
const say = (o) => process.stdout.write('@@' + JSON.stringify(o) + '\n');
const hub = createAppHub({ root: DATA, host, opts: { where: 'desktop', browsers: false } });
hub.start(); hub.handlers.init();
// Google's stand-in for the notification test: a key made here, and what would have been sent is kept
const pushed = [];
if (process.env.TM_FCM_FAKE) {
  const { privateKey } = require('crypto').generateKeyPairSync('rsa', { modulusLength: 2048 });
  require('fs').writeFileSync(path.join(DATA, 'fcm-key.json'), JSON.stringify({ project_id: 'p', private_key_id: '1', client_email: 'x@p', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }));
  const real = globalThis.fetch;
  globalThis.fetch = async (url, o) => (!/googleapis\.com/.test(url) ? real(url, o) : url.includes('oauth2') ? { ok: true, json: async () => ({ access_token: 'at', expires_in: 3600 }) } : (pushed.push(JSON.parse(o.body).message), { ok: true }));
}
(async () => {
  const { createGateway } = require(path.join(SRC, 'server', 'mobile'));
  const gw = await createGateway({ hub, dataDir: DATA, port: Number(process.env.TM_GW_PORT) || 0, publicHost: 'tasmeer.example.com', log: (s) => process.stderr.write(s + '\n') });
  const DO = {
    call: (name, ...args) => hub.handlers[name](null, ...args),
    events: (ch, from = 0) => events.slice(from).filter((e) => !ch || e[0] === ch).map((e) => e[1]),
    count: () => events.length,
    guests: (name, ...args) => hub.guests[name](...args), // what only the PC's own window may do (src/main.js)
    push: async (m) => { pushed.length = 0; return { sent: await gw.push(m), pushed }; },
    quit: () => { gw.close(); hub.closing(); hub.shutdown(); setTimeout(() => process.exit(0), 50); return true; },
    die: () => process.exit(9), // as if the PC lost power: nothing is saved on the way out
    sendAndDie: (key, text) => { hub.client.send(key, text, []); process.exit(9); },
  };
  let buf = ''; process.stdin.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); Promise.resolve().then(() => DO[m.do](...m.a)).then((v) => say({ id: m.id, v: v === undefined ? null : v }), (e) => say({ id: m.id, e: String(e && e.stack || e) })); } });
  process.stdin.on('end', () => process.exit(0));
  say({ ready: gw.port });
})().catch((e) => { process.stderr.write(String(e && e.stack || e)); process.exit(1); });
