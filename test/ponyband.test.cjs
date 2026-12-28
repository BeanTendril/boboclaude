// The ponytail band above the message box reads the plugin's own files (Dec 27, 2026).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const os = require('os');
const { read } = require('../src/ponyband');

test('the band: only when the plugin is on; numbers come from its CSV row for this session', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-pony-'));
  const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), s); };
  const cfg = path.join(root, 'cfg'); const ledger = path.join(root, 'band');
  const id = 'abcdef12-0000-0000-0000-000000000000';
  assert.equal(read(cfg, ledger, id), null, 'no plugin');
  put('cfg/settings.json', JSON.stringify({ enabledPlugins: { 'ponytail@ponytail': true } }));
  put('cfg/.ponytail-active', 'full\n');
  assert.deepEqual(read(cfg, ledger, id), { level: 'full', cost: 0, minutes: 0, turns: 0, tokens: 0, reuse: '', callers: '', tests: '', board: false });
  put('band/p.csv', 'key,started,project,name,cost_usd,turns,agent_minutes,tokens_total,tokens_output,reuse_pct,reused,new,callers_open,tests,level,model\n'
    + 'abcdef12-1,d,p,old,1.00,1,2.0,10,1,,,,,,full,m\n'
    + 'abcdef12-2,d,p,"a, ""quoted"" name",3.50,4,95.5,1200,5,80,4,1,0,pass,full,m\n'
    + 'ffffffff-9,d,p,other,9.00,9,9.0,9,9,,,,,,full,m\n');
  put('band/board.html', '<p>');
  assert.deepEqual(read(cfg, ledger, id), { level: 'full', cost: 3.5, minutes: 95.5, turns: 4, tokens: 1200, reuse: '80', callers: '0', tests: 'pass', board: true });
  assert.equal(read(cfg, ledger, null).cost, 0, 'a new chat has no row');
  put('cfg/.ponytail-band', 'off');
  assert.equal(read(cfg, ledger, id), null, 'hidden with /ponytail band');
  fs.rmSync(root, { recursive: true, force: true });
});
