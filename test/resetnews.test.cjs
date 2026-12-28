// Which limits came back, and when that may be said (Dec 28, 2026; src/resetnews.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { cameBack, holdFor } = require('../src/resetnews');

test('only a nearly used-up limit that has room again counts; at night the word waits until 6', () => {
  const u = (a, b) => ({ windows: [{ label: '5-hour', used: a }, { label: 'Weekly', used: b }] });
  assert.deepEqual(cameBack(u(100, 40), u(0, 40)), ['5-hour']);
  assert.deepEqual(cameBack(u(60, 95), u(0, 2)), ['Weekly']);
  assert.deepEqual(cameBack(undefined, u(0, 0)), []);
  const at = (h, m = 0) => new Date(2026, 11, 28, h, m).getTime();
  assert.equal(holdFor(at(6)), 0); assert.equal(holdFor(at(21, 59)), 0);
  assert.equal(at(22) + holdFor(at(22)), new Date(2026, 11, 29, 6).getTime());
  assert.equal(at(3) + holdFor(at(3)), at(6));
});
