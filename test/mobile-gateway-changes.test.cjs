// What changed in a chat's files, on the phone (Dec 27, 2026; docs/mobile-protocol.md, "Changes"): read only, by ids, and never a login or a key.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { makePc, uuid } = require('./helpers/mobile-rig.cjs');
async function pc(o, f) { const p = makePc(o); try { await f(p); } finally { await p.stop(); } }
function repo(c, files) { // the chat's folder as a repository with these files committed
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'core.autocrlf=false', ...a], { cwd: c.cwd, windowsHide: true, stdio: 'pipe' }); git('init', '-q', '-b', 'main');
  const put = (n, t) => { fs.mkdirSync(path.dirname(path.join(c.cwd, n)), { recursive: true }); fs.writeFileSync(path.join(c.cwd, n), t); }; for (const [n, t] of Object.entries(files)) put(n, t); git('add', '-A', '-f'); git('commit', '-q', '-m', 'first'); return { git, put };
}
const by = (r, name) => r.files.find((f) => f.path === name);

test('the list has the files with their counts, a file its old and new lines; no path of the PC, and the window hears nothing', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); const other = p.chat('other', [['a', 'b']]); const g = repo(c, { 'src/a.js': 'one\ntwo\nthree\n', 'gone.txt': 'x\n', 'old name.txt': 'same words here\nand here\n' }); repo(other, { 'b.txt': '1\n' }).put('b.txt', '2\n');
  g.put('src/a.js', 'one\n2\nthree\n'); g.put('new.txt', 'n1\nn2\n'); fs.rmSync(path.join(c.cwd, 'gone.txt')); g.git('mv', 'old name.txt', 'new name.txt'); await p.start(); const a = await p.phone(await p.pair()); const from = await p.host.do('count');
  const r = await a.call('changes', { key: c.key }); assert.equal(r.state, 'ok'); assert.equal(r.view, 'uncommitted'); assert.equal(r.branch, 'main'); assert.deepEqual(r.files.map((f) => [f.path, f.status, f.add, f.del, f.from]), [['gone.txt', 'D', 0, 1, undefined], ['new name.txt', 'R', 0, 0, 'old name.txt'], ['new.txt', 'A', 2, 0, undefined], ['src/a.js', 'M', 1, 1, undefined]]); assert.deepEqual([r.add, r.del, r.more], [3, 2, 0]);
  const f = await a.call('change-file', { key: c.key, view: 'uncommitted', id: by(r, 'src/a.js').id }); assert.deepEqual(f.hunks[0].lines, [[' ', 1, 1, 'one'], ['-', 2, null, 'two'], ['+', null, 2, '2'], [' ', 3, 3, 'three']]); assert.equal(f.path, 'src/a.js'); assert.equal(f.missing, 0);
  assert.ok(!JSON.stringify([r, f]).includes(path.basename(p.tmp)), 'no path of the PC'); assert.deepEqual(await p.host.events('changes-count', from), []); assert.deepEqual(r.files.filter((x) => 'hunks' in x), []);
  const theirs = by(await a.call('changes', { key: other.key }), 'b.txt').id; for (const id of [theirs, 'src/a.js', '../x', path.join(c.cwd, 'src', 'a.js'), '', null, {}]) assert.equal((await a.ret('change-file', { key: c.key, view: 'uncommitted', id })).e.code, 'not-found', String(id)); assert.equal((await a.ret('changes', { key: c.key, view: 'x' })).e.code, 'bad-request');
  g.git('add', '-A'); g.git('commit', '-q', '-m', 'second'); assert.deepEqual((await a.call('changes', { key: c.key })).files, []); assert.equal((await a.call('change-file', { key: c.key, view: 'uncommitted', id: by(r, 'src/a.js').id }).catch((e) => e)).code, 'not-found', 'not changed any more');
  assert.equal((await a.call('changes', { key: c.key, view: 'last' })).state, 'ok'); const b = await a.call('changes', { key: c.key, view: 'branch' }); assert.equal(b.state, 'ok');
}));

test('logins, keys, .env files and what lies outside the folder: named, never shown', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); const g = repo(c, { '.env': 'A=PRIVATE-OLD\n', 'deploy.key': 'PRIVATE-OLD\n', '.env.local': 'PRIVATE-OLD one\ntwo\nthree\n' }); g.put('.env', 'A=PRIVATE-NEW\n'); fs.rmSync(path.join(c.cwd, 'deploy.key')); g.git('mv', '.env.local', 'notes.txt'); g.put('id_rsa', 'PRIVATE-NEW\n');
  const out = path.join(p.tmp, 'outside'); fs.mkdirSync(out); fs.writeFileSync(path.join(out, 'letter.txt'), 'PRIVATE-OUT\n'); fs.symlinkSync(out, path.join(c.cwd, 'dir'), 'junction'); fs.mkdirSync(path.join(c.cwd, '.tasmeer-android')); g.put('.tasmeer-android/pw.txt', 'PRIVATE-PW\n');
  await p.start(); const a = await p.phone(await p.pair()); const r = await a.call('changes', { key: c.key }); for (const n of ['.env', 'deploy.key', 'notes.txt', 'id_rsa', '.tasmeer-android/pw.txt']) assert.equal(by(r, n).hidden, true, n);
  for (const f of r.files) { const x = await a.ret('change-file', { key: c.key, view: 'uncommitted', id: f.id }); assert.ok(!JSON.stringify(x).includes('PRIVATE'), f.path); if (f.hidden) assert.equal(x.e.code, 'not-allowed'); }
}));

test('a long change says how much is cut; no repository and no folder are said in words', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); const none = p.chat('none', [['a', 'b']]); const g = repo(c, { 'a.txt': '1\n' }); g.put('big.txt', 'line\n'.repeat(9000)); g.put('wide.txt', 'w'.repeat(50000) + '\n'); for (let i = 0; i < 450; i += 1) g.put(`many/${i}.txt`, 'x\n'); await p.start(); const a = await p.phone(await p.pair());
  const r = await a.call('changes', { key: c.key }); assert.equal(r.files.length + r.more, 452); assert.ok(r.more > 0); const big = await a.call('change-file', { key: c.key, view: 'uncommitted', id: by(r, 'big.txt').id }); assert.equal(big.hunks.reduce((n, h) => n + h.lines.length, 0) + big.missing, 9000); assert.ok(big.missing > 0);
  fs.rmSync(path.join(c.cwd, 'many'), { recursive: true }); const wide = await a.call('change-file', { key: c.key, view: 'uncommitted', id: by(await a.call('changes', { key: c.key }), 'wide.txt').id }); assert.ok(wide.hunks[0].lines[0][3].length < 5000); assert.equal(wide.cut, true);
  const n = await a.call('changes', { key: none.key }); assert.deepEqual([n.state, n.files], ['no-repo', []]); assert.ok(n.message); fs.rmSync(none.cwd, { recursive: true }); assert.equal((await a.call('changes', { key: none.key })).state, 'no-folder');
}));
