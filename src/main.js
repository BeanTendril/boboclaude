// Tasmeer Multi on the desktop: the window, native menus and dialogs, notifications and Windows voice.
// The app's brain (chats, runs, accounts, usage, organising) lives in src/hub/ and reaches the person through
// the host below; the server (server/) gives the same brain a host of its own for the phone.
const { app, BrowserWindow, ipcMain, dialog, shell, Notification, nativeTheme, clipboard, powerSaveBlocker } = require('electron');
const path = require('path');
const fs = require('fs');
const engine = require('./engine');
const voice = require('./voice');
const { createAppHub } = require('./hub');

app.setName('Tasmeer Multi'); // the old name stays here: it names the data folder, and the app is shown as Bobo Claude (Dec 27, 2026)
app.setAppUserModelId('local.tasmeer-multi'); // or a notification is signed "electron.app.Electron"; the updater names this id (Dec 27, 2026)
// Settings from when this app was called Claude Multi move over once.
(() => { try { const oldDir = path.join(app.getPath('appData'), 'Claude Multi'); const newDir = path.join(app.getPath('appData'), 'Tasmeer Multi'); if (!process.env.CLAUDE_MULTI_DATA && fs.existsSync(path.join(oldDir, 'prefs.json')) && !fs.existsSync(path.join(newDir, 'prefs.json'))) { fs.mkdirSync(newDir, { recursive: true }); fs.copyFileSync(path.join(oldDir, 'prefs.json'), path.join(newDir, 'prefs.json')); } } catch { /* first run */ } })();
if (process.env.CLAUDE_MULTI_DATA) app.setPath('userData', process.env.CLAUDE_MULTI_DATA);
// Host mode (Dec 27, 2026; docs/mobile-protocol.md, section 1): with <data folder>/mobile-host.json switched on, this process also serves the phone app
// and lives on without its window. --host starts it with none, --stop-host ends the one that runs. Without that file nothing here changes anything.
const wants = process.argv.includes('--stop-host') ? 'stop' : process.argv.includes('--host') ? 'host' : 'window';
const phone = (() => { try { const s = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'mobile-host.json'), 'utf8')); return s && s.enabled === true ? { port: Number.isInteger(s.port) ? s.port : 7879, publicHost: String(s.publicHost || '') } : null; } catch { return null; } })();
const first = app.requestSingleInstanceLock({ wants });
// Not the one that runs the chats: end here, before a second hub is made on the same data folder.
if (!first || wants === 'stop' || (wants === 'host' && !phone)) {
  if (first && wants === 'host') console.error('Host mode is not switched on: mobile-host.json in the data folder needs "enabled": true.');
  app.exit(first && wants === 'host' ? 2 : 0); return;
}

const root = () => app.getPath('userData');
const APP_ICON = path.join(__dirname, 'icon.ico'); // the window and taskbar icon (tools/make-icon.cjs draws it)
let win = null;
let gateway = null; // the phone's gateway, in host mode: while it is there the chats go on without a window
let whenOpened = null; // what a new window does once it shows its first chat
let powerBlock = null; // the id of the held powerSaveBlocker, while chats work

// Our own menu (Dec 20, 2026): the window draws it (src/ui/menu.js) in place of Windows' plain one. A menu goes to the
// window as plain items with ids (src/menu-model.js); the person's pick comes back on 'menu-pick' and runs here. One menu
// at a time: a new one replaces the one before, whose late pick is then ignored.
const menuModel = require('./menu-model');
let menuSeq = 0;
let menuOpen = null; // { seq, actions } of the menu on the screen
function showMenu(items) {
  if (!win || win.isDestroyed()) return;
  const { items: plain, actions } = menuModel.serialize(items);
  menuSeq += 1; menuOpen = { seq: menuSeq, actions };
  win.webContents.send('menu', { seq: menuSeq, items: plain });
}
ipcMain.handle('menu-pick', (_e, seq, id) => {
  if (!menuOpen || menuOpen.seq !== seq) return false;
  const { actions } = menuOpen; menuOpen = null;
  const r = menuModel.run(actions, id == null ? null : String(id));
  if (r && r.copy !== undefined) clipboard.writeText(r.copy); // "Copy chat id"
  return true;
});

const toWindow = (ch, d) => { if (win && !win.isDestroyed()) win.webContents.send(ch, d); };
// The Remote tab (Dec 28, 2026; docs/guests.md): another PC's chats in this window. `hub` is made below; nothing asks before that.
const remote = require('./remote').create({ emit: toWindow, menu: (items) => showMenu(items), sure: async (message, detail, yes) => (await desktopHost.message({ type: 'warning', buttons: ['Cancel', yes], defaultId: 0, cancelId: 0, noLink: true, message, detail })).response === 1, store: () => hub.guests, back: (key) => hub.resync(hub.has(key) ? key : 'new') });
// The desktop's answers to the hub's host actions (src/hub/index.js).
const desktopHost = {
  emit: (ch, d) => { const e = remote.pass(ch, d); if (e) toWindow(ch, e.d); }, // on the Remote tab the window hears nothing of this PC's chats
  menu: showMenu,
  confirmMax: opts => !!win && !win.isDestroyed() && dialog.showMessageBoxSync(win, opts) === 1,
  message: async (opts) => { if (win) return dialog.showMessageBox(win, opts); hostLog(`not shown, no window is open: ${opts.message}`); return { response: opts.cancelId ?? 0 }; }, // nobody is there to answer: that is a no
  async saveText(name, text) { // export: pick where, write it, show it in its folder
    const r = process.env.CLAUDE_MULTI_TEST_CONFIRM ? { filePath: path.join(root(), 'export-test.md') } : await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), name), filters: [{ name: 'Markdown', extensions: ['md'] }] });
    if (r.canceled || !r.filePath) return;
    fs.writeFileSync(r.filePath, text);
    shell.showItemInFolder(r.filePath);
  },
  async pickFolder(defaultPath) {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'], defaultPath });
    return !r.canceled && r.filePaths[0] ? r.filePaths[0] : null;
  },
  openExternal: (url) => shell.openExternal(url),
  openPath: (p) => shell.openPath(p),
  reveal: (p) => shell.showItemInFolder(p),
  notify({ title, body, onClick }) { // a reply finished or a question waits, and you were not looking
    if (Notification.isSupported()) {
      const n = new Notification({ title, body });
      n.on('click', () => { remote.leave(); if (win) { win.show(); win.focus(); onClick(); } else { whenOpened = onClick; createWindow(); } });
      n.show();
    }
    if (win && !win.isFocused()) win.flashFrame(true);
  },
  attention({ waiting: q, done: n }) { if (win && !win.isDestroyed()) win.setTitle(q ? `Bobo Claude (${q} waiting for you)` : n ? `Bobo Claude (${n} done)` : 'Bobo Claude'); },
  setTheme: (t) => { nativeTheme.themeSource = t; },
  isLooking: () => !!(win && win.isFocused() && !remote.active()),
  isShown: () => !!(win && !win.isDestroyed() && win.isVisible() && !win.isMinimized()), // on the screen at all (Dec 22, 2026): nothing is counted for a window nobody can see
  signIn: (a) => engine.openSignIn(root(), a), // a console window where you sign in; your password never passes through the app
  restart: () => { // the portable .exe unpacks to a temp folder that goes away: start the .exe itself again (Dec 28, 2026)
    const o = process.env.PORTABLE_EXECUTABLE_FILE ? { execPath: process.env.PORTABLE_EXECUTABLE_FILE } : {};
    if (gateway) o.args = [...process.argv.slice(1).filter((a) => a !== '--host'), ...(win ? [] : ['--host'])];
    let handed = false;
    try { handed = !!updater?.apply(o.args || process.argv.slice(1)); } catch (e) { hostLog('update not applied: ' + e.message); } // the old one starts again
    if (!handed) app.relaunch(o);
    app.exit(0); }, // as it is now: with its window or without
  // Keep the PC awake while a run or helper agent works (Dec 18, 2026): the hub tells; the server's host has no such method.
  keepAwake(on) {
    if (on && powerBlock == null) powerBlock = powerSaveBlocker.start('prevent-app-suspension');
    else if (!on && powerBlock != null) { try { powerSaveBlocker.stop(powerBlock); } finally { powerBlock = null; } }
  },
  clipboard,
  caps: { files: true },
  phoneSetup: true, // Settings > Connect phone
};

// a chat that finished or asks also reaches the paired phone, through Firebase (Dec 27, 2026; server/mobile/fcm.js)
if (phone) desktopHost.push = (m) => (gateway ? gateway.push(m) : 0);
// Updates from the GitHub releases (Dec 28, 2026): only for an installed app, never a source checkout
const updater = app.isPackaged && process.platform === 'win32'
  ? require('./selfupdate').create({ appDir: app.getAppPath(), portableExe: process.env.PORTABLE_EXECUTABLE_FILE, version: app.getVersion() }) : null;
const hub = createAppHub({ root: root(), host: desktopHost, opts: { where: 'desktop', browsers: true } });
for (const [name, fn] of Object.entries(hub.handlers)) {
  const own = name !== 'open' ? fn : (...a) => { const r = fn(...a); const then = whenOpened; whenOpened = null; if (then) then(); return r; };
  ipcMain.handle(name, (...a) => remote.route(name, own, a));
}
// Windows voice: typing by voice and reading the last reply aloud (desktop only).
// Settings > Connect phone (Dec 28, 2026). Here and not in the hub: the server and the phone run that one too.
for (const [name, fn] of Object.entries(require('./phonesetup').create(root, () => !!gateway))) ipcMain.handle('phone-' + name, (_e, a) => fn(a));
// Settings > Work together (Dec 28, 2026; docs/guests.md): also only here, so neither a phone nor a guest can let anybody in
const guestRights = require('./guests').RIGHTS;
const shareNow = () => ({ ...hub.guests.status(), rights: guestRights, remote: remote.status(), ready: !!gateway && !!phone.publicHost, folders: hub.recentFolders().slice(0, 60) });
const SHARE = {
  status: shareNow, confirm: (id) => hub.guests.confirm(id), access: ({ id, hours }) => hub.guests.access(id, hours), folder: ({ id, cwd }) => hub.guests.folder(id, cwd), right: ({ id, name, on }) => hub.guests.right(id, name, on), remove: (id) => hub.guests.remove(id), 'no-links': () => hub.guests.noLinks(), 
  forget: (id) => { remote.forget(id); return shareNow(); }, go: (id) => (id ? remote.enter(id) : remote.leave()),
  join: async ({ url, name }) => { const r = await remote.join(url, name); return r.error ? r : shareNow(); },
  invite({ cwd, hours }) { if (!shareNow().ready) return { error: 'Give this PC an address first: Phone > Set up.' }; const r = hub.guests.invite(cwd, hours); return r.error ? r : { url: `https://${phone.publicHost}/m/g/#${r.token}` }; },
};
for (const [name, fn] of Object.entries(SHARE)) ipcMain.handle('share-' + name, (_e, a) => fn(a));
ipcMain.handle('voice-type', () => { if (win) { win.show(); win.focus(); } setTimeout(() => voice.startVoiceTyping(), 120); return 'windows'; });
ipcMain.handle('speak-last', (_e, key) => { if (remote.active()) return false; if (voice.isSpeaking()) { voice.stopSpeaking(); return false; } hub.readLastReply(key); return true; });
ipcMain.handle('stop-speaking', () => voice.stopSpeaking());

// ---------- window ----------
const ZOOM = 1.2;
const barColors = () => ({ ...(nativeTheme.shouldUseDarkColors ? { color: '#191919', symbolColor: '#c4c4c4' } : { color: '#faf9f5', symbolColor: '#3d3d3a' }), height: Math.round(44 * ZOOM) - 1 }); // DESIGN.md --bg; one short of the bar, to keep its line
function createWindow() {
  win = new BrowserWindow({
    ...(hub.windowBounds.get() || { width: 1320, height: 880 }), show: !process.env.CLAUDE_MULTI_SHOT, minWidth: 760, minHeight: 480, title: 'Bobo Claude', ...(fs.existsSync(APP_ICON) ? { icon: APP_ICON } : {}),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#191919' : '#faf9f5', autoHideMenuBar: true, // DESIGN.md --bg
    ...(process.platform === 'win32' ? { titleBarStyle: 'hidden', titleBarOverlay: barColors() } : {}), // the top bar is ours (Dec 27, 2026)
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: true },
  });
  win.setMenu(null);
  win.webContents.on('did-finish-load', () => win.webContents.setZoomFactor(ZOOM)); // rows and bars the Claude app's size (Dec 27, 2026)
  if (process.platform === 'win32') { const w = win; const tint = () => { if (!w.isDestroyed()) w.setTitleBarOverlay(barColors()); }; nativeTheme.on('updated', tint); w.once('closed', () => nativeTheme.removeListener('updated', tint)); }
  win.loadFile(path.join(__dirname, 'app.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault()); // a file dropped where nothing takes it must never replace the app
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.webContents.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && i.key === 'F12') { win.webContents.toggleDevTools(); e.preventDefault(); } });
  win.webContents.on('context-menu', (_e, p) => { // text: spelling, cut, copy, paste, in our own menu too (Dec 20, 2026)
    const wc = win.webContents; const f = p.editFlags || {};
    const items = [];
    if (p.misspelledWord) p.dictionarySuggestions.slice(0, 5).forEach((s) => items.push({ label: s, click: () => wc.replaceMisspelling(s) }));
    if (items.length) items.push({ type: 'separator' });
    if (p.isEditable) {
      items.push({ label: 'Cut', icon: 'cut', accel: 'Ctrl+X', enabled: !!f.canCut, click: () => wc.cut() },
        { label: 'Copy', icon: 'copy', accel: 'Ctrl+C', enabled: !!f.canCopy, click: () => wc.copy() },
        { label: 'Paste', icon: 'paste', accel: 'Ctrl+V', enabled: !!f.canPaste, click: () => wc.paste() },
        { type: 'separator' }, { label: 'Select all', accel: 'Ctrl+A', click: () => wc.selectAll() });
    } else if (p.selectionText) items.push({ label: 'Copy', icon: 'copy', accel: 'Ctrl+C', click: () => wc.copy() });
    if (items.length) showMenu(items);
  });
  const remember = () => { if (!win.isMaximized() && !win.isMinimized()) hub.windowBounds.set(win.getBounds()); };
  win.on('resize', remember); win.on('move', remember);
  win.on('focus', () => { win.flashFrame(false); hub.focused(); }); // back at the window: fresh numbers
  win.on('close', () => { voice.stopSpeaking(); if (!gateway) hub.closing(); });
  win.on('closed', () => { win = null; menuOpen = null; });

  if (process.env.CLAUDE_MULTI_SHOT) { // test hook: run page steps, then screenshot and quit
    const [out, wait] = process.env.CLAUDE_MULTI_SHOT.split('|');
    win.webContents.on('console-message', (e, level, message) => { const lv = e.level ?? level; if (lv === 3 || lv === 'error') console.log('RENDERER-ERROR', e.message ?? message); });
    win.webContents.once('did-finish-load', () => {
      (process.env.CLAUDE_MULTI_STEPS || '').split('||').filter(Boolean)
        .forEach((js, i) => setTimeout(() => win.webContents.executeJavaScript(js).then((v) => { if (v !== undefined) console.log('STEP', i, JSON.stringify(v)); }).catch((e) => console.error('step', e.message)), 2000 + i * 2500));
      setTimeout(async () => { fs.writeFileSync(out, (await win.webContents.capturePage()).toPNG()); app.exit(0); }, Number(wait || 5000));
    });
  }
}

// ---------- host mode ----------
// An unseen process has no console: what went wrong stands in a file next to its settings, started anew when it gets long.
function hostLog(line) {
  if (!phone) return; const file = path.join(root(), 'mobile-host.log');
  try { const long = fs.existsSync(file) && fs.statSync(file).size > 1e6; fs[long ? 'writeFileSync' : 'appendFileSync'](file, `${new Date().toISOString()} ${line}\n`); } catch { /* best effort */ }
}
async function openGateway() {
  try { gateway = await require('../server/mobile').createGateway({ hub, dataDir: root(), port: phone.port, publicHost: phone.publicHost, log: hostLog }); hostLog(`listening on 127.0.0.1:${gateway.port}`); } catch (e) { hostLog('the phone gateway did not start: ' + (e && e.stack || e)); }
}
function showWindow() { if (!win) createWindow(); else { if (win.isMinimized()) win.restore(); win.focus(); } }

app.on('second-instance', (_e, _argv, _dir, data) => {
  const what = (data && data.wants) || 'window';
  if (what === 'stop') { if (phone) app.quit(); } else if (what === 'window') app.whenReady().then(showWindow);
});
app.whenReady().then(async () => {
  if (updater) {
    const look = () => updater.check().then((found) => { if (found) hub.updateStaged(found); }).catch((e) => hostLog('update check: ' + e.message)); // offline: next time
    setTimeout(look, 15000); setInterval(look, 3 * 3600e3);
  }
  hub.start(); if (wants === 'window') createWindow(); else hub.handlers.init(); // init: what a window asks for first; it may be asked again
  if (!phone) return; await openGateway();
  if (!gateway && !win) { hub.closing(); hub.shutdown(); app.exit(1); } // never a process nobody can see or reach
});
app.on('window-all-closed', () => { if (!gateway) app.quit(); });
app.on('before-quit', () => { if (!gateway) return; gateway.close(); gateway = null; if (!win) hub.closing(); }); // with a window, its own close does that
app.on('will-quit', () => hub.shutdown());
