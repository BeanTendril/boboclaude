// What a phone sees before it says yes (Dec 27, 2026; docs/mobile-protocol.md, "Ask"): all of it, or how much is missing. Nobody may allow a command
// whose end they never saw. And what the chat list tells of an ask.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makePc, until, uuid } = require('./helpers/mobile-rig.cjs');
async function pc(o, f) { const p = makePc(o); try { await f(p); } finally { await p.stop(); } }
// asks like Claude Code does and gives what the phone gets; the ask is answered at the end, so that the next one can come
async function asked(a, key, tool_name, input) {
  const n = a.msgs.length; await a.call('send', { clientId: uuid(), key, text: `[PERM=${JSON.stringify({ tool_name, input })}]` }); const { ask } = (await a.wait('live', (d) => d.live && d.live.ask, 10000, n)).live;
  const list = (await a.call('chats', {})).chats.find((x) => x.key === key); await a.call('answer', { key, askId: ask.id, decision: 'deny' }); await until(async () => (await a.call('chats', {})).chats.find((x) => x.key === key).state === 'idle', 10000, 'the end'); return { ...ask, list };
}
const plain = (h) => h.lines.map((l) => l.join('|'));

test('a command comes whole, with everything else the tool is given; over the limit it says how much is missing; hidden characters are shown', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const a = await p.phone(await p.pair()); await a.call('chat-open', { key: c.key }); const long = 'echo ' + 'x'.repeat(900) + ' && rm -rf /';
  let k = await asked(a, c.key, 'Bash', { command: long, description: 'Say hello', timeout: 600000, dangerouslyDisableSandbox: true }); assert.equal(k.full.command, long); assert.equal(k.detail, long, 'the app that is out there shows only this one'); assert.equal(k.missing, undefined);
  assert.deepEqual(k.full.fields, [{ name: 'description', value: 'Say hello' }, { name: 'timeout', value: '600000' }, { name: 'dangerouslyDisableSandbox', value: 'true' }]);
  k = await asked(a, c.key, 'Bash', { command: 'y'.repeat(70000), run_in_background: true }); assert.equal(k.full.command.length, 60000); assert.equal(k.missing, 10004); assert.match(k.detail, /10000 more characters/); assert.equal(k.full.fields[0].name, 'run_in_background', 'what is cut is still named');
  k = await asked(a, c.key, 'Bash', { command: 'echo a\u202eb\r\u200b\u0007 c\n\td' }); assert.equal(k.full.command, 'echo a<U+202E>b<U+000D><U+200B><U+0007> c\n\td'); assert.equal(k.detail, k.full.command);
  k = await asked(a, c.key, 'mcp__mail__send', { to: 'a@example.com', body: { text: 'z'.repeat(500) } }); assert.deepEqual(k.full.fields.map((f) => f.name), ['to', 'body']); assert.ok(k.full.fields[1].value.includes('z'.repeat(500)));
}));

test('an edit and a new file: which file, and the old and the new lines; a file outside the chat\'s folder with its whole path', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); const f = path.join(c.cwd, 'src', 'a.js'); fs.mkdirSync(path.dirname(f)); fs.writeFileSync(f, 'one\r\ntwo = 2;\r\nthree\r\nfour\r\n'); await p.start(); const a = await p.phone(await p.pair()); await a.call('chat-open', { key: c.key });
  let k = await asked(a, c.key, 'Edit', { file_path: f, old_string: '= 2;\nthree', new_string: '= 22;\nand\nthree', replace_all: true }); assert.deepEqual(k.full.file, { path: 'src/a.js', inside: true, exists: true }); assert.equal(k.detail, 'src/a.js');
  assert.deepEqual(plain(k.full.hunks[0]), ['-|2||two = 2;', '+||2|two = 22;', '+||3|and', ' |3|4|three']); assert.deepEqual(k.full.fields, [{ name: 'replace_all', value: 'true' }]);
  k = await asked(a, c.key, 'Write', { file_path: path.join(c.cwd, 'new.txt'), content: 'a\nb' }); assert.deepEqual(k.full.file, { path: 'new.txt', inside: true, exists: false }); assert.deepEqual(plain(k.full.hunks[0]), ['+||1|a', '+||2|b']);
  k = await asked(a, c.key, 'Write', { file_path: f, content: 'one\nnew\n' }); assert.equal(k.full.file.exists, true, 'it replaces a file'); assert.deepEqual(plain(k.full.hunks[0]).slice(0, 5), [' |1|1|one', '-|2||two = 2;', '-|3||three', '-|4||four', '+||2|new']);
  const out = path.join(fs.realpathSync.native(p.tmp), 'elsewhere', 'x.txt'); for (const way of [out, path.join(c.cwd, 'src') + '\\..\\..\\..\\elsewhere\\x.txt'.replace(/\\/g, path.sep)]) { k = await asked(a, c.key, 'Write', { file_path: way, content: 'a' }); assert.deepEqual([k.full.file.path, k.full.file.inside], [out, false], way); }
  fs.mkdirSync(path.dirname(out)); fs.symlinkSync(path.dirname(out), path.join(c.cwd, 'nice'), 'junction'); k = await asked(a, c.key, 'Write', { file_path: path.join(c.cwd, 'nice', 'x.txt'), content: 'a' }); assert.deepEqual([k.full.file.path, k.full.file.inside], [out, false], 'a link that leads out');
  const env = path.join(c.cwd, '.env'); fs.writeFileSync(env, 'KEY=PRIVATE\n'); k = await asked(a, c.key, 'Write', { file_path: env, content: 'KEY=2' }); assert.ok(!JSON.stringify(k).includes('PRIVATE')); assert.equal(k.full.file.hidden, true, 'and it says that the old lines are not shown');
  k = await asked(a, c.key, 'Write', { file_path: f, content: 'line\n'.repeat(20000) }); assert.ok(k.missing > 30000); k = await asked(a, c.key, 'MultiEdit', { file_path: f, edits: [{ old_string: 'one', new_string: '1' }, { old_string: 'four', new_string: '4' }] }); assert.deepEqual(k.full.hunks.map((h) => plain(h)), [['-|1||one', '+||1|1'], ['-|4||four', '+||4|4']]);
}));

test('the chat list says what a chat asks: a short question with its choices, all else only that it needs a look', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); await p.start(); const a = await p.phone(await p.pair()); await a.call('sync', {}); const q = (question, options, more = {}) => ({ questions: [{ question, header: 'H', multiSelect: false, options: options.map((label) => ({ label, description: 'd' })), ...more }] });
  const inList = async (text) => { const n = a.msgs.length; await a.call('send', { clientId: uuid(), key: c.key, text }); const { ask } = (await a.wait('chats', (d) => d.upsert.some((x) => x.ask), 10000, n)).upsert.find((x) => x.ask); return ask; };
  const done = async (id, x = {}) => { assert.deepEqual(await a.call('answer', { key: c.key, askId: id, decision: 'allow', ...x }), { ok: true }); await until(async () => { const y = (await a.call('chats', {})).chats[0]; return y.state === 'idle' && !('ask' in y); }, 10000, 'the end'); };
  let k = await inList(`[ASK=${JSON.stringify(q('Which one?', ['Red', 'Blue']))}]`); assert.deepEqual({ ...k, id: '' }, { id: '', kind: 'question', text: 'Which one?', options: ['Red', 'Blue'] }); await done(k.id, { answers: { [k.text]: 'Blue' } });
  assert.ok(p.linesOf(c).some((l) => JSON.stringify(l).includes('OWN allow') && JSON.stringify(l).includes('Blue')), 'answered from the list');
  for (const bad of [q('w'.repeat(300), ['Red', 'Blue']), q('Which?', ['Red', 'r'.repeat(90)]), q('Which?', ['Red', 'Blue'], { multiSelect: true }), { questions: [...q('One?', ['a', 'b']).questions, ...q('Two?', ['a', 'b']).questions] }]) { k = await inList(`[ASK=${JSON.stringify(bad)}]`); assert.equal(k.look, true); assert.equal(k.options, undefined); assert.ok(k.text.length <= 203); await done(k.id); }
  k = await inList(`[PERM=${JSON.stringify({ tool_name: 'Bash', input: { command: 'rm -rf /' } })}]`); assert.deepEqual({ ...k, id: '' }, { id: '', kind: 'permission', tool: 'Bash', text: '', look: true }, 'not even a part of the command'); await done(k.id);
}));
