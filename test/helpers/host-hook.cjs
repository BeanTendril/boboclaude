// For test/mobile-gateway-host.test.cjs (Dec 27, 2026): loaded before src/main.js in a real Electron. No window and no notification ever reaches the
// screen, and a small door on 127.0.0.1 lets the test see and close windows as a person would. Child processes inherit NODE_OPTIONS: it does
// nothing outside Electron's main process.
if (process.versions.electron && process.type === 'browser') {
  process.on('uncaughtException', (e) => { console.log('UNCAUGHT ' + (e && e.stack)); process.exit(99); }); // Electron's own answer is an error box on the screen
  process.on('unhandledRejection', (e) => console.log('REJECTED ' + (e && e.stack)));
  const Module = require('node:module'); const http = require('node:http'); const real = Module._load; let shaped = null; let E = null;
  const shape = () => {
    // the class keeps its name: Electron finds its own windows by it
    E = real.call(Module, 'electron', module, false); if (!E.BrowserWindow) return E;
    class BrowserWindow extends E.BrowserWindow { constructor(o) { super({ ...o, show: false }); } show() {} showInactive() {} focus() {} restore() {} flashFrame() {} }
    const own = { BrowserWindow, Notification: { isSupported: () => false }, dialog: { ...E.dialog, showMessageBox: async (...a) => { console.log('DIALOG ' + a[a.length - 1].message); return { response: 0 }; } } };
    return new Proxy(E, { get: (t, k) => (k in own ? own[k] : t[k]) });
  };
  Module._load = function load(id, parent, main) {
    if (id === 'electron') return shaped || (shaped = shape());
    const m = real.call(this, id, parent, main); if (id === './hub' && m.createAppHub && parent && /main\.js$/.test(parent.filename)) return { ...m, createAppHub: (o) => { console.log('HUB made'); return m.createAppHub(o); } };
    return m;
  };
  const windows = () => (E && E.BrowserWindow ? E.BrowserWindow.getAllWindows() : []);
  const DO = {
    windows: () => windows().map((w) => ({ loaded: !w.webContents.isLoading(), shown: w.isVisible() })),
    close: () => { windows().forEach((w) => w.close()); return true; },
    js: (code) => windows()[0].webContents.executeJavaScript(code),
  };
  http.createServer((q, s) => { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', async () => { let r; try { const { what, a } = JSON.parse(b); r = { v: await DO[what](a) }; } catch (e) { r = { e: String(e) }; } s.end(JSON.stringify(r)); }); })
    .listen(0, '127.0.0.1', function up() { console.log('DOOR ' + this.address().port); require('node:fs').writeFileSync(process.env.CLAUDE_MULTI_DATA + '/../door', String(this.address().port)); /* a restarted app has no output the test could read */ }).unref();
}
