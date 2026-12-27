// Which chat started this one, read from the head of its history file (Dec 27, 2026).
const test = require('node:test'); const assert = require('node:assert');
const { startedBy } = require('../src/group.js');
const line = (text) => JSON.stringify({ type: 'user', message: { role: 'user', content: text } });

test('the header of a started chat names its parent', () => {
  assert.equal(startedBy(line('[Tasmeer Multi: message from the chat "Lead (x)" (mixed:cae87259a2a0), which started this chat for this task.]\n\ndo it')), 'mixed:cae87259a2a0');
});
test('an ordinary chat, a later message and a quoted header have none', () => {
  assert.equal(startedBy(line('hello')), '');
  assert.equal(startedBy(line('[Tasmeer Multi: message from the chat "A" (claude:ab-12).]\n\nhi')), '');
  assert.equal(startedBy(line('look: [Tasmeer Multi: message from the chat "A" (claude:ab-12), which started this chat for this task.]')), '');
});
