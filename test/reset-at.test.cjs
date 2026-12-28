// When a chat a limit stopped carries on (Dec 28, 2026; src/schedhub.js): fresh numbers that show room again must not
// push the time out to the weekly reset.
const test = require('node:test');
const assert = require('node:assert/strict');
const { resetAt } = require('../src/schedhub');
const H = 3600e3; const week = { label: 'Weekly', used: 18, resetsAt: 150 * H };

test('the time of the stop is kept once the 5 hours came back; a used-up window still moves it', () => {
  const stop = { at: 0 };
  assert.equal(resetAt({ windows: [{ label: '5-hour', used: 100, resetsAt: 2 * H }, week] }, stop), 2 * H);
  assert.equal(resetAt({ windows: [{ label: '5-hour', used: 0, resetsAt: 0 }, week] }, { ...stop, resetAt: 2 * H }), 2 * H, 'not the week');
  assert.equal(resetAt({ windows: [{ label: '5-hour', used: 100, resetsAt: 2 * H }, { ...week, used: 100 }] }, { ...stop, resetAt: 2 * H }), 150 * H);
  assert.equal(resetAt({ windows: [] }, stop), 0);
});
