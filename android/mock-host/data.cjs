// Made-up accounts, folders and chats for the mock host. Nothing in here is anybody's.
const HOUR = 3600e3; const DAY = 24 * HOUR;
module.exports = function data(now = Date.now()) {
  const models = [{ id: 'opus', label: 'Opus 5.6' }, { id: 'sonnet', label: 'Sonnet 5.6' }, { id: 'haiku', label: 'Haiku 5.5' }];
  const efforts = ['low', 'medium', 'high', 'max'];
  const limits = (five, week) => [
    { id: '5h', label: '5-hour', usedPct: five, resetsAt: now + 2.4 * HOUR },
    { id: 'week', label: 'Weekly', usedPct: week, resetsAt: now + 3.2 * DAY },
  ];
  const accounts = [
    { id: 'acc-main', label: 'main@example.com', engine: 'claude', signedIn: true, models, efforts, limits: limits(15, 78), checkedAt: now - 60e3 },
    { id: 'acc-work', label: 'work@example.com', engine: 'claude', signedIn: true, models, efforts, limits: limits(93, 40), checkedAt: now - 60e3 },
    { id: 'acc-old', label: 'old@example.com', engine: 'claude', signedIn: false, models, efforts, limits: [], checkedAt: 0 },
  ];
  const folders = [{ id: 'fo-1', name: 'shop-api' }, { id: 'fo-2', name: 'maps' }, { id: 'fo-3', name: 'ops' }];
  const chat = (key, title, folder, ago, more = {}) => ({ key, title, folder, engine: 'claude', accountId: 'acc-main', model: 'opus', effort: 'high', mode: 'edit', updatedAt: now - ago, unread: false, pinned: false, state: 'idle', ...more });
  const chats = [
    chat('claude:all', 'Every kind of entry in one chat', 'shop-api', 3 * 60e3, { pinned: true }),
    chat('claude:long', 'Three failing tests, one helper each', 'shop-api', 40 * 60e3, { unread: true }),
    chat('claude:visuals', 'Everything that can be drawn', 'maps', 50 * 60e3),
    chat('claude:md', 'Release notes with a table and code', 'maps', 2 * HOUR),
    chat('claude:ask', 'Clean up the build folder', 'ops', 5 * HOUR, { state: 'waiting', accountId: 'acc-work' }),
    chat('claude:empty', 'A quiet chat', 'ops', 7 * HOUR),
    ...['Profile the search query, indexes and plan', 'Pinned alerts on the map view', 'Fact check, 336 claims against the source data', 'Status page v5',
      'Megszakadt a feltöltés, és árvíztűrő tükörfúrógép kell hozzá', 'Aussergewoehnlichlangerprojektnameohneleerzeichendernichtumbricht'].map((t, i) => chat('claude:x' + i, t, ['ops', 'maps', 'shop-api'][i % 3], (i + 1) * DAY)),
    ...Array.from({ length: 24 }, (_, i) => chat('claude:o' + i, 'Older chat ' + (i + 1), 'ops', (10 + i) * DAY)),
  ];
  const t = (min) => now - min * 60e3;
  const img = { id: 'file-img', name: 'before-after.png', mime: 'image/png', size: 70, kind: 'image' };
  const md = ['# Release 4.2', '', 'The **upload** test was flaky because of a *race* in `upload.test.js`. It is ~~luck~~ order now, see [the page](https://example.com/releases/4.2).', '',
    '1. Wait for the socket', '2. Then send', '   - the small file', '   - the big file', '', '- [x] tests', '- [ ] notes', '', '> Ran 200 times without a failure.', '',
    '| Test | Before | After |', '|---|---:|---:|', '| upload | 4.1 s | 1.2 s |', '| download | 2.0 s | 1.9 s |', '| a much longer name of a test that needs room | 12.75 s | 11.02 s |', '',
    '```js', "const socket = await open(url, { timeout: 5000, retries: 3, onRetry: (n) => console.log('again', n) });", 'await send(socket, file);', '```', '', '---', '', 'Done.'].join('\n');
  const items = {
    'claude:all': [
      { id: 'a1', at: t(30), type: 'user', text: 'Fix the flaky upload test, then show me what changed', files: [img] },
      { id: 't:s1', at: t(29), type: 'step', kind: 'read', name: 'Read', detail: 'test/upload.test.js', state: 'ok', endedAt: t(29) },
      { id: 't:s2', at: t(28), type: 'step', kind: 'test', name: 'Bash', detail: 'node --test test/upload.test.js', state: 'error', exitCode: 1, endedAt: t(27), output: 'not ok 3 - uploads twice\n  expected 1, got 2' },
      { id: 'a2', at: t(26), type: 'plan', text: '1. Wait for the socket\n2. Send once\n3. Run it 200 times', state: 'approved' },
      { id: 'a3', at: t(25), type: 'question', questions: [{ question: 'Which runner should stay?', header: 'Runner', multi: false, options: [{ label: 'node:test', description: 'Nothing to install' }, { label: 'vitest', description: 'Watches files' }] }], state: 'answered', answers: { 'Which runner should stay?': 'node:test' } },
      { id: 'a3b', at: t(24.5), type: 'user', text: 'The lint chat says: two warnings left', files: [], from: 'Lint the repo' },
      { id: 't:s3', at: t(24), type: 'step', kind: 'edit', name: 'Edit', detail: 'test/upload.test.js', state: 'ok', endedAt: t(24) },
      { id: 't:s4', at: t(23), type: 'step', kind: 'test', name: 'Bash', detail: 'node --test test/upload.test.js', state: 'interrupted' },
      { id: 'a4', at: t(20), type: 'switch', from: 'work@example.com', to: 'main@example.com', why: 'limit', resumed: 'carried' },
      { id: 'a4b', at: t(19.5), type: 'switch', from: 'main@example.com', to: 'home@example.com', why: 'preferred', resumed: 'no' },
      { id: 'a5', at: t(18), type: 'assistant', text: 'The test passes now, 200 times in a row.' },
      { id: 'a6', at: t(17), type: 'files', files: [img, { id: 'file-txt', name: 'report.txt', mime: 'text/plain', size: 2048, kind: 'text' }, { id: 'file-gone', name: 'old.pdf', mime: 'application/pdf', size: 1, kind: 'pdf', missing: true }], caption: 'What changed' },
      { id: 'a7', at: t(16), type: 'visual', visual: { tmviz: 1, title: 'Test time', summary: 'Seconds per run, before and after', chart: { type: 'bar', x: { label: 'Run', type: 'category' }, y: { label: 'Seconds', unit: 's' }, series: [{ name: 'upload', points: [{ x: 'before', y: 4.1 }, { x: 'after', y: 1.2 }] }] } }, file: { id: 'file-viz', name: 'time.tmviz.json', mime: 'application/json', size: 400, kind: 'visual' }, summary: 'Seconds per run, before and after' },
      { id: 'a8', at: t(15), type: 'note', text: 'Summary of the chat so far was made' },
      { id: 'a9', at: t(14), type: 'error', text: 'The network of the PC was gone for a moment' },
      { id: 'a10', at: t(13), type: 'hologram', text: 'something newer than this app' },
    ],
    'claude:md': [{ id: 'm1', at: t(125), type: 'user', text: 'Write the release note' }, { id: 'm2', at: t(120), type: 'assistant', text: md }],
    'claude:long': Array.from({ length: 130 }, (_, i) => ({ id: 'l' + i, at: t(400 - i), type: i % 2 ? 'assistant' : 'user', text: (i % 2 ? 'Answer ' : 'Question ') + (i + 1) + (i % 7 === 1 ? '\n\nA second paragraph, long enough to take more than one line on a phone held upright in one hand.' : '') })),
    'claude:ask': [{ id: 'k1', at: t(301), type: 'user', text: 'Clean up the build folder' }],
  };
  const live = {
    'claude:ask': { runId: 'r-ask', phase: 'waiting', accountId: 'acc-work', account: 'work@example.com', startedAt: t(300), text: '', steps: [], ask: { id: 'ask-1', kind: 'permission', tool: 'Bash', detail: 'rm -r build/old' } },
  };
  const background = { 'claude:all': [{ id: 'bg1', type: 'shell', title: 'npm run watch', state: 'running', startedAt: t(12) }] };
  return require('./visuals.cjs')({ accounts, folders, chats, items, live, background, md }, t);
};
