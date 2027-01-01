// When a chat a limit stopped carries on (Dec 28, 2026; src/schedhub.js): fresh numbers that show room again must not
// push the time out to the weekly reset.
const test = require('node:test');
const assert = require('node:assert/strict');
const { resetAt, isBack } = require('../src/schedhub');
const H = 3600e3; const week = { label: 'Weekly', used: 18, resetsAt: 150 * H };

test('the time of the stop is kept once the 5 hours came back; a used-up window still moves it', () => {
  const stop = { at: 0 };
  assert.equal(resetAt({ windows: [{ label: '5-hour', used: 100, resetsAt: 2 * H }, week] }, stop), 2 * H);
  assert.equal(resetAt({ windows: [{ label: '5-hour', used: 0, resetsAt: 0 }, week] }, { ...stop, resetAt: 2 * H }), 2 * H, 'not the week');
  assert.equal(resetAt({ windows: [{ label: '5-hour', used: 100, resetsAt: 2 * H }, { ...week, used: 100 }] }, { ...stop, resetAt: 2 * H }), 150 * H);
  assert.equal(resetAt({ windows: [] }, stop), 0);
});

// Dec 30, 2026: with an account checked after its reset, the numbers name only the next one, hours away
test('an account whose window began again since the stop is back, not at its next reset', () => {
  const five = (used, resetsAt, at = 0) => ({ at, windows: [{ label: '5-hour', used, resetsAt }, week] }); const stop = { at: 3 * H };
  assert.equal(resetAt(five(7, 9 * H), stop), stop.at, 'its 5 hours run since 4:00');
  assert.equal(resetAt(five(60, 6 * H), stop), 6 * H, 'the same 5 hours as at the stop: room in them proves nothing');
  assert.equal(resetAt(five(0, 0, 4.1 * H), stop), stop.at, 'checked after the stop, and no 5 hours run'); assert.equal(resetAt(five(0, 0, 4.1 * H), { ...stop, resetAt: 4 * H }), stop.at, 'the same at every check');
  assert.equal(resetAt(five(0, 0, 2 * H), stop), 150 * H, 'numbers from before the stop say nothing');
  assert.equal(resetAt({ windows: [{ label: '5-hour', used: 60, resetsAt: 6 * H }, { ...week, used: 1, resetsAt: 171.5 * H }] }, stop), stop.at, 'the week began again');
  assert.equal(isBack(five(100, 5 * H), 3 * H, 4 * H), false); assert.equal(isBack(five(100, 5 * H), 3 * H, 5 * H), true); assert.equal(isBack(null, 3 * H, 900 * H), false, 'no numbers: not known');
});
