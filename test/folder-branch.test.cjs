// The branch name under the message box, read straight from .git/HEAD (Dec 27, 2026).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const os = require('os');
const { folderBranch } = require('../src/worktrees');

test('the branch of a folder: repo, subfolder, worktree file, detached head, no git', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-br-'));
  const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), s); };
  put('repo/.git/HEAD', 'ref: refs/heads/tm/long-name\n');
  put('repo/sub/a.txt', '');
  put('wt/.git', 'gitdir: ../repo/.git/worktrees/wt\n');
  put('repo/.git/worktrees/wt/HEAD', '0123456789abcdef0123456789abcdef01234567\n');
  put('plain/a.txt', '');
  assert.equal(folderBranch(path.join(root, 'repo')), 'tm/long-name');
  assert.equal(folderBranch(path.join(root, 'repo/sub')), 'tm/long-name');
  assert.equal(folderBranch(path.join(root, 'wt')), '0123456');
  assert.equal(folderBranch(path.join(root, 'plain')), '');
  assert.equal(folderBranch(''), '');
  fs.rmSync(root, { recursive: true, force: true });
});
