// The HTTPS side of `node gateway.cjs --https` (Dec 27, 2026): the shipped Caddyfile in a real Caddy on a loopback test port, certificates of
// a throwaway authority, and a test phone that takes tasmeer.example.com for itself and reaches the proxy through adb reverse. Nothing on
// this PC is changed: no hosts file, no certificate store, no port 80 or 443. Set TM_PHONE (emulator.ps1); CADDY and OPENSSL when elsewhere.
if (!process.env.TM_PHONE) throw new Error('set TM_PHONE, such as tasmeer-test7:5590, so that no other work loses its test phone');
const fs = require('fs'); const os = require('os'); const path = require('path'); const https = require('https'); const net = require('net'); const assert = require('assert');
const { spawn, execFileSync } = require('child_process');
const { APP, adb, wait, see, tap, type, say } = require('./outside.cjs');

const NAME = 'tasmeer.example.com'; const OTHER = 'other.example.com';
const PROXY = Number(process.env.TM_PROXY_PORT || 18443); const GATEWAY = Number(process.env.TM_GW_PORT || 17879);
const caddyExe = process.env.CADDY || 'C:\\Program Files\\Caddy\\caddy.exe';
const openssl = process.env.OPENSSL || ['C:\\Program Files\\Git\\usr\\bin\\openssl.exe', 'C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe'].find((p) => fs.existsSync(p)) || 'openssl';
const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'tm-https-'))); const at = (n) => path.join(dir, n);
const ssl = (...a) => execFileSync(openssl, a, { cwd: dir, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const words = { certificate: 'certificate of this address is not valid' };

function authority(n) { ssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', `${n}.key`, '-out', `${n}.pem`, '-days', '2', '-subj', `/CN=Throwaway ${n}`, '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign'); }
function leaf(n, ca, name, over = []) {
  ssl('req', '-newkey', 'rsa:2048', '-nodes', '-keyout', `${n}.key`, '-out', `${n}.csr`, '-subj', `/CN=${name}`);
  fs.writeFileSync(at(`${n}.ext`), `subjectAltName=DNS:${name}\nbasicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n`);
  ssl('x509', '-req', '-in', `${n}.csr`, '-CA', `${ca}.pem`, '-CAkey', `${ca}.key`, '-CAcreateserial', '-out', `${n}.pem`, '-extfile', `${n}.ext`, ...(over.length ? over : ['-days', '2']));
}

// The shipped file with only the places and the certificate changed. A line that is not there any more fails here, not silently.
function caddyfile() {
  let text = fs.readFileSync(path.join(__dirname, '..', '..', 'deploy', 'windows', 'Caddyfile'), 'utf8').replace(/\r\n/g, '\n');
  const swap = (from, to) => { assert.ok(text.includes(from), `the Caddyfile has no "${from}"`); text = text.replaceAll(from, to); };
  const fwd = (p) => p.replace(/\\/g, '/');
  swap('\tadmin off', '\tadmin off\n\tskip_install_trust\n\tdefault_bind 127.0.0.1');
  swap('C:/ProgramData/Caddy', fwd(dir));
  swap(`${NAME} {`, `${NAME}:${PROXY} {`); swap('\n:443 {', `\n:${PROXY} {`);
  swap('tls {\n\t\tissuer acme {\n\t\t\tdisable_http_challenge\n\t\t}\n\t}', `tls ${fwd(at('good.pem'))} ${fwd(at('good.key'))}`);
  swap('127.0.0.1:7879', `127.0.0.1:${GATEWAY}`);
  return text;
}

const listening = () => new Promise((ok) => { const s = net.connect(PROXY, '127.0.0.1', () => { s.destroy(); ok(true); }); s.on('error', () => ok(false)); });
let caddy = null; let caddyErr = '';
async function proxy(on) {
  if (!on) { if (caddy) { const c = caddy; caddy = null; c.kill(); if (c.exitCode === null) await new Promise((r) => c.on('exit', r)); } return; }
  assert(!await listening(), `something listens on 127.0.0.1:${PROXY} already`);
  const env = { ...process.env, APPDATA: dir, LOCALAPPDATA: dir, XDG_DATA_HOME: dir, XDG_CONFIG_HOME: dir };
  caddy = spawn(caddyExe, ['run', '--config', at('Caddyfile'), '--adapter', 'caddyfile'], { env, cwd: dir, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  caddy.stderr.on('data', (d) => { caddyErr = (caddyErr + d).slice(-2000); });
  for (let i = 0; !await listening(); i++) { assert(i < 60 && caddy.exitCode === null, 'Caddy did not start: ' + caddyErr); await wait(250); }
}

async function start() {
  assert(!await listening(), `something listens on 127.0.0.1:${PROXY} already`);
  authority('ca'); authority('stranger'); leaf('good', 'ca', NAME); leaf('untrusted', 'stranger', NAME); leaf('othername', 'ca', OTHER); leaf('expired', 'ca', NAME, ['-not_before', '20200101000000Z', '-not_after', '20200102000000Z']);
  fs.writeFileSync(at('Caddyfile'), caddyfile()); await proxy(true);
  // the phone: the two names are the phone itself, and port 443 of the phone is the proxy of this PC
  adb('root'); adb('wait-for-device');
  fs.writeFileSync(at('hosts'), `127.0.0.1 localhost\n::1 ip6-localhost\n127.0.0.1 ${NAME} ${OTHER}\n`);
  adb('push', at('hosts'), '/data/local/tmp/tm-hosts'); adb('shell', 'chmod 644 /data/local/tmp/tm-hosts; chcon u:object_r:system_file:s0 /data/local/tmp/tm-hosts; grep -q " /system/etc/hosts " /proc/mounts && umount /system/etc/hosts; mount -o bind /data/local/tmp/tm-hosts /system/etc/hosts');
  // the authority the person of this phone "added": the debug build alone listens to those
  const to = `/data/misc/user/0/cacerts-added/${ssl('x509', '-subject_hash_old', '-noout', '-in', 'ca.pem').split(/\r?\n/)[0]}.0`;
  adb('push', at('ca.pem'), '/data/local/tmp/tm-ca'); adb('shell', `mkdir -p /data/misc/user/0/cacerts-added && cp /data/local/tmp/tm-ca ${to} && chown -R system:system /data/misc/user/0/cacerts-added && chmod 755 /data/misc/user/0/cacerts-added && chmod 644 ${to}`);
  adb('reverse', 'tcp:443', 'tcp:' + PROXY);
  return to;
}

let added = '';
async function stop() {
  await proxy(false);
  try { adb('shell', `umount /system/etc/hosts; rm -f /data/local/tmp/tm-hosts /data/local/tmp/tm-ca ${added}`); adb('reverse', '--remove', 'tcp:443'); } catch (e) { console.error('the test phone was not tidied: ' + e.message); }
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

/** The pairing screen of an app that knows nothing: type an address and see what it says. The code is never sent when the address is refused. */
async function refuses(address) {
  adb('shell', 'am', 'start', '-W', '-n', APP + '/.MainActivity');
  await tap('Address of your PC'); type(address); await tap('Pairing code'); type('ABCDEFGH'); adb('shell', 'input', 'keyevent', 'KEYCODE_ENTER'); await see(words.certificate);
}

/** Certificates a phone must not take, each from a server that only counts what gets through: nothing may. */
async function badCertificates(ok) {
  await proxy(false);
  for (const [n, address, what] of [['untrusted', NAME, 'an authority the phone does not know'], ['expired', NAME, 'an expired certificate'], ['othername', NAME, 'a certificate of another name'], ['good', OTHER, 'the right certificate at a wrong host name']]) {
    let got = 0; const s = https.createServer({ key: fs.readFileSync(at(n + '.key')), cert: fs.readFileSync(at(n + '.pem')) }, (_q, r) => { got++; r.end('{"ok":true,"api":1}'); });
    await new Promise((r, j) => { s.once('error', j); s.listen(PROXY, '127.0.0.1', r); });
    try { adb('shell', 'pm', 'clear', APP); await refuses('https://' + address); assert.equal(got, 0, 'a request got through'); ok(`refused: ${what}`); } finally { s.closeAllConnections(); await new Promise((r) => s.close(r)); }
  }
  await proxy(true);
}

/** The release build on the same phone, with the same authority added, against the same good proxy. */
async function release(ok) {
  const apk = path.join(__dirname, '..', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
  assert(fs.existsSync(apk), 'no release APK: gradlew assembleRelease first');
  const requests = () => fs.readFileSync(at('logs/access.log'), 'utf8').split('\n').filter((l) => l.includes('/m/')).length;
  const before = requests(); adb('uninstall', APP);
  try {
    adb('install', apk); await refuses('https://' + NAME);
    assert.equal(requests(), before, 'a request of the release build got through');
    ok('the release build refuses the certificate the debug build takes');
  } finally { adb('uninstall', APP); }
}
module.exports = { NAME, PROXY, GATEWAY, address: 'https://' + NAME, start: async () => { added = await start(); }, stop, proxy, badCertificates, release };
