'use strict';
// A new step takes the last blocks out and puts them back. The place you are reading must not move (Dec 31, 2026: it jumped up each time).
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8').replace(/\r\n/g, '\n');
const fn = (name) => { const i = src.indexOf('\nfunction ' + name + '('); assert.ok(i >= 0, name); return src.slice(i, src.indexOf('\n}\n', i) + 3); };

function page({ card = false } = {}) {
  let top = 0; const kids = [];
  const node = (cls, h) => ({ cls, h, dataset: {}, classList: { add() {} }, remove() { const i = kids.indexOf(this); if (i >= 0) kids.splice(i, 1); } });
  const ask = { dataset: { seen: '1' } };
  const log = {
    clientHeight: 800,
    get scrollHeight() { return Math.max(800, kids.reduce((n, k) => n + k.h, 0)); },
    get scrollTop() { top = Math.min(top, this.scrollHeight - 800); return top; }, // as a browser: reading it lays the page out, and a short page moves you up
    set scrollTop(v) { top = Math.max(0, Math.min(v, this.scrollHeight - 800)); },
    append(n) { kids.push(n); },
    querySelector: () => (card ? ask : null),
    querySelectorAll: (q) => kids.filter((k) => (q.includes('.blk') ? k.cls === 'blk' : k.cls === 'live')),
  };
  const blocks = [{ h: 1000 }, { h: 500 }];
  const box = vm.createContext({
    $: () => log, el: () => node('live', 0), cur: { key: 'k', items: [1] }, liveTextAt: {}, landed: '', shownBlocks: 2,
    histItems: () => [], groupItems: () => blocks, blockNode: (b) => node('blk', b.h),
    liveNodes: () => [node('live', 3000)], agentsNodes: () => [], saidNodes: () => [], queueNodes: () => [],
  });
  vm.runInContext(src.match(/\nconst atBottom = .*\n/)[0] + ['toEnd', 'finishLog', 'renderTail'].map(fn).join(''), box);
  blocks.forEach((b) => kids.push(node('blk', b.h))); kids.push(node('live', 3000));
  return { log, tail: () => box.renderTail() };
}

test('reading inside a long running reply: a new step leaves you where you are', () => {
  const { log, tail } = page(); log.scrollTop = 3000;
  tail(); tail(); assert.strictEqual(log.scrollTop, 3000);
});
test('at the end: you stay at the end', () => {
  const { log, tail } = page(); log.scrollTop = 3700;
  tail(); assert.strictEqual(log.scrollTop, 3700);
});
test('a question card already seen: a new step does not move you', () => {
  const { log, tail } = page({ card: true }); log.scrollTop = 3650;
  tail(); assert.strictEqual(log.scrollTop, 3650);
});
