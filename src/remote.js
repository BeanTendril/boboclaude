// The Remote tab (Dec 28, 2026; docs/guests.md): this window over the chats of a PC you were invited to. The window stays as it is; only what it
// is told about chats comes from there. Between the window and the hub, in the main process: `route` takes the window's calls, `pass` the hub's events.
// Two rules keep the PCs apart: a chat from there has the key "r:<which PC>:<its key>", and on Remote a call that is not listed here is refused.
const https = require('https');
const { linkOf } = require('./guests');

const KEY = /^r:([0-9a-f]{16}):(.+)$/s; const MAX = 32 * 1024 * 1024; const BODY_MAX = 15 * 1024;
const NO = 'That does not work in somebody else\'s project.';
// calls about the app itself: they go on to this PC's hub, on either tab
const LOCAL = new Set(['commands', 'reach-status', 'telegram-token', 'telegram-link', 'telegram-unlink', 'telegram-forget', 'telegram-test', 'keybindings', 'keybindings-open', 'menu-pick', 'settings-menu', 'checkpoint-mode',
  'notes', 'notes-set', 'remember-list', 'remember-answer', 'learn-settings', 'learn-auto', 'schedules', 'recipes', 'unattended', 'unattended-set', 'key-providers', 'key-models', 'restart',
  'open-external', 'pony-board', 'browsers', 'browser-connect', 'browser-allow', 'browser-ask-sites', 'browser-forget-site']);
const ORGANISE = new Set(['theme', 'read-aloud', 'chrome', 'compact-list', 'folder-names', 'keep-awake', 'auto-cli', 'side', 'sidechat']);
const ACT = new Set(['keep-awake', 'auto-cli', 'compact-list', 'folder-names', 'schedules', 'unattended', 'reach', 'phone', 'share']);
// what the window asks by itself for the open chat: no words about it
const QUIET = new Set(['checkpoints', 'agent-liveness', 'pony-band', 'folder-branch', 'term-buffer', 'changes', 'set-collapsed', 'projects', 'show-chat', 'continue-at-reset']);
const HIDDEN = new Set(['accounts', 'view', 'select', 'sessions', 'append', 'prepend', 'sides', 'side-view', 'side-append', 'side-gone', 'projects', 'project-show', 'collapsed', 'undo-toast', 'select-mode', 'term-show', 'changes-count', 'checkpoints', 'review', 'pr-watch']);

// One call to the other PC. Its answer is somebody else's data: only JSON, no redirects, and not without end.
function overHttps(origin, cookie, body) {
  return new Promise((ok, no) => {
    const q = https.request(origin + '/m/g/api', { method: 'POST', timeout: 20000, headers: { Origin: origin, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), ...(cookie ? { Cookie: cookie } : {}) } }, (r) => {
      const b = []; let n = 0; r.on('data', (d) => { n += d.length; if (n > MAX) q.destroy(new Error('too much')); else b.push(d); }); r.on('error', no);
      r.on('end', () => { let json = null; try { json = JSON.parse(Buffer.concat(b).toString('utf8')); } catch { /* a proxy's own page */ } ok({ status: r.statusCode, json, cookie: String(r.headers['set-cookie'] || '') }); });
    });
    q.on('timeout', () => q.destroy(new Error('timeout'))); q.on('error', no); q.end(body);
  });
}

const HOST = [{ id: 'host', engine: 'claude', label: 'Host', signedIn: true, usage: null, models: { default: '', options: [] } }]; // until the host says which accounts it has (1.4.7 did not)
const PICKS = ['accountId', 'model', 'effort', 'mode'];
// emit: to the window; menu: a right-click menu; store: src/guests.js; back: show this PC's chats again
function create({ emit, menu = () => {}, store, back, post = overHttps, every = 1000 }) {
  let on = null; let state = ''; let turn = 0; let timer = 0; let cur = ''; let have = null; let rev = ''; let todoRev = ''; let org = {}; let project = ''; let prefs = null; let accRev = ''; let accounts = HOST; let base = {}; let picked = {}; let here = 'new'; // here: the chat of this PC that was open
  const str = (x, n = 300) => (typeof x === 'string' ? x.slice(0, n) : ''); const list = (x) => (Array.isArray(x) ? x.filter((i) => i && typeof i === 'object' && !Array.isArray(i)) : []);
  const wrap = (k) => `r:${on.id}:${k}`; const theirs = (k) => { const m = KEY.exec(String(k)); return m && on && m[1] === on.id ? m[2] : ''; };
  const status = () => ({ on: on ? on.id : '', state, list: store().joined().map((j) => ({ id: j.id, name: str(j.project, 60) || new URL(j.origin).host, host: new URL(j.origin).host })) });
  const tell = (toast) => emit('remote', { ...status(), ...(toast ? { toast } : {}) });
  const is = (s) => { if (state !== s) { state = s; tell(); } };
  // pins are the guest's own (Dec 28, 2026): kept here with the host's address, by the host's keys
  const pins = () => (on.pins || []).map(wrap); const cleanOrg = () => ({ ...org, meta: Object.fromEntries(pins().map((k) => [k, { pin: true }])), folders: [], pinOrder: pins(), listOrder: null });
  function pin(key, want, index) { const k = theirs(key); if (!k || k === '-') return null; const l = (on.pins || []).filter((x) => x !== k); if (want) l.splice(Number.isInteger(index) ? index : l.length, 0, k); on = { ...on, pins: l.slice(-200) }; store().joinedAdd(on); emit('org', cleanOrg()); return true; }
  const prefsOf = (key, p) => ({ key, accountId: accounts.some((x) => x.id === p.accountId) ? p.accountId : accounts[0].id, mode: ['ask', 'edit', 'full'].includes(p.mode) ? p.mode : 'full', model: str(p.model, 100), effort: str(p.effort, 20), browsers: false });
  const newPrefs = () => emit('chat-prefs', prefsOf('new', { ...base, ...picked }));
  const blank = (text) => emit('view', { key: text ? wrap('-') : 'new', engine: 'claude', cwd: project, title: text ? project || 'Remote' : 'New chat', items: text ? [{ role: 'note', text }] : [], more: false });
  const empty = (text) => { cur = ''; have = null; rev = ''; emit('sessions', []); blank(text); };
  async function ask(m, a) { // -> the answer, or { error }
    const body = JSON.stringify({ m, a }); if (Buffer.byteLength(body) > BODY_MAX) return { error: 'That is too long for somebody else\'s project.' };
    try { const r = await post(on.origin, `tmg=${on.id}.${on.key}`, body); return r.json && typeof r.json === 'object' ? { ...r.json, status: r.status } : { status: r.status, error: 'The other PC does not answer.' }; } catch { return { status: 0, error: 'The other PC cannot be reached now. It has to be on.' }; }
  }

  async function look() {
    clearTimeout(timer); const mine = ++turn; const key = cur;
    const r = await ask('app', { key, rev, accRev, ...(have ? { gen: have.gen, hi: have.hi } : {}) }); if (mine !== turn || !on) return; // the tab or the chat was changed meanwhile
    if (r.status === 401) { if (state !== 'ended') empty('You cannot come in any more: the time is over, or the host took you off the list. The host can give you more time.'); is('ended'); } else if (r.waiting) { if (state !== 'waiting') blank('Waiting for the host to let you in...'); is('waiting'); } else if (r.status === 404) { if (state !== 'old') blank('The other PC needs the newest Bobo Claude first.'); is('old'); } else if (r.error || !r.rev) is('offline'); else { const fresh = state !== 'ok' && state !== 'offline'; take(r, key); if (fresh && !key) blank(''); is('ok'); }
    timer = setTimeout(look, state === 'ok' || state === 'waiting' ? every : every * 5);
  }
  function take(r, key) {
    if (Array.isArray(r.accounts)) {
      accRev = str(r.accRev); const l = list(r.accounts).filter((x) => x.id && typeof x.id === 'string').map((x) => { const m = x.models && typeof x.models === 'object' ? x.models : {}; const u = x.usage && typeof x.usage === 'object' ? x.usage : null; return { id: str(x.id, 80), engine: x.engine === 'codex' ? 'codex' : 'claude', label: str(x.label, 60) || 'Host', signedIn: true, usage: u && { at: Number(u.at) || 0, failedAt: Number(u.failedAt) || 0, windows: list(u.windows) }, models: { ...m, default: str(m.default, 100), options: list(m.options) } }; });
      accounts = l.length ? l : HOST; emit('accounts', { accounts });
    }
    if (r.draft && typeof r.draft === 'object') { base = r.draft; if (!key) newPrefs(); }
    if (key && !r.open && Array.isArray(r.rows)) { cur = ''; have = null; blank(''); } // the host shares another folder now
    if (Array.isArray(r.rows)) {
      if (str(r.project) && r.project !== on.project) { on = { ...on, project: str(r.project, 60) }; store().joinedAdd(on); } project = str(r.project, 60); rev = str(r.rev);
      emit('sessions', list(r.rows).filter((x) => x.key && typeof x.key === 'string').map((x) => ({ key: wrap(x.key), engine: x.engine === 'mixed' ? 'mixed' : 'claude', title: str(x.title) || 'Chat', cwd: str(x.cwd), updated: Number(x.updated) || 0, running: !!x.running, active: !!x.active, ...(x.waiting ? { waiting: true } : {}), asking: !!x.asking, askKind: str(x.askKind, 20), limited: !!x.limited, done: false, agents: Number(x.agents) || 0 })));
    }
    const o = r.open; if (!key || !o || o.key !== key) return; const k = wrap(key); const first = !have || have.gen !== o.gen;
    if (first && !Array.isArray(r.rows)) { have = null; rev = ''; return; } // the chat was taken back: at the next look all of it comes
    if (Array.isArray(r.rows)) {
      prefs = prefsOf(k, r.prefs || {}); emit('chat-prefs', prefs);
    }
    if (first) emit('view', { key: k, engine: key.startsWith('mixed:') ? 'mixed' : 'claude', cwd: project, title: str((list(r.rows).find((x) => x.key === key) || {}).title), items: list(o.items), more: !!o.more }); else if (list(o.items).length) emit('append', { key: k, items: list(o.items) });
    have = { gen: str(o.gen, 40), hi: Number(o.hi) || 0, low: first ? Number(o.low) || 0 : have.low };
    if (Array.isArray(r.rows)) {
      emit('live', { key: k, live: r.live && typeof r.live === 'object' ? { ...r.live, account: str(r.live.account, 60) || 'Host', running: Array.isArray(r.live.running) ? r.live.running : [], said: list(r.live.said) } : null });
      emit('queue', { key: k, items: list(r.queue).map((q) => ({ id: str(q.id, 80), text: str(q.text, 20000), by: 'you', from: null, at: Number(q.at) || 0, note: '' })) });
      if (r.todoRev !== todoRev) { todoRev = r.todoRev; emit('todo', { key: k }); }
    }
  }

  function enter(id) {
    const j = store().joined().find((x) => x.id === id); if (!j) return status(); clearTimeout(timer); turn += 1; on = j; project = str(j.project, 60); state = 'opening'; accRev = ''; accounts = HOST; base = {}; picked = {}; tell(); // first: the window draws what follows as somebody else's
    emit('org', cleanOrg()); emit('accounts', { accounts }); emit('collapsed', {}); emit('projects', []); emit('sides', []); empty('Opening...'); look(); return status();
  }
  function leave() { if (!on) return status(); clearTimeout(timer); turn += 1; on = null; state = ''; cur = ''; have = null; tell(); back(here); return status(); }
  async function join(text, name) {
    const l = linkOf(text); if (!l) return { error: 'That is not an invite link. It looks like https://their-pc.example.com/m/g/#...' };
    let r; try { r = await post(l.origin, '', JSON.stringify({ m: 'join', a: { token: l.token, name: str(name, 60) } })); } catch { return { error: 'The other PC cannot be reached now. It has to be on.' }; }
    const c = /tmg=([0-9a-f]{16})\.([\w-]{43})/.exec(r.cookie); if (r.status !== 200 || !c) return { error: str(r.json && r.json.error) || 'The other PC did not take the link.' };
    store().joinedAdd({ id: c[1], key: c[2], origin: l.origin, project: '' }); return enter(c[1]);
  }
  const forget = (id) => { if (on && on.id === id) leave(); store().joinedRemove(id); tell(); return status(); };

  const refuse = (name) => { if (!QUIET.has(name)) tell(NO); return name === 'send' || name === 'send-now' ? 'refused' : name.startsWith('changes') ? { ok: false, state: 'error', message: NO, error: NO } : /^(term|project|review|pr)-|^chat-|^recipe-|^schedule-/.test(name) && name !== 'chat-menu' && name !== 'term-buffer' ? { error: NO } : null; };
  const say = (r) => { if (r.error) tell(str(r.error)); return r; };
  const CALLS = {
    open(key) { turn += 1; clearTimeout(timer); have = null; rev = ''; todoRev = ''; cur = theirs(key); if (cur === '-') cur = ''; if (!cur && state === 'ok') blank(''); look(); },
    async more() { const k = cur; const h = have; if (!h) return; const r = await ask('older', { key: k, gen: h.gen, low: h.low }); if (!on || cur !== k || have !== h && have.gen !== h.gen) return; if (r.error || r.again) { have = null; rev = ''; look(); return; } have = { ...have, low: Number(r.low) || 0 }; emit('prepend', { key: wrap(k), items: list(r.items), more: !!r.more }); },
    async send(key, text, files) {
      if (files && files.length) { tell('Files cannot be sent to somebody else\'s project yet. Your message is back in the box.'); return 'refused'; }
      const k = theirs(key); if (!k && key !== 'new' || k === '-' || state !== 'ok') { tell(state === 'ok' ? NO : 'You are not connected to the other PC now.'); return 'refused'; }
      const id = on.id; const r = say(k ? await ask('send', { key: k, text }) : await ask('start', { text, pick: picked })); if (r.error) return 'refused';
      if (on && on.id === id) { if (!k && typeof r.key === 'string') { if (!cur) emit('select', wrap(r.key)); } else look(); } return 'sent';
    },
    // account, model, effort and mode of the host's chat; of a new one they go along with its first message
    async 'set-prefs'(key, patch) {
      const p = Object.fromEntries(Object.entries(patch || {}).filter(([k]) => PICKS.includes(k))); if (!Object.keys(p).length) { tell(NO); return false; }
      if (key === 'new') { picked = { ...picked, ...(p.accountId ? { model: '', effort: '' } : {}), ...p }; newPrefs(); return true; }
      const k = theirs(key); if (!k || k === '-') return false; const r = say(await ask('set', { key: k, patch: p })); if (!on) return false; if (r.error && prefs && prefs.key === key) emit('chat-prefs', { ...prefs }); else look(); return !r.error;
    },
    'refresh-usage'() { emit('usage-done'); look(); }, // the host asks for its numbers itself, every few minutes
    'chat-menu'(key) { const k = theirs(key); if (!k || k === '-') return; const has = (on.pins || []).includes(k); menu([{ label: 'Open', icon: 'open', click: () => emit('select', key) }, { label: has ? 'Unpin' : 'Pin to top', icon: 'pin', click: () => { if (on) pin(key, !has); } }]); },
    async stop(key) { const k = theirs(key); if (k) { say(await ask('stop', { key: k })); if (on) look(); } },
    async 'todo-get'(key) { const k = theirs(key); const r = k && k !== '-' ? await ask('todo-list', { key: k }) : {}; return { mode: r.mode === 'agents' ? 'agents' : 'one', items: list(r.items).map((x) => ({ id: str(x.id, 40), text: str(x.text, 2000), prompt: str(x.prompt, 8000), on: !!x.on, ...(x.by ? { by: str(x.by, 40) } : {}) })) }; },
    async 'todo-save'(key, l, seen) { const k = theirs(key); return !!k && !say(await ask('todo', { key: k, op: 'save', list: l, seen: seen || [] })).error; },
    'todo-prompt': (_key, text) => ({ prompt: str(text, 2000) }), // nothing runs on this PC: it goes as it is written
    async 'todo-run'(key) { const k = theirs(key); if (!k) return { error: NO }; const r = await ask('todo', { key: k, op: 'run' }); if (on) look(); return r.error ? { error: str(r.error) } : {}; },
  };
  CALLS['send-now'] = CALLS.send;

  return {
    status, enter, leave, join, forget, active: () => !!on,
    // a call of the window: fn is the hub's own, args begin with the event
    route(name, fn, args) {
      const a = args.slice(1);
      if (!on && name === 'open' && !KEY.test(String(a[0]))) here = a[0];
      if (!on) return KEY.test(typeof a[0] === 'string' ? a[0] : '') && name !== 'open-external' ? refuse('checkpoints') : fn(...args);
      if (name === 'init') { clearTimeout(timer); turn += 1; on = null; state = ''; return fn(...args); } // the window was loaded again: it starts on this PC
      if (Object.prototype.hasOwnProperty.call(CALLS, name)) return CALLS[name](...a);
      if (LOCAL.has(name) || (name === 'organise' && ORGANISE.has((a[0] || {}).kind)) || (name === 'act' && ACT.has(a[0]))) return fn(...args);
      if (name === 'act' && a[0] === 'pin') return pin(a[1], !(on.pins || []).includes(theirs(a[1])));
      if (name === 'organise' && a[0]) { const o = a[0]; if (o.kind === 'pin') return pin(o.key, o.on, o.index); if (o.kind === 'move' && (o.to === 'pinned' || o.to === 'project')) return pin(o.key, o.to === 'pinned', o.index); }
      if (name === 'pick-folder') { tell('Only the host can change the folder.'); return {}; }
      return refuse(name);
    },
    // an event of this PC's hub -> what the window hears of it now, or null
    pass(ch, d) {
      if (ch === 'org') org = d || {};
      if (!on) return { d }; if (ch === 'org') return { d: cleanOrg() };
      return HIDDEN.has(ch) || (d && d.key === 'new' && ch !== 'ask') ? null : { d };
    },
  };
}
module.exports = { create };
