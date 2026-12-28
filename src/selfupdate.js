// The app updates itself from its GitHub releases (Dec 28, 2026): downloaded and checked in the background, put in place
// only when the person presses Update (src/main.js). Two ways it is installed: the portable .exe (the file is replaced),
// or a plain folder (resources/app: src, server and package.json are replaced from the release's BoboClaude-app.zip).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync, spawn } = require('child_process');

const REPO = 'BeanTendril/boboclaude';
const PARTS = ['src', 'server', 'package.json'];

const nums = (v) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(v))?.slice(1).map(Number);
function newer(a, b) {
  const x = nums(a); const y = nums(b); if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

function pick(release, portable, current) {
  if (!release || !newer(release.tag_name, current)) return null;
  const a = (release.assets || []).find((x) => (portable ? /-windows\.exe$/.test(x.name) : x.name === 'BoboClaude-app.zip'));
  return a && /^sha256:[0-9a-f]{64}$/.test(a.digest || '') && String(a.browser_download_url).startsWith(`https://github.com/${REPO}/releases/download/`) ? a : null;
}

function verify(asset, buf) {
  if (buf.length !== asset.size || 'sha256:' + crypto.createHash('sha256').update(buf).digest('hex') !== asset.digest) throw new Error('the download does not match the release');
}

const gone = (p) => fs.rmSync(p, { recursive: true, force: true });

// all of the parts, or none: what was moved aside comes back if anything fails
function swapApp(appDir, stageDir) {
  const done = [];
  try {
    for (const p of PARTS) {
      const to = path.join(appDir, p); const old = to + '.old'; const from = path.join(stageDir, p);
      if (!fs.existsSync(from)) throw new Error('the update has no ' + p);
      gone(old); fs.renameSync(to, old); done.push(p); fs.renameSync(from, to);
    }
  } catch (e) {
    for (const p of done) { const to = path.join(appDir, p); gone(to); fs.renameSync(to + '.old', to); }
    throw e;
  }
}

// The portable .exe holds its own file while it runs (it cannot even be renamed), so a hidden helper waits for it to end,
// puts the new one in its place and starts it. If that never works, the old one starts again.
const HELPER = `for ($i = 0; $i -lt 120; $i++) { try { [IO.File]::Replace($env:BOBO_NEW, $env:BOBO_EXE, [NullString]::Value); break } catch { Start-Sleep -Milliseconds 500 } }
if ($env:BOBO_ARGS) { Start-Process -FilePath $env:BOBO_EXE -ArgumentList $env:BOBO_ARGS } else { Start-Process -FilePath $env:BOBO_EXE }`;
function handOver(exe, staged, args, run) {
  // through cmd's "start": a child spawned straight from the app, detached or not, never ran once the app had quit (Dec 28, 2026)
  run('cmd.exe', ['/d', '/c', 'start', '', '/b', 'powershell.exe', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', Buffer.from(HELPER, 'utf16le').toString('base64')],
    { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, BOBO_EXE: exe, BOBO_NEW: staged, BOBO_ARGS: args.join(' ') } }).unref();
}

// the build takes devDependencies out of the installed package.json, so Electron is compared with the one that runs
function sameNeeds(appDir, stageDir, electron) {
  const read = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const a = read(appDir); const b = read(stageDir); const wants = (b.devDependencies || {}).electron;
  return JSON.stringify(a.dependencies || {}) === JSON.stringify(b.dependencies || {}) && (!electron || !wants || wants === electron);
}

// the newest release's phone app, checked like an update: { version, asset } or null
async function phoneApp(get = fetch) {
  const r = await get(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { 'User-Agent': 'bobo-claude-updater' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) return null;
  for (const asset of (await r.json()).assets || []) {
    const version = /-(\d+\.\d+\.\d+)-android\.apk$/.exec(asset.name)?.[1];
    if (version && /^sha256:[0-9a-f]{64}$/.test(asset.digest || '') && String(asset.browser_download_url).startsWith(`https://github.com/${REPO}/releases/download/`)) return { version, asset };
  }
  return null;
}
async function download(asset, file, get = fetch) {
  const r = await get(asset.browser_download_url, { signal: AbortSignal.timeout(10 * 60000) }); if (!r.ok) throw new Error('GitHub said ' + r.status);
  const buf = Buffer.from(await r.arrayBuffer()); verify(asset, buf); fs.writeFileSync(file, buf); return file;
}

function create({ appDir, portableExe = '', version, fetch: get = fetch, run = spawn }) {
  const stage = portableExe ? portableExe + '.new' : appDir + '-update'; // beside what it replaces: a rename, not a copy
  let ready = null;
  try { if (!portableExe) for (const p of PARTS) gone(path.join(appDir, p) + '.old'); } catch { /* next start */ }
  const ask = async (url, accept) => { const r = await get(url, { headers: { 'User-Agent': 'bobo-claude-updater', Accept: accept }, signal: AbortSignal.timeout(10 * 60000) }); if (!r.ok) throw new Error('GitHub said ' + r.status); return r; };

  // { version } staged, { version, page } only by hand (other parts changed), or null
  async function check() {
    if (ready) return ready;
    const release = await (await ask(`https://api.github.com/repos/${REPO}/releases/latest`, 'application/vnd.github+json')).json();
    const asset = pick(release, !!portableExe, version);
    if (!asset) return null;
    const buf = Buffer.from(await (await ask(asset.browser_download_url, 'application/octet-stream')).arrayBuffer());
    verify(asset, buf);
    const found = { version: release.tag_name.replace(/^v/, '') };
    gone(stage);
    if (portableExe) fs.writeFileSync(stage, buf);
    else {
      fs.mkdirSync(stage, { recursive: true });
      const zip = path.join(stage, 'app.zip'); fs.writeFileSync(zip, buf);
      // Windows' own tar reads zip; a tar from Git on the PATH does not
      execFileSync(process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar', ['-xf', 'app.zip'], { cwd: stage, windowsHide: true });
      // shortcut: node_modules and Electron stay as they are; when they change, the person downloads the release by hand
      if (!sameNeeds(appDir, stage, process.versions.electron)) { gone(stage); return (ready = { ...found, page: `https://github.com/${REPO}/releases/latest` }); }
    }
    return (ready = found);
  }
  // true: the helper starts the app again (with args), so the caller only has to quit
  function apply(args = []) {
    if (!ready || ready.page) return false;
    if (portableExe) handOver(portableExe, stage, args, run); else { swapApp(appDir, stage); gone(stage); }
    ready = null;
    return !!portableExe;
  }
  return { check, apply };
}

module.exports = { newer, pick, verify, swapApp, sameNeeds, create, phoneApp, download };
