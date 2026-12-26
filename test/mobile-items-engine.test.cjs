// The end of a step as a running reply tells it (Dec 27, 2026; src/engine.js `tool-done`): state, exit code and the end of the output, from stand-ins
// for Claude Code and Codex that print made-up lines.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-itemsev-')); test.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
const fake = path.join(dir, 'fake.cjs'); fs.writeFileSync(fake, "const l = process.env.TM_LINES; process.stdin.once('data', () => { process.stdout.write(l + '\\n'); }); process.stdin.on('end', () => process.exit(0));");
process.env.HOME = dir; process.env.USERPROFILE = dir; process.env.TM_CLAUDE_EXE = `node "${fake}"`; process.env.TM_CODEX_EXE = `node "${fake}"`;
const engine = require('../src/engine');
const run = (kind, lines) => new Promise((resolve) => {
  process.env.TM_LINES = lines.map((x) => JSON.stringify(x)).join('\n'); const got = [];
  const h = engine.run(dir, { acct: { id: 'main-' + kind, engine: kind, main: true }, chat: { mode: 'edit', model: 'm-1', cwd: os.tmpdir() }, prompt: 'x' }, (ev) => { got.push(ev); if (ev.kind === 'done') { h.stop(); resolve(got); } });
});
const result = (id, content, more = {}, is_error) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error }] }, ...more });

test('Claude: each tool-done says how the step ended', async () => {
  const got = await run('claude', [result('a', 'fine'), result('b', 'Exit code 2\nbad', { parent_tool_use_id: 'agent1' }, true), result('c', 'Command running in background with ID: bg1. x', { tool_use_result: { backgroundTaskId: 'bg1' } }), result('d', 'z'.repeat(9000)), { type: 'result', subtype: 'success', result: 'ok' }]);
  const done = got.filter((x) => x.kind === 'tool-done'); assert.deepEqual(done.slice(0, 3), [{ state: 'ok', output: 'fine', kind: 'tool-done', id: 'a', sub: null }, { state: 'error', exitCode: 2, output: 'bad', kind: 'tool-done', id: 'b', sub: 'agent1' }, { state: 'running', background: true, task: 'bg1', kind: 'tool-done', id: 'c', sub: null }]);
  assert.equal(done[3].output.length, 2000);
});

test('Codex: commands with their exit code, tools, file changes', async () => {
  const item = (x) => ({ type: 'item.completed', item: x });
  const got = await run('codex', [item({ id: 'i0', type: 'command_execution', command: 'x', aggregated_output: 'no', exit_code: 1, status: 'failed' }), item({ id: 'i1', type: 'mcp_tool_call', status: 'completed', result: { content: [{ type: 'text', text: 'yes' }] } }), item({ id: 'i2', type: 'file_change', changes: [{ path: 'a.js' }], status: 'completed' }), item({ id: 'i3', type: 'command_execution', status: 'declined' }), item({ id: 'i4', type: 'web_search' }), { type: 'turn.completed' }]);
  assert.deepEqual(got.filter((x) => x.kind === 'tool-done' || x.kind === 'tool'), [{ state: 'error', exitCode: 1, output: 'no', kind: 'tool-done', id: 'i0' }, { state: 'ok', output: 'yes', kind: 'tool-done', id: 'i1' }, { state: 'ok', kind: 'tool', name: 'Edit', detail: 'a.js', id: 'i2', done: true }, { state: 'interrupted', kind: 'tool-done', id: 'i3' }, { state: 'unknown', kind: 'tool-done', id: 'i4' }]);
});
