// Steps, cards and background work for the mock host (Dec 27, 2026), moved on by a test one event at a time:
//   POST /act?do=<name>&key=<chat>&...     `chats` first: it adds the chats below to the list. All of it is made up.
module.exports = function activity({ db, push, live, touch, id, ev, wait }) {
  const now = Date.now(); const ago = (min) => now - min * 60e3; const open = new Map(); // chat key -> the plan or question that stands open in its history
  const chat = (key, title, min) => ({ key, title, folder: 'shop-api', engine: 'claude', accountId: 'acc-main', model: 'opus', effort: 'high', mode: 'edit', updatedAt: ago(min), unread: false, pinned: false, state: 'idle' });
  const step = (n, min, kind, name, detail, state, more = {}) => ({ id: 't:' + n, at: ago(min), type: 'step', kind, name, detail, state, ...(state === 'ok' || state === 'error' ? { endedAt: ago(min) + 4000 } : {}), ...more });
  const say = (n, min, text) => ({ id: 'm:' + n, at: ago(min), type: 'assistant', text });
  const LONG = Array.from({ length: 60 }, (_, i) => `echo "line ${i + 1} of a command that is much longer than the card" >> build/notes.txt`).join(' && \\\n') + ' && \\\nrm -rf build/old';

  const history = {
    'claude:live': [{ id: 'm:0', at: ago(9), type: 'user', text: 'Make the upload test pass', files: [] }, say('1', 8, 'I look at the test first.')],
    'claude:steps': [
      { id: 'm:s0', at: ago(60), type: 'user', text: 'Every state of a step, please', files: [] },
      step('e1', 59, 'read', 'Read', 'test/upload.test.js', 'ok', { output: 'const test = require("node:test");' }), step('e2', 58, 'search', 'Grep', 'retry', 'ok'),
      step('e3', 57, 'test', 'Bash', 'node --test test/upload.test.js', 'error', { exitCode: 1, output: 'not ok 3 - uploads twice\n  expected 1, got 2' }),
      step('e4', 56, 'edit', 'Edit', 'src/a/very/long/path/that/goes/on/and/on/until/the/file/upload-with-a-long-name.js', 'ok'), step('e5', 55, 'build', 'Bash', 'npm run build', 'interrupted'),
      step('e6', 54, 'shell', 'Bash', 'npm run watch', 'unknown'), step('e7', 53, 'other', 'mcp__calendar__list_events', '', 'ok'),
      say('s1', 50, 'That was the first part.'), step('l1', 49, 'test', 'Bash', 'npm test', 'error', { exitCode: 137, output: 'Killed' }), say('s2', 48, 'And one step alone.'),
      ...['resent', 'carried', 'waiting', 'no'].map((r, i) => ({ id: 'sw:' + i, at: ago(40 - i), type: 'switch', from: 'work@example.com', to: 'main@example.com', why: ['limit', 'limit', 'low', 'limit'][i], resumed: r })),
      { id: 'p:s', at: ago(30), type: 'plan', text: '1. Wait for the socket\n2. Send once', state: 'rejected' },
      { id: 'q:s', at: ago(29), type: 'question', questions: [{ question: 'Which files?', header: 'Files', multi: true, options: [{ label: 'a.js', description: 'The first' }, { label: 'b.js', description: '' }] }, { question: 'Go on?', header: '', multi: false, options: [{ label: 'Yes', description: '' }] }], state: 'answered', answers: { 'Which files?': 'a.js, and the tests', 'Go on?': 'Yes' } },
    ],
    'claude:many': Array.from({ length: 15 }, (_, b) => [{ id: 'm:u' + b, at: ago(900 - b * 50), type: 'user', text: 'Round ' + (b + 1), files: [] }, ...Array.from({ length: 40 }, (_x, i) => step(`b${b}s${i}`, 899 - b * 50 - i, ['read', 'edit', 'search', 'test'][i % 4], ['Read', 'Edit', 'Grep', 'Bash'][i % 4], `src/part${b}/file${i}.js`, 'ok')), say('a' + b, 851 - b * 50, `Round ${b + 1} is done.\n\nA second paragraph, long enough to take more than one line on a phone held upright in one hand.`)]).flat(),
  };
  const ASKS = {
    short: () => ({ kind: 'permission', tool: 'Bash', detail: 'npm test', full: { command: 'npm test' } }),
    long: () => ({ kind: 'permission', tool: 'Bash', detail: LONG, full: { command: LONG, fields: [{ name: 'description', value: 'Write notes' }] } }),
    cut: () => ({ kind: 'permission', tool: 'Bash', detail: LONG.slice(0, 200) }), // a PC without `full`
    missing: () => ({ kind: 'permission', tool: 'Bash', detail: 'node -e "..."', full: { command: 'node -e "' + 'x'.repeat(300) }, missing: 1234 }),
    edit: () => ({ kind: 'permission', tool: 'Edit', detail: 'C:/Windows/System32/drivers/etc/hosts', full: { file: { path: 'C:/Windows/System32/drivers/etc/hosts', inside: false, exists: true }, hunks: [{ lines: [[' ', 9, 9, '# local names'], ['-', 10, null, '127.0.0.1 localhost'], ['+', null, 10, '127.0.0.1 localhost shop.test'], [' ', 11, 11, '']] }], fields: [{ name: 'replace_all', value: 'false' }] } }),
    write: () => ({ kind: 'permission', tool: 'Write', detail: 'docs/notes.md', full: { file: { path: 'docs/notes.md', inside: true, exists: true }, hunks: [{ lines: [['-', 1, null, 'the old notes'], ['+', null, 1, 'the new notes']] }] } }),
    old: () => ({ kind: 'permission', tool: 'Bash', detail: 'npm test' }), // the same, short
    site: () => ({ kind: 'permission', tool: '', detail: 'Claude wants to use example.com in Chrome' }), // no tool and no `full`, also from a new PC: the sentence is all of it
    plan: () => ({ kind: 'plan', tool: 'ExitPlanMode', detail: '', plan: '## Fix the upload test\n\n1. Wait for the socket\n2. Send **once**\n3. Run it 200 times' }),
    question: () => ({ kind: 'question', tool: 'AskUserQuestion', detail: '', questions: [{ question: 'Which runner should stay?', header: 'Runner', multi: false, options: [{ label: 'node:test', description: 'Nothing to install' }, { label: 'vitest', description: 'Watches files' }] }, { question: 'Which folders?', header: 'Folders', multi: true, options: [{ label: 'src', description: '' }, { label: 'test', description: '' }, { label: 'docs', description: '' }] }] }),
  };
  const run = (key) => (db.live[key] ||= { runId: id('r'), phase: 'thinking', accountId: 'acc-main', account: 'main@example.com', startedAt: Date.now(), text: '', steps: [], ask: null });
  const words = (key, text) => { const l = run(key); l.phase = 'writing'; l.text = text; live(key, l); };
  const put = (key, s) => push(key, { ...s });
  const start = (key, kind, detail, name = 'Bash', n = id('s')) => { const l = run(key); const s = { id: 't:' + n, at: Date.now(), type: 'step', kind, name, detail, state: 'running' }; l.phase = 'tool'; l.text = ''; l.steps = [...l.steps, s]; live(key, l); return s; };
  const leave = (key) => { const l = run(key); const s = l.steps[0]; l.steps = l.steps.slice(1); if (!l.steps.length) l.phase = 'thinking'; live(key, l); return s; };
  const ended = (key, s, state = 'ok', more = {}) => put(key, { ...s, state, endedAt: Date.now(), ...more });
  const finish = (key) => { const l = run(key); if (l.text) push(key, { id: 'm:' + id('a'), at: Date.now(), type: 'assistant', text: l.text }); live(key, null); touch(db.chats.find((c) => c.key === key), { state: 'idle', updatedAt: Date.now() }); };
  const task = (key, t) => { const l = (db.background[key] ||= []); const i = l.findIndex((x) => x.id === t.id); if (i < 0) l.push(t); else l[i] = { ...l[i], ...t }; live(key, db.live[key]); };
  let gone = null;

  const acts = {
    chats: () => { const list = [chat('claude:live', 'An answer under way', 3), chat('claude:steps', 'Steps in every state', 4), chat('claude:many', 'Hundreds of steps', 5)]; for (const c of list) { db.items[c.key] = history[c.key].map((x) => ({ ...x })); delete db.live[c.key]; delete db.background[c.key]; } db.chats = [...list, ...db.chats.filter((c) => !history[c.key])]; ev('chats', { upsert: list, removed: [] }); },
    start: (k, q) => { start(k, q.get('kind') || 'read', q.get('detail') || 'docs/notes.md', q.get('name') || 'Read', q.get('id') || undefined); },
    quick: () => { db.quick = true; }, // older pages at once, as on a home network
    leave: (k) => { gone = leave(k); }, // only out of the live picture: the history has not got it yet
    end: (k, q) => { const s = gone || run(k).steps[0]; ended(k, s, q.get('state') || 'ok', { output: 'made-up output', ...(q.get('code') ? { exitCode: Number(q.get('code')) } : {}) }); if (!gone) leave(k); gone = null; }, // the history first, as the PC does
    words: (k, q) => words(k, q.get('text')), finish,
    ask: (k, q) => { const kind = q.get('kind'); const l = run(k); l.phase = 'waiting'; l.ask = { id: id('ask'), ...ASKS[kind]() }; const n = id('c'); // the PC lists the call as a step too, and has an open plan or question in the history
      if (kind === 'plan') open.set(k, { id: 'p:' + n, at: Date.now(), type: 'plan', text: l.ask.plan, state: 'open' }); if (kind === 'question') open.set(k, { id: 'q:' + n, at: Date.now(), type: 'question', questions: l.ask.questions, state: 'open' });
      l.steps = l.ask.tool ? [{ id: 't:' + n, at: Date.now(), type: 'step', kind: 'shell', name: l.ask.tool, detail: l.ask.detail.slice(0, 200), state: 'running' }] : []; if (open.has(k)) push(k, open.get(k)); live(k, l); touch(db.chats.find((c) => c.key === k), { state: 'waiting' }); },
    'pc-answers': (k) => { settle(k, { decision: 'allow', answers: {} }); const l = run(k); l.ask = null; l.steps = []; l.phase = 'thinking'; live(k, l); },
    'run-over': (k) => { run(k).ask = null; live(k, null); },
    task: (k, q) => task(k, { id: q.get('id') || 'bg', type: 'shell', title: q.get('title') || 'npm run watch', state: q.get('state') || 'running', ...(q.get('state') ? { endedAt: Date.now() } : { startedAt: Date.now() }) }),
    todo: (k, q) => { const n = Number(q.get('n') || 7); const done = Number(q.get('done') || 0); (db.todo ||= {})[k] = n ? { items: Array.from({ length: n }, (_, i) => ({ text: ['Read the failing test', 'Find where it waits', 'Send only once', 'Run it 200 times', 'Write the release note', 'Tell the others', 'Close the issue'][i] || `Job ${i + 1}`, state: i < done ? 'done' : i === done ? 'now' : 'next' })), more: Number(q.get('more') || 0), at: Date.now() } : null; live(k, db.live[k]); },
    memory: (k, q) => { (db.memory ||= {})[k] = { usedPct: Number(q.get('pct')), tokens: 1000, window: 200000, compact: true }; live(k, db.live[k]); },
    // the helper ends while no phone is there, and Claude writes about it by itself
    'task-reply': (k) => { task(k, { id: 'bg', state: 'ok', endedAt: Date.now() }); push(k, { id: 'n:' + id(''), at: Date.now(), type: 'note', text: 'npm run watch ended' }); push(k, { id: 'm:late', at: Date.now() + 1, type: 'assistant', text: 'The watcher has ended, all files are built.' }); },
    // five pictures a second: words, and now and then a step, as a long answer does it
    stream: async (k, q) => { const n = Number(q.get('n') || 40); let text = ''; for (let i = 0; i < n; i++) { if (i % 10 === 9) { if (text) push(k, { id: 'm:' + id('w'), at: Date.now(), type: 'assistant', text }); text = ''; const s = start(k, 'read', `src/new${i}.js`, 'Read'); await wait(200); ended(k, s); leave(k); } else { text += `Word ${i} of a line that grows and grows until it wraps. ` + (i % 4 === 3 ? '\n\n' : ''); words(k, text); } await wait(200); } finish(k); },
  };
  function settle(key, a) { const o = open.get(key); if (!o) return; open.delete(key); push(key, { ...o, ...(o.type === 'plan' ? { state: a.decision === 'allow' ? 'approved' : 'rejected' } : a.decision === 'allow' ? { state: 'answered', answers: Object.fromEntries(Object.entries(a.answers || {}).map(([x, v]) => [x, [].concat(v).join(', ')])) } : { state: 'skipped' }) }); }
  return { settle, act: (q) => { const f = acts[q.get('do')]; if (!f) throw new Error('no act ' + q.get('do')); Promise.resolve(f(q.get('key') || 'claude:live', q)).catch((e) => console.error(e)); return {}; } };
};
