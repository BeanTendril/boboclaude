#!/usr/bin/env node
// The phones of the desktop app, from the command line (Dec 27, 2026; docs/mobile-protocol.md, section 1): pair one, confirm it by its six digits,
// list and remove them. It works on the app's own data folder, next to the running app: that one sees a change within a second. Started through
// server/mobile-cli.cmd, or with the app's exe and ELECTRON_RUN_AS_NODE=1.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const pairing = require('./pairing');

const ME = 'mobile-cli';
const USAGE = `usage: ${ME} <command>
  pair                  a new one-time code for a phone (10 minutes), then its six digits to compare and confirm
  devices               the paired phones, and phones waiting for your confirmation
  devices confirm <id>  trust a waiting phone whose digits match
  devices remove <id>   unpair one (it is cut off at once), or refuse a waiting one
  status                is host mode on, does it run, which phones there are`;

// as Electron's userData: there is no `app` to ask when its exe runs as Node
const base = () => (process.platform === 'win32' ? process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming') : process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support') : process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'));
const dataDir = process.env.CLAUDE_MULTI_DATA || path.join(base(), 'Tasmeer Multi');
const settings = () => { try { return JSON.parse(fs.readFileSync(path.join(dataDir, 'mobile-host.json'), 'utf8')) || {}; } catch { return {}; } };
const portOf = (s) => (Number.isInteger(s.port) ? s.port : 7879);
const running = (port) => new Promise((ok) => { const q = http.get({ host: '127.0.0.1', port, path: '/m/health', timeout: 3000 }, (r) => { r.resume(); ok(r.statusCode === 200); }); q.on('timeout', () => q.destroy()); q.on('error', () => ok(false)); });

// Where the yes is typed, or null when nobody sits there. The app's exe is a program with windows: as Node it does not see that it runs in a console
// (isTTY stays undefined), so the console is opened by its own name; as a Buffer, or Node 20 makes another path of it.
function keyboard() {
  if (process.stdin.isTTY && process.stdout.isTTY) return process.stdin; if (process.platform !== 'win32' || !process.versions.electron) return null;
  try { return fs.fstatSync(0).isCharacterDevice() ? new (require('tty').ReadStream)(fs.openSync(Buffer.from('\\\\.\\CONIN$'), 'r+')) : null; } catch { return null; }
}

async function main([cmd, ...args]) {
  if (!['pair', 'devices', 'confirm', 'remove', 'status'].includes(cmd)) { console.error(USAGE); process.exitCode = 2; return; }
  if (!fs.existsSync(dataDir)) { console.error(`There is no data folder ${dataDir}. Start Tasmeer Multi once first.`); process.exitCode = 1; return; }
  const auth = require('./auth').createAuth({ dataDir }); const s = settings(); const port = portOf(s); const up = cmd === 'pair' || cmd === 'status' ? await running(port) : false;
  if (cmd === 'devices') { pairing.devices(auth, args, ME); return; }
  if (cmd === 'confirm' || cmd === 'remove') { pairing.devices(auth, [cmd, ...args], ME); return; }
  if (cmd === 'status') {
    console.log(`Host mode: ${s.enabled === true ? 'on' : `off (switch it on with "enabled": true in ${path.join(dataDir, 'mobile-host.json')})`}`);
    if (s.publicHost) console.log(`Address for the phone: https://${s.publicHost}`);
    console.log(`Running: ${up ? 'yes' : 'no'} (127.0.0.1:${port})`); const waiting = auth.pending().length; console.log(`Phones: ${auth.devices().length}${waiting ? `, waiting for you: ${waiting}` : ''}`); return;
  }
  if (!up) console.log(`Nothing answers on 127.0.0.1:${port} yet. Start Tasmeer Multi with host mode on, or the phone cannot reach it.`);
  console.log(`Pairing code: ${auth.newPairing().code} (valid 10 minutes)`); console.log(`Type it in the phone app${s.publicHost ? `, with the address ${s.publicHost}` : ''}.`);
  const input = keyboard(); if (input) { await pairing.waitForPhone(auth, ME, input); input.destroy(); } else console.log(`When the phone shows six digits, run: ${ME} devices   (then: devices confirm <id>)`);
}

main(process.argv.slice(2)).catch((e) => { console.error(String(e && e.message || e)); process.exit(1); });
