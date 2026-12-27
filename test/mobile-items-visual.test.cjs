// Charts for the phone (Dec 27, 2026; src/mobile/visual.js, docs/visuals.md): the examples are good, and a broken or hostile file is refused whole.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parse, MAX } = require('../src/mobile/visual');

const DIR = path.join(__dirname, 'fixtures', 'tmviz'); const example = (n) => fs.readFileSync(path.join(DIR, n + '.tmviz.json'), 'utf8');
const base = (more = {}, chart = {}) => ({ tmviz: 1, summary: 'Sum', chart: { type: 'line', series: [{ name: 'S', points: [{ x: 'a', y: 1 }] }], ...chart }, ...more });
const refused = (o, why) => { const r = parse(typeof o === 'string' ? o : JSON.stringify(o)); assert.equal(r.visual, undefined, String(why)); assert.match(r.error, why); return r; };
const points = (list, x) => ({ x, series: [{ name: 'S', points: list }] });

test('the three examples are good, and the page for people shows the very same ones', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', 'docs', 'visuals.md'), 'utf8').replace(/\r\n/g, '\n');
  for (const n of ['bar-filter', 'scatter-range', 'flow']) { const t = example(n); const r = parse(t); assert.equal(r.error, undefined); assert.ok(page.includes(t.replace(/\r\n/g, '\n').trim()), n); assert.equal(r.visual.title, JSON.parse(t).title); }
  const bar = parse(example('bar-filter')).visual; assert.deepEqual(bar.controls, [{ type: 'filter', tag: 'os', label: 'System' }]); assert.deepEqual(bar.chart.series[0].points[2], { x: 'Wed', y: 74, note: 'cold cache', tags: { os: 'linux' } });
  assert.equal(parse(example('scatter-range')).visual.ask, 'Why did the request of {x} KB in {series} take {y} ms?'); assert.equal(parse(example('flow')).visual.flow.nodes[1].shape, 'box');
});

test('the example in the tool\'s description is good too', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'mcp', 'tm-tools.cjs'), 'utf8'); const json = /It is data only: (\{.*?\}), or instead of/.exec(src)[1].replace('bar|line|area|scatter|pie', 'bar').replace('category|number|time', 'category');
  assert.equal(parse(json).error, undefined); const flow = /"flow":(\{.*?\]\})\. y is/.exec(src)[1].replace('TB|LR', 'LR').replace('box|round|diamond', 'box').replace('"to":"b"', '"to":"a"'); assert.equal(parse(`{"tmviz":1,"summary":"s","flow":${flow}}`).error, undefined);
});

test('fields nobody knows are left out, not passed on', () => {
  const r = parse(JSON.stringify(base({ script: 'x()', html: '<b>' }, { onclick: 'x', x: { label: 'L', url: 'http://x' } }))).visual; assert.deepEqual(r, { tmviz: 1, title: '', summary: 'Sum', chart: { type: 'line', x: { label: 'L', type: 'category' }, y: { label: '', unit: '' }, series: [{ name: 'S', points: [{ x: 'a', y: 1 }] }] }, controls: [] });
  const p = parse('{"tmviz":1,"summary":"s","__proto__":{"bad":1},"chart":{"type":"bar","series":[{"points":[{"x":"a","y":1,"tags":{"__proto__":"t","constructor":"c"}}]}]}}').visual; assert.equal({}.bad, undefined); assert.equal(p.bad, undefined); assert.equal(Object.getPrototypeOf(p.chart.series[0].points[0].tags), Object.prototype);
});

test('times become milliseconds; numbers stay numbers', () => {
  const t = (x) => parse(JSON.stringify(base({}, points([{ x, y: 1 }], { type: 'time' })))); assert.equal(t('2026-12-26').visual.chart.series[0].points[0].x, Date.UTC(2026, 11, 26)); assert.equal(t('2026-12-26T14:30:00Z').visual.chart.series[0].points[0].x, Date.UTC(2026, 11, 26, 14, 30)); assert.equal(t(5).visual.chart.series[0].points[0].x, 5);
  for (const x of ['yesterday', '2026-99-99', 1e300, null, {}]) assert.ok(t(x).error, String(x)); refused(base({}, points([{ x: '5', y: 1 }], { type: 'number' })), /not a number/);
});

test('broken files: refused, with their summary when it can be read', () => {
  assert.equal(refused(base({ tmviz: 2 }), /tmviz/).summary, 'Sum'); refused('', /empty/); refused('{"tmviz":1,', /not JSON/); refused('[]', /not an object/); refused('null', /not an object/); refused(base({ summary: undefined }), /summary is missing/); refused(base({ summary: 5 }), /not text/);
  refused(base({ flow: { nodes: [{ id: 'a' }] } }), /exactly one/); refused({ tmviz: 1, summary: 's' }, /exactly one/); refused(base({}, { type: 'radar' }), /chart.type/); refused(base({}, { series: [] }), /series is empty/); refused(base({}, points([])), /no points/);
  for (const y of ['1', null, true, undefined]) refused(base({}, points([{ x: 'a', y }])), /y value/); refused('{"tmviz":1,"summary":"s","chart":{"type":"bar","series":[{"points":[{"x":"a","y":1e999}]}]}}', /y value/);
  refused(base({}, { type: 'pie', series: [{ points: [{ x: 'a', y: -1 }] }] }), /negative/); refused(base({}, { type: 'pie', series: [{ points: [{ x: 'a', y: 1 }] }, { points: [] }] }), /one series/);
  refused(base({ controls: [{ type: 'filter', tag: 'os' }] }), /no point has/); refused(base({ controls: [{ type: 'filter', tag: 'toString' }] }), /no point has/); refused(base({ controls: [{ type: 'range', axis: 'x' }] }), /needs numbers/); refused(base({ controls: [{ type: 'button' }] }), /not a filter/); refused(base({ controls: {} }), /not a list/);
  const flow = (nodes, edges) => ({ tmviz: 1, summary: 's', flow: { nodes, edges } }); refused(flow([{ id: 'a' }, { id: 'a' }]), /same id/); refused(flow([{ id: 'a' }], [{ from: 'a', to: 'b' }]), /not there/); refused(flow([{ id: 'a', shape: 'star' }]), /shape/); refused(flow([]), /empty/);
});

test('too much of anything is refused, and what is just allowed is not', () => {
  const many = (n, f) => Array.from({ length: n }, (_, i) => f(i)); const pts = (n) => many(n, (i) => ({ x: i, y: i })); const num = { x: { type: 'number' } };
  assert.ok(parse(JSON.stringify(base({}, { ...num, series: [{ points: pts(MAX.points) }] }))).visual); refused(base({}, { ...num, series: [{ points: pts(2501) }, { points: pts(2500) }] }), /5000 points/); refused(base({}, { ...num, series: many(21, () => ({ points: pts(1) })) }), /20 series/);
  const flow = (n, e) => ({ tmviz: 1, summary: 's', flow: { nodes: many(n, (i) => ({ id: 'n' + i })), edges: many(e, () => ({ from: 'n0', to: 'n1' })) } }); assert.ok(parse(JSON.stringify(flow(200, 400))).visual); refused(flow(201, 0), /200 nodes/); refused(flow(2, 401), /400 edges/);
  assert.ok(parse(JSON.stringify(base({ title: 'x'.repeat(300) }))).visual); refused(base({ title: 'x'.repeat(301) }), /300 characters/); assert.equal(refused(base({ summary: 'x'.repeat(9000) }), /300 characters/).summary.length, 300);
  refused(JSON.stringify(base()) + ' '.repeat(MAX.bytes), /256 KB/); refused(JSON.stringify(base({ junk: '\u00e9'.repeat(MAX.bytes / 2) })), /256 KB/); refused('['.repeat(200000), /not JSON|could not be read/); assert.ok(parse(`{"a":`.repeat(40000)).error);
});

test('signs that turn text around or hide in it are taken out', () => { const v = parse(JSON.stringify(base({ title: 'a\u202eb\u0007c\u200b' }))).visual; assert.equal(v.title, 'abc'); refused(base({ summary: '\u200b\u202e' }), /summary is missing/); });
