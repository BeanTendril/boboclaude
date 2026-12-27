// The commands and skills a phone may offer in a chat (Dec 27, 2026; docs/mobile-protocol.md, "Commands and skills"): names and one line each.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makePc, until, uuid } = require('./helpers/mobile-rig.cjs');
async function pc(o, f) { const p = makePc(o); try { await f(p); } finally { await p.stop(); } }
const LIST = [{ name: 'review', desc: 'Looks at C:\\Users\\Ann\\secret\\notes.md and\n/home/ann/x/y.txt, see https://example.com/a/b or C:\\Users\\Ann Lee\\more\\z.md now', kind: 'command' }, { name: 'shop:pong', desc: '', kind: 'skill', body: 'the whole text', file: 'C:\\x\\SKILL.md' }, { name: 'aaa', desc: 'w'.repeat(400), kind: 'command' }, { name: 'zed', desc: 'Reads /c/Users/Ann/x.md, /mnt/c/Users/Ann/y.md and a/b.md', kind: 'command' }];

test('the list for the one who answers next: what to show, what to write, one line without a path', () => pc({}, async (p) => {
  const c = p.chat('shop', [['hello', 'hi']]); fs.writeFileSync(path.join(p.data, 'commands.json'), JSON.stringify(LIST)); fs.writeFileSync(path.join(p.home, '.codex', 'auth.json'), '{"tokens":{"access_token":"x"}}'); const sk = path.join(p.home, '.codex', 'skills', 'fix'); fs.mkdirSync(sk, { recursive: true }); fs.writeFileSync(path.join(sk, 'SKILL.md'), '---\nname: fix\ndescription: Fixes it\n---\nbody');
  fs.mkdirSync(path.join(p.home, '.codex', 'prompts')); fs.writeFileSync(path.join(p.home, '.codex', 'prompts', 'old.md'), 'words'); await p.start(); const a = await p.phone(await p.pair()); const { commands } = await a.call('commands', { key: c.key });
  assert.deepEqual(commands[0], { name: 'shop:pong', kind: 'skill', text: '/shop:pong', atStart: false, desc: '' }); assert.deepEqual(commands.map((x) => x.name), ['shop:pong', 'aaa', 'review', 'zed']); assert.equal(commands[3].desc, 'Reads x.md, y.md and a/b.md'); assert.equal(commands[2].atStart, true); assert.equal(commands[2].desc, 'Looks at notes.md and y.txt, see https://example.com/a/b or z.md now'); assert.equal(commands[1].desc.length, 160); assert.ok(!/Ann|ann|Lee|SKILL|whole text/.test(JSON.stringify(commands)));
  const { folders } = await a.call('sync', {}); const n = await a.call('chat-new', { clientId: uuid(), folderId: folders[0].id, accountId: 'main-claude', text: 'hi' }); await until(async () => /idle|background/.test((await a.call('chats', {})).chats.find((x) => x.key === n.key).state), 90000, 'the end'); await a.call('set-chat', { key: n.key, accountId: 'main-codex' });
  assert.deepEqual((await a.call('commands', { key: n.key })).commands, [{ name: 'fix', kind: 'skill', text: '$fix', atStart: false, desc: 'Fixes it' }]);
}));
