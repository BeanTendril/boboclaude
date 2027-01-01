const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const audit = require('../src/effort-audit');
test('lost and invalid settings recover to Medium across restarts, no approval on dialog failure', () => {
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(),'tm-audit-'));
  try {
    const p = { chat: { 'claude:1': { effort: 'max' } }, defaultEffort: { claude: 'high' } };
    const a = audit.create(() => dir, () => { throw Error('no window'); });
    a.load(); a.snapshot(p, [], 'picker');
    assert.equal(a.allow({key:'claude:1',effective:'max'}, 'secret'), false);
    assert.equal(a.allow({key:'claude:1',effective:'medium'}, 'secret'), true);
    const b = audit.create(() => dir);
    b.load(); delete p.chat['claude:1'].effort; p.defaultEffort.claude = 'broken';
    b.snapshot(p, [], 'boot', true);
    assert.equal(p.chat['claude:1'].effort, 'medium');
    assert.equal(p.defaultEffort.claude, 'medium');
    assert.match(b.history('claude:1'), /missing on startup/);
    assert.equal(b.allow({key:'claude:1',effective:'max'}, 'secret'), false);
  } finally { fs.rmSync(dir, {recursive:true,force:true}); }
});

test('engine refuses unapproved Max before launching a process', () => {
  assert.throws(() => require('../src/engine').run('', {chat:{effort:'max'}}), /confirmation/);
});
