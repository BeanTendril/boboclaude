// A chat's history as the phone gets it (Dec 27, 2026; src/mobile/items.js, src/history.js { full: true }): made-up history files, read and turned into items.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const history = require('../src/history');
const items = require('../src/mobile/items');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-items-')); test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const T0 = Date.parse('2026-12-20T10:00:00.000Z'); const FULL = { full: true }; let files = 0;
// a made-up Claude Code chat: each entry follows the one before it
function chat() {
  const file = path.join(dir, `c${files += 1}.jsonl`); let n = 0; let last = null; fs.writeFileSync(file, '');
  const add = (o) => { n += 1; const uuid = `00000000-0000-4000-8000-${String(files * 100000 + n).padStart(12, '0')}`; const e = { parentUuid: last, isSidechain: false, uuid, timestamp: new Date(T0 + n * 1000).toISOString(), sessionId: 's', ...o }; last = uuid; fs.appendFileSync(file, JSON.stringify(e) + '\n'); return e; };
  return { file, add,
    user: (text, more) => add({ type: 'user', message: { role: 'user', content: text }, ...more }),
    say: (text, model = 'claude-opus-5-6') => add({ type: 'assistant', message: { role: 'assistant', model, content: [{ type: 'text', text }] } }),
    think: (thinking) => add({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'thinking', thinking }] } }),
    call: (id, name, input) => add({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } }),
    back: (id, content, more = {}, is_error = false) => add({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, ...(is_error ? { is_error } : {}) }] }, ...more }),
    notice: (id, task, status, summary) => add({ type: 'user', origin: { kind: 'task-notification' }, message: { role: 'user', content: `<task-notification>\n<task-id>${task}</task-id>\n<tool-use-id>${id}</tool-use-id>\n<status>${status}</status>\n<summary>${summary}</summary>\n</task-notification>` } }),
    raw: () => history.readBefore('claude', file, undefined, FULL).items, read: (o) => items.fromHistory(history.readBefore('claude', file, undefined, FULL).items, { key: 'claude:x', ...o }) };
}
const step = (list, id) => list.find((x) => x.id === 't:' + id);

test('a step that worked and one that failed: state, exit code and output come from its own result', () => {
  const c = chat(); c.user('go'); c.call('a', 'Bash', { command: 'npm run build', description: 'Build it' }); c.back('a', 'built\u001b[32m fine\u001b[0m<system-reminder>only for Claude</system-reminder>', { toolUseResult: { stdout: 'built fine', stderr: '', interrupted: false } });
  c.call('b', 'Bash', { command: 'cd app && npm test' }); c.back('b', 'Exit code 3\n2 tests failed', { toolUseResult: 'Error: Exit code 3\n2 tests failed' }, true);
  c.call('r', 'Read', { file_path: 'C:\\Users\\somebody\\proj\\src\\a.js' }); c.back('r', '<tool_use_error>File does not exist.</tool_use_error>', {}, true);
  const got = c.read();
  assert.deepEqual(step(got, 'a'), { id: 't:a', at: T0 + 2000, type: 'step', kind: 'build', name: 'Bash', detail: 'npm run build', state: 'ok', endedAt: T0 + 3000, output: 'built fine' });
  assert.deepEqual(step(got, 'b'), { id: 't:b', at: T0 + 4000, type: 'step', kind: 'test', name: 'Bash', detail: 'cd app && npm test', state: 'error', endedAt: T0 + 5000, exitCode: 3, output: '2 tests failed' });
  assert.equal(step(got, 'r').state, 'error'); assert.equal(step(got, 'r').exitCode, undefined); assert.equal(step(got, 'r').output, 'File does not exist.'); assert.equal(step(got, 'r').detail, 'src/a.js');
});

test('results of steps that ran at the same time find their own step, also beside an answer or an agent', () => {
  const c = chat(); c.user('go');
  c.add({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'p1', name: 'Bash', input: { command: 'ls' } }, { type: 'tool_use', id: 'p2', name: 'Agent', input: { description: 'Look', prompt: 'x' } }] } });
  c.add({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'p2', content: 'agentId: abcd1234' }, { type: 'tool_result', tool_use_id: 'p1', is_error: true, content: 'Exit code 2\nno' }] } });
  const got = c.read(); assert.equal(step(got, 'p1').exitCode, 2); assert.equal(step(got, 'p2').state, 'ok'); assert.equal(step(got, 'p2').kind, 'agent');
});

test('interrupted: by the person, by their no, by a reply that ended; unknown when nobody can tell; running only in a live reply', () => {
  const c = chat(); c.user('go');
  c.call('a', 'Bash', { command: 'sleep 9' }); c.back('a', '[Request interrupted by user for tool use]', {}, true); c.user([{ type: 'text', text: '[Request interrupted by user for tool use]' }]);
  c.call('b', 'Write', { file_path: '/tmp/x' }); c.back('b', 'The user said no to this: not that file', {}, true);
  c.call('c', 'Bash', { command: 'ls' }); c.user('again'); c.call('d', 'Bash', { command: 'ls' });
  let got = c.read(); assert.deepEqual(['a', 'b', 'c', 'd'].map((x) => step(got, x).state), ['interrupted', 'interrupted', 'interrupted', 'unknown']);
  assert.ok(got.some((x) => x.type === 'note' && x.text === 'Stopped')); assert.ok(!got.some((x) => /Request interrupted/.test(JSON.stringify(x))));
  got = c.read({ live: { engine: 'claude', startedAt: T0 + 7500, running: [] } }); assert.equal(step(got, 'd').state, 'running'); assert.equal(step(got, 'c').state, 'interrupted');
  c.user('typed while it works', { type: 'attachment', attachment: { type: 'queued_command', prompt: 'typed while it works' }, message: undefined }); c.call('e', 'Bash', { command: 'ls' }); got = c.read(); assert.ok(got.some((x) => x.text === 'typed while it works')); assert.equal(step(got, 'd').state, 'unknown', 'a message sent into the reply does not end it');
});

test('a background command: its start is not its end; the notice, a stop or the host tells', () => {
  const c = chat(); c.user('go'); const start = (id, task) => { c.call(id, 'Bash', { command: 'npm test', run_in_background: true }); c.back(id, `Command running in background with ID: ${task}. Output is being written to: C:\\x`, { toolUseResult: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: task } }); };
  for (const [id, task] of [['a', 'b1'], ['b', 'b2'], ['c', 'b3'], ['d', 'b4'], ['e', 'b5']]) start(id, task);
  assert.equal(step(c.read(), 'a').state, 'unknown'); assert.equal(step(c.read({ background: [{ id: 'b1', state: 'running' }] }), 'a').state, 'running');
  c.notice('a', 'b1', 'completed', 'Background command "x" completed (exit code 0)'); c.notice('b', 'b2', 'failed', 'Background command "x" failed with exit code 7'); c.notice('c', 'b3', 'killed', 'Background command "x" was stopped');
  c.call('s', 'TaskStop', { task_id: 'b4' }); c.back('s', 'Successfully stopped task: b4', { toolUseResult: { message: 'Successfully stopped task: b4', task_id: 'b4', task_type: 'local_bash', command: 'x' } });
  const got = c.read(); assert.deepEqual(['a', 'b', 'c', 'd', 'e', 's'].map((x) => step(got, x).state), ['ok', 'error', 'interrupted', 'interrupted', 'unknown', 'ok']);
  assert.equal(step(got, 'a').exitCode, 0); assert.equal(step(got, 'b').exitCode, 7); assert.ok(step(got, 'a').endedAt > step(got, 'a').at); assert.equal(step(got, 'a').output, undefined, 'where the output is written stays on the PC');
});

test('helper agents: started, finished later, or awaited; their own steps are not the chat\'s', () => {
  const c = chat(); c.user('go'); c.call('a', 'Agent', { description: 'Check the links', prompt: 'long' }); c.back('a', 'Async agent launched successfully.\nagentId: ag12', { toolUseResult: { isAsync: true, status: 'async_launched', agentId: 'ag12' } });
  c.add({ type: 'assistant', isSidechain: true, message: { role: 'assistant', content: [{ type: 'tool_use', id: 'inner', name: 'Read', input: {} }] } });
  c.call('b', 'Agent', { description: 'Now', prompt: 'x' }); c.back('b', 'All good', { toolUseResult: { status: 'completed', agentId: 'ag13' } });
  let got = c.read({ background: [{ id: 'ag12', state: 'running' }] }); assert.equal(step(got, 'a').state, 'running'); assert.equal(step(got, 'a').detail, 'Check the links'); assert.equal(step(got, 'b').state, 'ok'); assert.equal(step(got, 'inner'), undefined);
  c.notice('a', 'ag12', 'completed', 'Agent "Check the links" finished'); got = c.read(); assert.equal(step(got, 'a').state, 'ok'); assert.ok(got.some((x) => x.type === 'note' && /finished/.test(x.text)));
});

test('plans: open, approved, rejected, unknown', () => {
  const c = chat(); c.user('go'); const plan = (id, ...r) => { c.call(id, 'ExitPlanMode', { plan: 'Plan ' + id }); if (r.length) c.back(id, ...r); };
  plan('a', 'User has approved your plan. You can now start coding.'); plan('b', 'The user wants to keep planning: smaller', {}, true); plan('c', 'You are not in plan mode.', {}, true); plan('d', "The user doesn't want to proceed with this tool use. The tool use was rejected", {}, true); plan('e');
  const states = (o) => c.read(o).filter((x) => x.type === 'plan').map((x) => x.state); assert.deepEqual(states(), ['approved', 'rejected', 'unknown', 'rejected', 'unknown']);
  assert.deepEqual(states({ live: { engine: 'claude', startedAt: T0, running: [] } }).pop(), 'open'); assert.equal(c.read().find((x) => x.type === 'plan').text, 'Plan a');
});

test('questions: with their options; answered, skipped, open', () => {
  const c = chat(); c.user('go'); const q = (question, multiSelect) => ({ questions: [{ question, header: 'H', multiSelect, options: [{ label: 'One', description: 'The first' }, { label: 'Two' }] }] });
  c.call('a', 'AskUserQuestion', q('Say "which"?', true)); c.back('a', 'Your questions have been answered: "Say "which"?"="One, Two".', { toolUseResult: { questions: [], answers: { 'Say "which"?': 'One, Two' } } });
  c.call('b', 'AskUserQuestion', q('Which?', false)); c.back('b', 'The user skipped this question. Go on with your best judgment and say what you assumed.', {}, true);
  c.call('o', 'AskUserQuestion', q('Old?', false)); c.back('o', 'User has answered your questions: "Old?"="Two". You can now continue.');
  c.call('d', 'AskUserQuestion', q('Now?', false));
  const got = c.read({ live: { engine: 'claude', startedAt: T0, running: [] } }).filter((x) => x.type === 'question');
  assert.deepEqual(got.map((x) => [x.state, x.answers]), [['answered', { 'Say "which"?': 'One, Two' }], ['skipped', undefined], ['answered', { 'Old?': 'Two' }], ['open', undefined]]);
  assert.deepEqual(got[0].questions, [{ question: 'Say "which"?', header: 'H', multi: true, options: [{ label: 'One', description: 'The first' }, { label: 'Two', description: '' }] }]);
});

test('an account switch, a message of another chat, an error of the service, attached files, and no thinking anywhere', () => {
  const c = chat(); const seen = []; const fileId = (p) => { seen.push(p); return { id: 'f:' + seen.length, name: 'x' }; };
  c.user('look\n\nAttached file (open from these paths):\n- C:\\secret place\\a.png'); c.think('SECRET-THOUGHT'); c.say("You've hit your limit", '<synthetic>');
  c.user('[Tasmeer Multi: one@example.com ran out of usage partway through the last message, so this chat moved to two@example.com. Carry on from where you stopped. Background agents that were still working on one@example.com could not reach the model once it ran out: check what they finished and start again any that did not.]');
  c.user('[Tasmeer Multi: message from the chat "Build" (claude:1), which waits for an answer]\nplease look'); c.say('fine');
  const raw = c.raw(); assert.deepEqual(items.fromHistory(raw, { fileId })[0].files, [], 'a path in the words is no file: a phone can write any'); assert.deepEqual(seen, []);
  raw[0].attached = { text: 'look', paths: ['C:\\secret place\\a.png'] }; const got = items.fromHistory(raw, { fileId }); assert.deepEqual(got.map((x) => x.type), ['user', 'error', 'switch', 'user', 'assistant']);
  assert.equal(got[0].text, 'look'); assert.deepEqual(got[0].files, [{ id: 'f:1', name: 'x' }]); assert.deepEqual(seen, ['C:\\secret place\\a.png']); assert.ok(!/SECRET-THOUGHT|secret place/.test(JSON.stringify(got)));
  const { id, at, ...sw } = got[2]; assert.deepEqual(sw, { type: 'switch', from: 'one@example.com', to: 'two@example.com', why: 'limit', resumed: 'carried' }); assert.equal(got[3].from, 'Build'); assert.equal(got[3].text, 'please look');
});

test('very long output: only its end', () => { const c = chat(); c.user('go'); c.call('a', 'Bash', { command: 'x' }); c.back('a', 'A'.repeat(3e6) + 'the end'); const o = step(c.read(), 'a').output; assert.equal(o.length, 2000); assert.ok(o.endsWith('the end')); });

test('output made to be slow to read is not, and a note for Claude that is cut in two stays out', () => {
  const out = (content) => items.resultOf({ type: 'tool_result', content }).output; const t = performance.now(); for (const x of ['<system-reminder>', '</system-reminder>', '\u001b[1']) out(x.repeat(200000)); assert.ok(performance.now() - t < 1000);
  assert.equal(out('<system-reminder>' + 'secret '.repeat(5000) + '</system-reminder>the end'), 'the end'); assert.equal(out('a<system-reminder>x</system-reminder>b<system-reminder>y</system-reminder>c'), 'abc');
});

test('a file cut off in the middle of a line reads up to there, and the rest comes when it is written', () => {
  const c = chat(); c.user('go'); c.call('a', 'Bash', { command: 'ls' }); const whole = fs.statSync(c.file).size; const line = JSON.stringify({ parentUuid: null, uuid: 'late', type: 'user', timestamp: new Date(T0 + 9e3).toISOString(), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'a', content: 'ok' }] } });
  fs.appendFileSync(c.file, line.slice(0, 60)); assert.equal(step(c.read(), 'a').state, 'unknown');
  const first = history.readBefore('claude', c.file, whole, FULL).items; const r = history.readAfter('claude', c.file, whole, FULL); assert.deepEqual([r.items, r.end], [[], whole]);
  fs.appendFileSync(c.file, line.slice(60) + '\n'); assert.equal(step(items.fromHistory([...first, ...history.readAfter('claude', c.file, whole, FULL).items], {}), 'a').state, 'ok');
});

test('ids: the same after reading again, page by page or as it grows, none twice, and no line lost between two pages', async () => {
  const c = chat(); const pad = 'x'.repeat(40000); for (let i = 0; i < 90; i += 1) { c.user(`q${i} ${pad}`); c.say('same words'); c.call('t' + i, 'Bash', { command: 'ls' }); c.back('t' + i, pad); }
  const all = items.fromHistory(await history.readAll('claude', c.file, FULL), {}); assert.equal(all.length, 270); assert.equal(new Set(all.map((x) => x.id)).size, 270);
  let raw = []; let end; let pages = 0; do { const r = history.readBefore('claude', c.file, end, FULL); raw = [...r.items, ...raw]; end = r.start; pages += 1; } while (end > 0); assert.ok(pages > 1);
  assert.deepEqual(items.fromHistory(raw, {}), all);
  let at = 0; raw = []; for (const cut of [1e6, 3e6, 1e9]) { const part = path.join(dir, 'grow.jsonl'); fs.writeFileSync(part, fs.readFileSync(c.file).subarray(0, cut)); const r = history.readAfter('claude', part, at, FULL); raw.push(...r.items); at = r.end; } assert.deepEqual(items.fromHistory(raw, {}).map((x) => x.id), all.map((x) => x.id));
});

test('the window gets what it got before: nothing new in it unless { full } is asked for', async () => {
  const c = chat(); c.user('go'); c.call('a', 'Bash', { command: 'ls' }); c.back('a', 'out'); c.call('q', 'AskUserQuestion', { questions: [{ question: 'Q', header: 'H', options: [{ label: 'L', description: 'D' }] }] }); c.call('p', 'ExitPlanMode', { plan: 'P' });
  const ts = (n) => new Date(T0 + n * 1000).toISOString(); const want = [{ role: 'user', text: 'go', ts: ts(1), via: '' }, { role: 'tool', name: 'Bash', detail: 'ls', ts: ts(2), id: 'a' }, { role: 'ask', questions: [{ question: 'Q', header: 'H', options: ['L'] }], ts: ts(4) }, { role: 'plan', text: 'P', ts: ts(5) }];
  assert.deepEqual(history.readBefore('claude', c.file).items, want); assert.deepEqual(history.readAfter('claude', c.file, 0).items, want); assert.deepEqual(history.readTail('claude', c.file).items, want); assert.deepEqual(await history.readAll('claude', c.file), want);
});

// ---------- GPT, and a chat that Claude and GPT share ----------
const codexLine = (n, payload) => ({ type: 'response_item', timestamp: new Date(T0 + n * 1000).toISOString(), payload });
const codexCall = (n, id, input, output) => [codexLine(n, { type: 'custom_tool_call', id: 'ctc_' + id, call_id: id, name: 'exec', input }), ...(output === undefined ? [] : [codexLine(n + 1, { type: 'custom_tool_call_output', call_id: id, output })])];
const ran = (...codes) => [{ type: 'input_text', text: 'Script completed\nWall time 0.1 seconds\nOutput:\n' }, ...codes.map((c) => ({ type: 'input_text', text: JSON.stringify({ chunk_id: 'c', exit_code: c, output: 'out ' + c }) }))];
const program = (cmd) => `const r = await tools.exec_command({"cmd":${JSON.stringify(cmd)},"yield_time_ms":1000}); text(r);`;

test('a GPT chat: the command inside its little program, and only the ends it tells', () => {
  const file = path.join(dir, 'rollout-x.jsonl'); const lines = [...codexCall(1, 'a', program('npm test'), ran(1)), ...codexCall(3, 'b', program('dir'), ran(0)), ...codexCall(5, 'c', 'x', ran(0, 4)), ...codexCall(7, 'd', 'x', 'Script running with cell ID 5\nWall time 9 seconds\nOutput:\nstill'), ...codexCall(9, 'e', 'x', [{ type: 'input_text', text: 'Script failed\nWall time 1 seconds\nOutput:\nno' }]), ...codexCall(11, 'f', 'x', 'aborted by user after 3s'),
    ...codexCall(13, 'g', 'x', 'Chunk ID: 1\nWall time: 1 seconds\nProcess exited with code 2\nOutput:\nExit code: 0'), ...codexCall(15, 'h', 'x', 'words that say nothing about it'), ...codexCall(17, 'i', 'x')]; fs.writeFileSync(file, lines.map((x) => JSON.stringify(x) + '\n').join(''));
  const raw = history.readBefore('codex', file, undefined, FULL).items; const got = items.fromHistory(raw, {});
  assert.deepEqual(got.map((x) => [x.id, x.state, x.exitCode]), [['t:a', 'error', 1], ['t:b', 'ok', 0], ['t:c', 'error', undefined], ['t:d', 'unknown', undefined], ['t:e', 'error', undefined], ['t:f', 'interrupted', undefined], ['t:g', 'error', 2], ['t:h', 'unknown', undefined], ['t:i', 'unknown', undefined]]);
  assert.equal(got[0].kind, 'test'); assert.equal(got[0].detail, 'npm test'); assert.equal(got[0].output, 'out 1');
  assert.ok(!items.fromHistory(raw, { live: { engine: 'codex', startedAt: T0, running: [{ id: 'item_3' }] } }).some((x) => x.id === 't:i'), 'the running step is shown once, by `live`');
});

test('a shared chat: ids are unique over both files and do not depend on the order of reading', () => {
  const c = chat(); c.user('hi'); c.say('same'); const file = path.join(dir, 'rollout-y.jsonl'); fs.writeFileSync(file, [codexLine(1, { type: 'message', role: 'user', content: [{ text: 'hi' }] }), codexLine(2, { type: 'message', id: 'msg_1', role: 'assistant', content: [{ text: 'same' }] }), codexLine(2, { type: 'message', role: 'assistant', content: [{ text: 'same' }] })].map((x) => JSON.stringify(x) + '\n').join(''));
  const a = history.readTail('claude', c.file, undefined, FULL).items.map((x) => ({ ...x, src: 'claude' })); const b = history.readTail('codex', file, undefined, FULL).items.map((x) => ({ ...x, src: 'codex' }));
  const one = items.fromHistory([...a, ...b], { key: 'mixed:1' }).map((x) => x.id); const two = items.fromHistory([...b, ...a], { key: 'mixed:1' }).map((x) => x.id); assert.equal(new Set(one).size, 5); assert.deepEqual([...one].sort(), [...two].sort());
});

test('build and test only when a command on the line clearly is one', () => {
  const kind = (command) => items.stepOf('Bash', { command }).kind;
  for (const x of ['npm run build', 'cd a && npm run build:win', './gradlew assembleDebug', '.\\gradlew.bat -p android :app:bundleRelease', 'dotnet build -c Release', 'cargo build', 'FOO=1 npx tsc -p .', 'npm ci; npm run build | tail -5', './gradlew assembleDebug -x test']) assert.equal(kind(x), 'build', x);
  for (const x of ['npm test', 'cargo test', 'pytest -q', 'python -m pytest', 'node --test', 'node tools/test.cjs', 'node --test --test-timeout=9 test/a.test.cjs', 'gradlew testDebugUnitTest', 'npm run build && npm test', 'dotnet test']) assert.equal(kind(x), 'test', x);
  for (const x of ['echo "npm test"', 'echo npm run build', 'grep -rn pytest .', "git commit -m 'fix; npm test'", 'cat <<EOF\nnpm test\nEOF', 'npm run dev', 'npm install jest', 'ls build', 'cat test/a.test.cjs', 'gradlew clean', 'gradlew clean -x test', '']) assert.equal(kind(x), 'shell', x);
  assert.deepEqual(items.stepOf('Shell', 'npm test'), { kind: 'test', name: 'Shell', detail: 'npm test' }); assert.equal(items.stepOf('mcp__tasmeer_multi__browser_open', 'https://example.com').kind, 'browser'); assert.equal(items.stepOf('Edit', 'C:\\Users\\somebody\\a\\b.js').detail, 'a/b.js'); assert.equal(items.stepOf('Grep', { path: 'C:\\x', pattern: 'word' }).detail, 'word'); assert.equal(items.stepOf('mcp__x__thing', null).kind, 'other');
});

// Dec 28, 2026: an answer typed by hand comes back under other first words, and showed as "Not answered"
test('an answer to a question is read, picked or typed', () => {
  const c = chat(); c.user('go');
  for (const [id, text] of [['q1', 'Your questions have been answered: "Which?"="One". You can now continue.'], ['q2', 'The user answered: "Which?"="my own words". Read the answers carefully.']]) { c.call(id, 'AskUserQuestion', { questions: [{ question: 'Which?' }] }); c.back(id, text); }
  assert.deepEqual(c.raw().filter((x) => x.role === 'answered').map((x) => x.pairs[0]), [['Which?', 'One'], ['Which?', 'my own words']]);
});
