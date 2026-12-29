// "Connect phone" (Dec 28, 2026): switch the phone's gateway on, make a pairing code, compare the six digits, and the
// steps in words. Desktop only (src/phonesetup.js). It looks again every 3 seconds, only while it is open.
(function () {
  const root = document.getElementById('phonedlg');
  if (!root) return;
  const M = () => window.multi || {};
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
  const body = root.querySelector('.rc-body');
  let tab = 'devices'; let usb = null; let installing = ''; let st = null; let code = null; let msg = ''; let tick = null; let drawn = '';

  const sec = (title, ...kids) => { const s = el('section', 'rc-sec'); s.append(el('h3', 'rc-h', title), ...kids.filter(Boolean)); return s; };
  const steps = (...lines) => { const o = el('ol', 'rc-steps'); o.append(...lines.map((t) => el('li', null, t))); return o; };

  function draw() {
    const now = JSON.stringify([tab, usb, installing, st, code && [code.code, Math.ceil((code.until - Date.now()) / 60000)], msg]);
    if (root.hidden || !st || now === drawn) return; drawn = now; // no redraw under the person's typing

    const address = el('input', 'rc-in'); address.value = body.querySelector('.rc-in')?.value ?? st.address; address.placeholder = 'my-pc.tail1234.ts.net'; address.setAttribute('aria-label', 'The address of this PC');
    const save = async (enabled) => { const r = await M().phoneSave({ enabled, address: address.value }); if (r.error) msg = r.error; else { st = r; msg = 'Saved. Restart Bobo Claude to apply it.'; } draw(); };
    const state = st.running ? `On. The phone can connect to ${st.address || 'this PC'}.` : st.enabled ? 'Switched on, but not running yet. Restart Bobo Claude.' : 'Off.';
    const restart = btn('ghost-btn', 'Restart when chats are done', () => M().restart(true));
    const row = el('div', 'rc-row'); row.append(address, btn('ghost-btn', st.enabled ? 'Save' : 'Switch on', () => save(true)), ...(st.enabled ? [btn('ghost-btn', 'Switch off', () => save(false))] : []));

    const waiting = st.pending.map((p) => {
      const b = el('div', 'rc-code'); b.append(el('span', 'rc-cmd', p.check),
        btn('ghost-btn', 'Same', async () => { st = await M().phoneConfirm(p.id); code = null; draw(); }),
        btn('ghost-btn', 'Not the same', async () => { st = await M().phoneRemove(p.id); draw(); }));
      const w = el('div', 'rc-sec'); w.append(el('p', 'rc-say', `"${p.name}" wants to connect. Does it show these six digits?`), b); return w;
    });
    const left = code && code.until > Date.now() ? Math.ceil((code.until - Date.now()) / 60000) : 0;
    const shown = left ? el('div', 'rc-code') : null; if (shown) shown.append(el('span', 'rc-cmd', code.code), el('span', 'rc-fine', `${left} min left, works once`));
    const make = btn('ghost-btn', left ? 'New code' : 'Show a pairing code', async () => { const r = await M().phoneCode(); code = { code: r.code, until: Date.now() + 10 * 60000 }; draw(); });

    const phones = st.devices.map((d) => {
      const r = el('div', 'rc-row'); r.append(el('span', 'rc-say', d.name), el('span', 'rc-fine', d.lastSeen ? 'last used ' + new Date(d.lastSeen).toLocaleDateString() : ''),
        btn('ghost-btn', 'Remove', async () => { if (!window.confirm(`Remove ${d.name}? It needs a new code to come back.`)) return; st = await M().phoneRemove(d.id); draw(); }));
      r.children[2]?.before(btn('ghost-btn', 'Rename', () => ask(d)));
      return r;
    });

    const get = btn('ghost-btn', 'Download the phone app', () => M().openExternal('https://github.com/BeanTendril/boboclaude/releases/latest'));
    const copy = btn('ghost-btn', 'Copy setup prompt', async () => { await navigator.clipboard.writeText(await M().phonePrompt()); msg = 'Copied. Paste it into your AI chat and it will walk you through the setup.'; draw(); });
    const help = el('div', 'rc-row'); help.append(get, copy);

    const tabs = el('div', 'rc-row');
    for (const [id, label] of [['devices', 'Devices'], ['setup', 'Set up']]) { const b = btn('ghost-btn ph-tab', label, () => { tab = id; msg = ''; draw(); }); b.setAttribute('aria-pressed', String(tab === id)); tabs.append(b); }

    const cable = (usb?.devices || []).map((d) => {
      const r = el('div', 'rc-row'); const old = d.old;
      r.append(el('span', 'rc-say', d.model || d.serial), el('span', 'rc-fine', d.state !== 'device' ? 'Unlock the phone and allow this PC' : d.version ? 'app ' + d.version : 'app not installed'));
      if (d.state === 'device') {
        const label = installing === d.serial ? 'Installing...' : !d.version ? 'Install' : old ? 'Update to ' + usb.latest : 'Reinstall';
        const b = btn(old ? 'upd-btn' : 'ghost-btn', label, async () => {
          if (d.version && !usb.own && !usb.push && !window.confirm('Put the released app on this phone? This PC has no Firebase key, so it will have no notifications.')) return;
          installing = d.serial; msg = ''; draw(); const res = await M().phoneInstall(d.serial); installing = ''; msg = res.error || 'Installed.'; await plugged(); });
        b.disabled = !!installing; r.append(b);
      }
      return r;
    });
    const usbSec = sec('Phones on a USB cable',
      !usb ? el('p', 'rc-fine', 'Looking...') : !usb.adb ? el('p', 'rc-say', 'This needs adb, from Google\'s Android "platform-tools". Download it, then add its folder to PATH.') : null,
      usb && !usb.adb ? btn('ghost-btn', 'Get platform-tools', () => M().openExternal('https://developer.android.com/tools/releases/platform-tools')) : null,
      ...cable,
      usb?.adb && !cable.length ? el('p', 'rc-fine', usb.error || 'None. Plug the phone in and switch on USB debugging in its developer options.') : null,
      usb?.own ? el('p', 'rc-fine', 'Installs your own phone-app.apk from the app data folder.') : null,
      btn('ghost-btn', 'Look again', () => { usb = null; draw(); plugged(); }));

    if (tab === 'devices') {
      body.replaceChildren(tabs, ...waiting, sec('Connected phones', ...(phones.length ? phones : [el('p', 'rc-fine', 'No phone is paired yet: see Set up.')])), usbSec);
    } else body.replaceChildren(
      tabs, help,
      sec('1. Give this PC an address', el('p', 'rc-say', 'The phone only talks over HTTPS. The easiest way is Tailscale: free, nothing to open on your router.'),
        steps('Install Tailscale on this PC and on the phone, and sign in to the same account on both.',
          'In the Tailscale admin page (login.tailscale.com, DNS) switch on MagicDNS and HTTPS certificates.',
          `On this PC open PowerShell and run: tailscale serve --bg ${st.port}`,
          'It prints an address that ends in .ts.net. That is the address for step 2.'),
        el('p', 'rc-fine', `With your own domain instead, point an HTTPS reverse proxy at 127.0.0.1:${st.port} (docs/android-host.md).`)),
      sec('2. Switch it on', el('p', 'rc-state', state), row, st.enabled !== st.running || msg.startsWith('Saved') ? restart : null),
      sec('3. Pair the phone', steps('Install the phone app ("Download the phone app" above) and open it.',
        'Type the address from step 2 and the code from here, then tap Connect.',
        'Compare the six digits on the two screens and press Same.'),
        st.running ? make : el('p', 'rc-fine', 'The code appears here once step 2 is running.'), st.running ? shown : null, ...waiting));
    const m = root.querySelector('.rc-msg'); m.textContent = msg; m.hidden = !msg;
  }

  // Electron has no window.prompt, so the name is typed in place
  function ask(d) {
    const name = window.tmRename; // the app's own small dialog, when it is there
    if (name) name(d.name, async (v) => { st = await M().phoneRename({ id: d.id, name: v }); drawn = ''; draw(); });
  }
  const plugged = async () => { usb = await M().phoneUsb(); draw(); };
  const look = async () => { st = await M().phoneStatus(); draw(); };
  function close() { root.hidden = true; clearInterval(tick); tick = null; code = null; }
  window.openPhone = () => { msg = ''; drawn = ''; body.replaceChildren(); root.hidden = false; usb = null; look(); plugged(); clearInterval(tick); tick = setInterval(look, 3000); };
  root.querySelector('.rc-close').onclick = close;
  root.addEventListener('mousedown', (e) => { if (e.target === root) close(); });
  // the rename box closes first
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !root.hidden && document.getElementById('modal').hidden) { e.preventDefault(); e.stopPropagation(); close(); } }, true);
})();
