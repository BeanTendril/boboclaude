// Ctrl+F finds words in the open chat (Dec 28, 2026; src/ui/find.js). Needs a real browser: TM_E2E=1.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

test('Ctrl+F opens a find line in the chat, counts and highlights, Esc closes', { skip: process.env.TM_E2E !== '1' && 'needs a real browser: set TM_E2E=1', timeout: 120000 }, async () => {
  const ctx = await require('./helpers/browser.cjs').launch({ viewport: { width: 1280, height: 860 } });
  try {
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(pathToFileURL(path.join(__dirname, '..', 'src', 'app.html')).href + '?demo=chat-long');
    await page.waitForFunction(() => window.__demoReady === true, null, { timeout: 60000 });
    await page.keyboard.press('Control+f');
    await page.fill('#findbar input', 'the');
    const state = () => page.evaluate(() => ({ count: document.querySelector('#findbar span').textContent, marks: CSS.highlights.get('find')?.size || 0, open: !document.querySelector('#findbar').hidden }));
    const a = await state(); assert.ok(a.marks > 1, JSON.stringify(a)); assert.equal(a.count, `${a.marks}/${a.marks}`);
    await page.keyboard.press('Enter'); assert.equal((await state()).count, `${a.marks - 1}/${a.marks}`);
    await page.keyboard.press('Escape'); assert.deepEqual(await state(), { count: `${a.marks - 1}/${a.marks}`, marks: 0, open: false });
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});
