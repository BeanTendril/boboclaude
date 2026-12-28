// A made-up PC for the mobile gateway's tests (Dec 26, 2026): its own home, data folder and logins, the fake Claude Code, stand-in `claude` and
// `codex` first on PATH, and phones that speak docs/mobile-protocol.md. Nothing here reaches a real chat, account or CLI.
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const crypto = require('node:crypto'); const http = require('node:http');
const { spawn } = require('node:child_process'); const { WebSocket } = require('ws');
const ROOT = path.join(__dirname, '..', '..');
const { createAuth, checkCode } = require('../../server/auth.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, ms = 10000, what = 'it') { const t = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t > ms) throw new Error('timed out waiting for ' + what); await sleep(25); } }
const H = 3600e3; const win = (label, used) => ({ label, used, resetsAt: Date.now() + 2 * H, resetsText: '' });
const uuid = () => crypto.randomUUID();

function makePc({ usage = {}, env: extra = {} } = {}) {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tm-mob-'))); const home = path.join(tmp, 'home'); const data = path.join(tmp, 'data'); const shims = path.join(tmp, 'bin'); const argvFile = path.join(tmp, 'argv.jsonl');
  for (const d of [shims, data, path.join(home, '.claude', 'projects'), path.join(home, '.codex'), path.join(home, 'AppData', 'Local'), path.join(home, 'AppData', 'Roaming'), path.join(data, 'accounts', 'claude', 'c-two')]) fs.mkdirSync(d, { recursive: true });
  for (const c of ['claude', 'codex']) { fs.writeFileSync(path.join(shims, c + '.cmd'), '@exit /b 97\r\n'); fs.writeFileSync(path.join(shims, c), '#!/bin/sh\nexit 97\n', { mode: 0o755 }); }
  fs.writeFileSync(path.join(home, '.claude', '.credentials.json'), '{}'); fs.writeFileSync(path.join(data, 'accounts', 'claude', 'c-two', '.credentials.json'), '{}'); fs.writeFileSync(path.join(home, '.codex', 'auth.json'), '{}'); // signed in off Windows too (Dec 28, 2026)
  const use = (u) => ({ at: Date.now() - 30e3, windows: [win('5-hour', u), win('Weekly', 30)], status: '', extra: '' });
  fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ accounts: [{ id: 'main-claude', engine: 'claude', name: 'Claude', main: true }, { id: 'main-codex', engine: 'codex', name: 'Codex', main: true }, { id: 'c-two', engine: 'claude', name: 'Claude two' }], usage: { 'main-claude': use(10), 'c-two': use(20), ...Object.fromEntries(Object.entries(usage).map(([k, v]) => [k, use(v)])) } }));
  const env = { ...process.env, HOME: home, USERPROFILE: home, LOCALAPPDATA: path.join(home, 'AppData', 'Local'), APPDATA: path.join(home, 'AppData', 'Roaming'), PATH: shims + path.delimiter + process.env.PATH, CLAUDE_MULTI_DATA: data,
    TM_CLAUDE_EXE: `node "${path.join(ROOT, 'test', 'fixtures', 'fake-claude.cjs')}"`, TM_FAKE_HOME_WRITE: '1', TM_FAKE_ARGV_FILE: argvFile, TM_BG_GRACE_MS: '300', TM_NO_SEARCH: '1' };
  for (const k of Object.keys(env)) if (/^(CLAUDE|ANTHROPIC)/.test(k) && k !== 'CLAUDE_MULTI_DATA') delete env[k];
  delete env.ELECTRON_RUN_AS_NODE; delete env.CODEX_HOME; Object.assign(env, extra);
  const pc = { tmp, home, data, env, argvFile, kids: new Set() };
  pc.starts = () => { try { return fs.readFileSync(argvFile, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => Array.isArray(x.argv)); } catch { return []; } };
  // a Claude Code chat that is on this PC already: turns = [[you, Claude], ...]
  pc.chat = (name, turns, { pad = 0 } = {}) => {
    const cwd = path.join(tmp, 'work', name); fs.mkdirSync(cwd, { recursive: true }); const id = uuid(); const dir = path.join(home, '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-')); fs.mkdirSync(dir, { recursive: true });
    let parent = null; let t = Date.now() - 24 * H; const lines = [];
    const add = (type, message) => { const u = uuid(); t += 1000; lines.push(JSON.stringify({ type, message, uuid: u, parentUuid: parent, timestamp: new Date(t).toISOString(), sessionId: id, cwd, isSidechain: false, userType: 'external', version: '2.1.331' })); parent = u; };
    for (const [q, a] of turns) { add('user', { role: 'user', content: q }); for (const x of [].concat(a)) add('assistant', { role: 'assistant', model: 'fake', content: [typeof x === 'string' ? { type: 'text', text: x + ' '.repeat(pad) } : x] }); }
    const file = path.join(dir, id + '.jsonl'); fs.writeFileSync(file, lines.join('\n') + '\n'); return { key: 'claude:' + id, id, file, cwd };
  };
  pc.linesOf = (c) => fs.readFileSync(c.file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  pc.userTexts = (c) => pc.linesOf(c).filter((e) => e.type === 'user' && typeof e.message.content === 'string').map((e) => e.message.content);
  pc.auth = () => createAuth({ dataDir: data });
  pc.start = async (more = {}) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'test', 'fixtures', 'mobile-host.cjs')], { env: { ...env, ...more }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }); pc.kids.add(child);
    const h = { child, err: '', port: 0, exit: null }; const waits = new Map(); let n = 0; let buf = ''; let up; const ready = new Promise((r, j) => { up = r; child.on('exit', (c) => { h.exit = c === null ? -1 : c; pc.kids.delete(child); j(new Error('the host ended: ' + c + '\n' + h.err)); for (const w of waits.values()) w[1](new Error('the host ended')); waits.clear(); }); }); ready.catch(() => {});
    child.stderr.on('data', (d) => { h.err += d; }); child.stdin.on('error', () => {});
    child.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (!l.startsWith('@@')) continue; const m = JSON.parse(l.slice(2)); if (m.ready) { h.port = m.ready; up(); } else { const w = waits.get(m.id); waits.delete(m.id); if (w) (m.e ? w[1](new Error(m.e)) : w[0](m.v)); } } });
    h.do = (what, ...a) => new Promise((ok, no) => { n += 1; waits.set(n, [ok, no]); child.stdin.write(JSON.stringify({ id: n, do: what, a }) + '\n'); });
    h.call = (name, ...a) => h.do('call', name, ...a); h.events = (ch, from) => h.do('events', ch, from);
    h.gone = () => until(() => h.exit !== null, 10000, 'the host to end');
    await Promise.race([ready, sleep(20000).then(() => { throw new Error('the host did not start\n' + h.err); })]); pc.host = h; return h;
  };
  pc.request = (method, p, { headers = {}, body, host = '127.0.0.1' } = {}) => new Promise((ok, no) => {
    const r = http.request({ host: '127.0.0.1', port: pc.host.port, method, path: p, headers: { Host: host, ...headers } }, (res) => { const b = []; res.on('data', (d) => b.push(d)); res.on('end', () => { const raw = Buffer.concat(b); let json = null; try { json = JSON.parse(raw.toString('utf8')); } catch { /* not json */ } ok({ status: res.statusCode, headers: res.headers, raw, json }); }); res.on('error', no); }); r.on('error', no); r.end(body);
  });
  pc.pairRaw = (code, { cn = crypto.randomBytes(16).toString('base64url'), name = 'Phone', from } = {}) => pc.request('POST', '/m/pair', { headers: { 'content-type': 'application/json', ...(from ? { 'x-forwarded-for': from } : {}) }, body: JSON.stringify({ code, name, cn }) }).then((r) => ({ ...r, cn }));
  pc.pair = async ({ confirm = true, name = 'Phone' } = {}) => { // as in life: the code from the PC, the digits compared, the yes on the PC
    const { code } = pc.auth().newPairing(); const r = await pc.pairRaw(code, { name }); if (r.status !== 200) throw new Error('pairing: ' + r.status + ' ' + r.raw);
    if (confirm) { const p = pc.auth().pending().find((x) => x.id === r.json.deviceId); if (p.check !== checkCode(r.cn, r.json.sn)) throw new Error('the digits differ'); pc.auth().confirm(p.id); } return r.json;
  };
  pc.phone = (dev, o) => connect(pc, dev, o);
  pc.stop = async () => { for (const k of pc.kids) { try { k.stdin.end(); } catch { /* gone */ } } await sleep(100); for (const k of pc.kids) k.kill(); await sleep(250); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* a fake still closing: the suite's Temp folder goes as a whole */ } };
  return pc;
}
const signOf = (dev, nonce) => crypto.createHmac('sha256', Buffer.from(dev.key, 'base64url')).update('tm-auth-1\n' + nonce + '\n' + dev.deviceId).digest('base64url');
// one connection of a phone: await phone.call(...), phone.wait(ch, pred), phone.closed (the close code)
async function connect(pc, dev, { headers = {}, auth = true, expectReady = true } = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${pc.host.port}/m/ws`, { headers }); const p = { ws, msgs: [], closed: null, refused: 0 }; const waits = new Map(); let n = 0;
  ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'ret') { const w = waits.get(m.id); waits.delete(m.id); if (w) w(m); } else p.msgs.push(m); });
  ws.on('close', (c) => { p.closed = c; for (const w of waits.values()) w({ ok: false, e: { code: 'closed', message: String(c) } }); waits.clear(); }); ws.on('error', () => {}); ws.on('unexpected-response', (_q, r) => { p.refused = r.statusCode; p.closed = 0; });
  p.raw = (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m));
  p.ret = (m, a = {}) => new Promise((ok) => { if (p.closed !== null) { ok({ ok: false, e: { code: 'closed' } }); return; } n += 1; waits.set(n, ok); p.raw({ t: 'call', id: n, m, a }); });
  p.call = async (m, a) => { const r = await p.ret(m, a); if (!r.ok) throw Object.assign(new Error(`${m}: ${r.e.code} ${r.e.message}`), { code: r.e.code }); return r.v; };
  p.evs = (ch) => p.msgs.filter((m) => m.t === 'ev' && m.ch === ch).map((m) => m.d);
  p.wait = (ch, pred = () => true, ms = 10000, from = 0) => until(() => { if (p.closed !== null) throw new Error('closed ' + p.closed + ' while waiting for ' + ch); return p.msgs.slice(from).filter((m) => m.t === 'ev' && m.ch === ch).map((m) => m.d).find(pred); }, ms, ch + ' ' + pred);
  p.close = async () => { ws.close(); await until(() => p.closed !== null, 5000, 'the close'); };
  await until(() => p.closed !== null || p.msgs.some((m) => m.t === 'hello'), 5000, 'hello');
  if (p.closed === null && auth) { p.raw({ t: 'auth', device: dev.deviceId, sig: signOf(dev, p.msgs.find((m) => m.t === 'hello').nonce), app: '1.0.0' }); await until(() => p.closed !== null || p.msgs.some((m) => m.t === 'ready'), 5000, 'ready'); if (expectReady && p.closed !== null) throw new Error('closed with ' + p.closed); }
  return p;
}
// what a phone shows of one chat: a page, then every event applied to it, some twice (the contract allows that)
function screen(phone, page) { return { items: () => { const m = new Map(page.items.map((i) => [i.id, i])); for (const e of phone.evs('items')) if (e.key === page.chat.key) for (const i of [...e.upsert, ...e.upsert]) m.set(i.id, i); return [...m.values()].sort((a, b) => a.at - b.at); } }; }
module.exports = { makePc, sleep, until, uuid, signOf, screen, win, checkCode };
