// The files of a chat, for the phone (Dec 27, 2026; src/mobile/files.js): an id finds a file again only in its own chat, and no trick with a path gets a login out.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const F = require('../src/mobile/files');
const items = require('../src/mobile/items');

const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'tm-itemsfiles-'))); test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const WIN = process.platform === 'win32'; const dataDir = path.join(dir, 'data'); fs.mkdirSync(path.join(dataDir, 'attachments'), { recursive: true });
const put = (rel, text = 'hello') => { const p = path.join(dir, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
const files = F.create({ secret: 'a made-up secret for the tests', dataDir }); const K = 'claude:one';
const shown = (...paths) => [{ role: 'files', files: paths, caption: 'Here', ts: '2026-12-20T10:00:00Z' }]; const get = (p, raw = shown(p)) => files.resolve(K, files.idOf(K, p), raw);

test('a shown file and an attached one are found again; the path is in no answer', () => {
  const a = put('out/report.pdf', '%PDF'); const b = put('data/attachments/1766000000000-0123456789ab-my_photo.png'); const raw = [...shown(a), { role: 'user', text: 'look', attached: { text: 'look', paths: [b] } }];
  const words = { role: 'user', text: `look\n\nAttached file (open from these paths):\n- ${a}` }; assert.equal(files.resolve(K, files.idOf(K, a), [words]), null, 'a path in the words is no file: a phone can write any');
  assert.deepEqual(files.refOf(K, a), { id: files.idOf(K, a), name: 'report.pdf', mime: 'application/pdf', size: 4, kind: 'pdf' }); assert.equal(get(a, raw).path, a);
  assert.equal(get(b, raw).ref.name, 'my_photo.png'); assert.equal(get(b, raw).ref.kind, 'image'); assert.ok(!JSON.stringify([files.refOf(K, a), files.artifacts(K, 'T', raw)]).includes('tm-itemsfiles'));
});

test('an id belongs to one chat, one secret and one file; a chat that did not show the file does not give it', () => {
  const a = put('a.txt'); const id = files.idOf(K, a); assert.notEqual(files.idOf('claude:two', a), id); assert.notEqual(F.create({ secret: 'another secret for the tests' }).idOf(K, a), id);
  assert.equal(files.resolve('claude:two', id, shown(a)), null); assert.equal(files.resolve(K, id, shown(put('b.txt'))), null); assert.equal(files.resolve(K, id, []), null); assert.equal(files.resolve(K, a, shown(a)), null, 'a path is no id'); assert.throws(() => F.create({ secret: '' }));
  assert.equal(files.resolve(K, id, [{ role: 'assistant', text: a }, { role: 'tool', detail: a }]), null, 'a path that was only spoken of');
});

test('gone, a folder, too large: not served, and said', () => {
  const gone = path.join(dir, 'gone.txt'); assert.equal(files.refOf(K, gone).missing, true); assert.equal(get(gone), null); assert.equal(get(dir), null);
  const big = put('big.bin', ''); fs.truncateSync(big, F.MAX_BYTES + 1); assert.equal(get(big), null); assert.equal(files.refOf(K, big).size, F.MAX_BYTES + 1); fs.truncateSync(big, F.MAX_BYTES); assert.ok(get(big));
});

test('logins, keys and the app\'s own records are never served', () => {
  for (const n of ['.credentials.json', 'auth.json', 'AUTH.JSON', 'devices.json', 'prefs.json', 'prefs.json.tmp', 'mobile-ids.json', 'mobile-host.json', '.env', '.env.local', 'id_ed25519', 'release.jks', 'server.key', '.ssh/config', '.claude.json', 'data/usage.log', 'data/accounts/x/projects/y.txt', 'data/attachments/deeper/a.txt']) { const p = put(n); assert.equal(get(p), null, n); assert.equal(files.refOf(K, p).missing, true, n); assert.equal(files.refOf(K, p).size, 0, n); }
  for (const n of ['.env.example', 'project/.claude/worktrees/w/out.json', 'author.json', 'keys.md']) assert.ok(get(put(n)), n);
  const home = path.join(dir, 'home'); for (const n of ['.claude/history.jsonl', '.claude/settings.json', '.codex/config.toml', '.codex/state_5.sqlite-wal', '.gemini/oauth_creds.json', '.gemini/antigravity/conversations/a.db']) assert.equal(F.secret(path.join(home, n), { home }), true, n); assert.equal(F.secret(path.join(home, '.claude', 'plans', 'a.md'), { home }), false);
});

test('a link is what it leads to', (t) => {
  const secret = put('login/auth.json'); const ok = put('real/ok.txt'); fs.symlinkSync(path.join(dir, 'login'), path.join(dir, 'folder'), 'junction'); fs.symlinkSync(path.join(dir, 'real'), path.join(dir, 'fine'), 'junction');
  assert.equal(get(path.join(dir, 'folder', 'auth.json')), null); assert.equal(get(path.join(dir, 'fine', 'ok.txt')).path, ok);
  fs.symlinkSync(dataDir, path.join(dir, 'harmless'), 'junction'); put('data/usage.txt'); assert.equal(get(path.join(dir, 'harmless', 'usage.txt')), null);
  fs.symlinkSync(path.join(dir, 'loop2'), path.join(dir, 'loop1'), 'junction'); fs.symlinkSync(path.join(dir, 'loop1'), path.join(dir, 'loop2'), 'junction'); assert.equal(get(path.join(dir, 'loop1', 'a.txt')), null);
  try { fs.symlinkSync(secret, path.join(dir, 'notes.txt'), 'file'); fs.symlinkSync(WIN ? '\\\\127.0.0.1\\nowhere\\a.txt' : '/dev/zero', path.join(dir, 'net.txt'), 'file'); } catch (e) { t.diagnostic('no links to files here: ' + e.code); return; }
  assert.equal(get(path.join(dir, 'notes.txt')), null); assert.equal(get(path.join(dir, 'net.txt')), null);
});

test('a link to another computer is looked at, not followed', () => {
  const p = put('link.txt'); const keep = { l: fs.lstatSync, r: fs.readlinkSync, n: fs.realpathSync.native, s: fs.statSync }; const after = [];
  fs.lstatSync = (x) => { if (/^\\\\|^\/proc/.test(x)) after.push(x); return x === p ? { isSymbolicLink: () => true } : keep.l(x); }; fs.readlinkSync = () => (WIN ? '\\\\server\\share\\a.txt' : '/proc/self/environ'); fs.realpathSync.native = (x) => { after.push(x); return keep.n(x); }; fs.statSync = (x) => { after.push(x); return keep.s(x); };
  try { assert.equal(F.real(p), null); assert.deepEqual(after, []); } finally { fs.lstatSync = keep.l; fs.readlinkSync = keep.r; fs.realpathSync.native = keep.n; fs.statSync = keep.s; }
});

test('path tricks are refused as words, before anything on the disk is asked', () => {
  const bad = ['', 'a.txt', '..\\a.txt', 'C:a.txt', '\\\\server\\share\\a.txt', '//server/share/a.txt', '\\\\?\\C:\\a.txt', '\\\\.\\C:\\a.txt', '\\??\\C:\\a.txt', '\\a.txt', 'C:\\a.txt:hidden', 'C:\\a.txt::$DATA', 'C:\\NUL', 'C:\\x\\com1.txt', 'C:\\x\\LPT\u00b9', 'C:\\x\\aux .txt', 'C:\\x\\auth.json.', 'C:\\x\\auth.json ', 'C:\\x.\\a.txt', 'C:\\x\\a\u0000.txt', 'C:\\x\\*.txt', 'file:///C:/a.txt', 'C:\\' + 'a'.repeat(5000), null, 5, {}];
  for (const p of bad) assert.equal(F.plain(p, true), '', String(p).slice(0, 40)); assert.equal(F.plain('c:/x/../y/a b.txt', true), 'c:\\y\\a b.txt'); assert.equal(F.plain('C:\\x\\console.txt', true), 'C:\\x\\console.txt');
  for (const p of ['a.txt', '//server/a', '/proc/self/environ', '/x/../proc/1/mem', '/dev/zero']) assert.equal(F.plain(p, false), '', p); assert.equal(F.plain('/a/../b.txt', false), '/b.txt');
  const asked = []; const keep = {}; for (const f of ['lstatSync', 'statSync', 'openSync', 'readFileSync', 'readlinkSync']) { keep[f] = fs[f]; fs[f] = (p, ...r) => { asked.push(p); return keep[f](p, ...r); }; }
  try { for (const p of ['\\\\server\\share\\a.tmviz.json', '//server/share/b.png']) { assert.equal(files.refOf(K, p).missing, true); assert.equal(get(p), null); items.fromHistory(shown(p), { fileId: (x) => files.refOf(K, x) }); items.fromHistory(shown(p), { fileId: () => ({ id: 'x', name: 'x' }) }); files.artifacts(K, 'T', shown(p)); } } finally { Object.assign(fs, keep); }
  assert.deepEqual(asked, []);
});

test('Windows: a second stream, a short name and another spelling do not get past the names', { skip: !WIN }, () => {
  const p = put('w/auth.json'); for (const x of [p + ':x', p + '::$DATA', p + '.', p + ' ', p.toUpperCase(), p.replace(/\\/g, '/'), '\\\\?\\' + p, '\\\\localhost\\' + p.replace(':', '$')]) assert.equal(get(x), null, x);
  const long = put('w/.credentials.json'); for (let n = 1; n < 5; n += 1) for (const s of ['CREDEN', 'AUTH']) assert.equal(get(path.join(path.dirname(long), `${s}~${n}.JSO`)), null);
  const ok = put('w/Fine.txt'); assert.equal(files.idOf(K, ok), files.idOf(K, ok.toUpperCase().replace(/\\/g, '/')), 'one file, one id'); assert.equal(get(ok.toLowerCase()).path, ok);
});

test('names that try to look like others, and what a file is', () => {
  assert.equal(files.refOf(K, path.join(dir, 'photo\u202egnp.exe')).name, 'photognp.exe'); const kind = (n) => files.refOf(K, path.join(dir, n)).kind;
  assert.deepEqual(['a.png', 'a.SVG', 'a.html', 'a.tmviz.json', 'a.json', 'a.md', 'a.apk', 'a', 'a.kt'].map(kind), ['image', 'svg', 'html', 'visual', 'text', 'text', 'other', 'other', 'text']);
});

test('artifacts: each file once, newest first, with what its chart or caption says; a chart in the chat, beside other files', () => {
  const viz = put('t.tmviz.json', fs.readFileSync(path.join(__dirname, 'fixtures', 'tmviz', 'flow.tmviz.json'), 'utf8')); const broken = put('bad.tmviz.json', '{"tmviz":1,"summary":"Half a chart","chart":{}}'); const a = put('n.txt');
  const raw = [{ role: 'files', id: 'c1', files: [a, viz, broken], caption: 'Three', ts: '2026-12-20T10:00:00Z' }, { role: 'files', id: 'c2', files: [a], caption: 'Again', ts: '2026-12-20T11:00:00Z' }];
  const list = files.artifacts(K, 'The chat', raw); assert.deepEqual(list.map((x) => [x.title, x.summary, x.chatTitle]), [['n.txt', 'Again', 'The chat'], ['bad.tmviz.json', 'Half a chart', 'The chat'], ['How a release goes out', 'A change is tested, then a person looks at it; only a yes publishes it.', 'The chat']]);
  const got = items.fromHistory(raw, { key: K, fileId: (p) => files.refOf(K, p) }); assert.deepEqual(got.map((x) => [x.id, x.type]), [['f:c1', 'files'], ['f:c1:v0', 'visual'], ['f:c1:v1', 'visual'], ['f:c2', 'files']]);
  assert.equal(got[1].visual.flow.nodes.length, 5); assert.equal(got[1].file.kind, 'visual'); assert.equal(got[2].visual, null); assert.equal(got[2].summary, 'Half a chart'); fs.unlinkSync(viz);
  const later = items.fromHistory(raw, { key: K, fileId: (p) => files.refOf(K, p) })[1]; assert.equal(later.visual, null); assert.equal(later.file.missing, true); assert.equal(later.summary, 'Three');
});

test('backups and renamed copies of a login, and what Claude Code and Codex keep for themselves, are secrets too', () => {
  const home = path.join(dir, 'me'); const no = ['.claude.json.backup', '.claude.json.backup.1766000000000', '.credentials.json.backup', '.credentials.old.json', 'Login Data', 'cookies.sqlite', 'byok-key', '.claude/debug/x.txt', '.claude/shell-snapshots/a.sh', '.claude/file-history/a@v1', '.claude/paste-cache/x.txt', '.codex/log/tui.log', '.tasmeer-android/a.txt'];
  for (const n of no) assert.equal(F.secret(path.join(home, ...n.split('/')), { home }), true, n); for (const n of ['.claude/plans/a.md', 'work/.claude/worktrees/x/a.txt', 'work/a.txt', '.env.example']) assert.equal(F.secret(path.join(home, ...n.split('/')), { home }), false, n);
});
