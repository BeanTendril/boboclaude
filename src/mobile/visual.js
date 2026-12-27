// A chart or flow chart that Claude showed as <name>.tmviz.json (Dec 27, 2026; docs/visuals.md): checked here, drawn by the phone. The file is
// somebody else's text, so nothing of it is passed on as it came: a new object is made from the fields we know, and one broken rule refuses it all.
const MAX = { bytes: 256 * 1024, series: 20, points: 5000, nodes: 200, edges: 400, text: 300, controls: 8, tags: 20 };
const CHARTS = ['bar', 'line', 'area', 'scatter', 'pie']; const SHAPES = ['box', 'round', 'diamond'];
class Bad extends Error {}
const bad = (why) => { throw new Bad(why); };
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const INVISIBLE = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g; // control signs, and the ones that turn text around
function text(v, what, need) {
  if (v === undefined || v === null || v === '') { if (need) bad(`${what} is missing`); return ''; }
  if (typeof v !== 'string') bad(`${what} is not text`);
  if (v.length > MAX.text) bad(`${what} is longer than ${MAX.text} characters`);
  const t = v.replace(INVISIBLE, '').trim(); if (need && !t) bad(`${what} is missing`); return t;
}
const oneOf = (v, list, first, what) => (v === undefined ? first : list.includes(v) ? v : bad(`${what} is not one of ${list.join(', ')}`));
const listOf = (v, what, max, min = 0) => (!Array.isArray(v) ? bad(`${what} is not a list`) : v.length > max ? bad(`more than ${max} ${what}`) : v.length < min ? bad(`${what} is empty`) : v);
const number = (v, what) => (typeof v === 'number' && Number.isFinite(v) ? v : bad(`${what} is not a number`));
const DATE = /^\d{4}-\d\d(-\d\d(T\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)?)?)?$/;

function xOf(v, type) {
  if (type === 'number') return number(v, 'an x value');
  if (type === 'category') return text(typeof v === 'number' && Number.isFinite(v) ? String(v) : v, 'an x value', true);
  if (typeof v === 'number') return Math.abs(number(v, 'an x value')) <= 8.64e15 ? v : bad('an x value is not a time');
  const t = typeof v === 'string' && DATE.test(v) ? Date.parse(v) : NaN; return Number.isNaN(t) ? bad('an x value is not a time') : t;
}
function chartOf(c) {
  if (!isObj(c)) bad('chart is not an object');
  const type = CHARTS.includes(c.type) ? c.type : bad(`chart.type is not one of ${CHARTS.join(', ')}`);
  const ax = isObj(c.x) ? c.x : {}; const ay = isObj(c.y) ? c.y : {};
  const x = { label: text(ax.label, 'chart.x.label'), type: oneOf(ax.type, ['category', 'number', 'time'], 'category', 'chart.x.type') };
  const y = { label: text(ay.label, 'chart.y.label'), unit: text(ay.unit, 'chart.y.unit') };
  let points = 0;
  const series = listOf(c.series, 'series', MAX.series, 1).map((s) => {
    if (!isObj(s)) bad('a series is not an object');
    points += listOf(s.points, 'points', MAX.points).length; if (points > MAX.points) bad(`more than ${MAX.points} points`);
    return { name: text(s.name, 'the name of a series'), points: s.points.map((p) => {
      if (!isObj(p)) bad('a point is not an object');
      const out = { x: xOf(p.x, x.type), y: number(p.y, 'a y value') }; if (type === 'pie' && out.y < 0) bad('a pie has no room for a negative value');
      const note = text(p.note, 'a note'); if (note) out.note = note;
      if (p.tags !== undefined) {
        if (!isObj(p.tags)) bad('tags is not an object'); const tags = Object.entries(p.tags); if (tags.length > MAX.tags) bad(`more than ${MAX.tags} tags on a point`);
        out.tags = Object.fromEntries(tags.map(([k, v]) => [text(k, 'the name of a tag', true), text(typeof v === 'number' || typeof v === 'boolean' ? String(v) : v, 'a tag', true)]));
      }
      return out;
    }) };
  });
  if (!points) bad('there are no points'); if (type === 'pie' && series.length > 1) bad('a pie has one series');
  return { type, x, y, series };
}
function controlsOf(list, chart) {
  if (list === undefined) return [];
  return listOf(list, 'controls', MAX.controls).map((c) => {
    if (!isObj(c)) bad('a control is not an object'); const label = text(c.label, 'the label of a control');
    if (c.type === 'filter') { const tag = text(c.tag, 'the tag of a filter', true); if (!chart.series.some((s) => s.points.some((p) => p.tags && Object.hasOwn(p.tags, tag)))) bad('a filter names a tag that no point has'); return { type: 'filter', tag, label }; }
    if (c.type === 'range') { const axis = c.axis === 'x' || c.axis === 'y' ? c.axis : bad('the axis of a range is not x or y'); if (axis === 'x' && chart.x.type === 'category') bad('a range on x needs numbers or times'); return { type: 'range', axis, label }; }
    return bad('a control is not a filter or a range');
  });
}
function flowOf(f) {
  if (!isObj(f)) bad('flow is not an object'); const ids = new Set();
  const nodes = listOf(f.nodes, 'nodes', MAX.nodes, 1).map((n) => {
    if (!isObj(n)) bad('a node is not an object'); const id = text(n.id, 'the id of a node', true); if (ids.has(id)) bad('two nodes have the same id'); ids.add(id);
    return { id, label: text(n.label, 'the label of a node') || id, shape: oneOf(n.shape, SHAPES, 'box', 'the shape of a node') };
  });
  const edges = f.edges === undefined ? [] : listOf(f.edges, 'edges', MAX.edges).map((e) => {
    if (!isObj(e)) bad('an edge is not an object'); const from = text(e.from, 'the start of an edge', true); const to = text(e.to, 'the end of an edge', true);
    if (!ids.has(from) || !ids.has(to)) bad('an edge names a node that is not there'); return { from, to, label: text(e.label, 'the label of an edge') };
  });
  return { direction: oneOf(f.direction, ['TB', 'LR'], 'TB', 'flow.direction'), nodes, edges };
}
// -> { visual } | { error, summary }: summary is what the file says about itself, when it could be read
function parse(raw) {
  let summary = '';
  try {
    if (typeof raw !== 'string' || !raw) bad('the file is empty'); if (Buffer.byteLength(raw, 'utf8') > MAX.bytes) bad('the file is larger than 256 KB');
    let o; try { o = JSON.parse(raw.replace(/^\ufeff/, '')); } catch { bad('the file is not JSON'); }
    if (!isObj(o)) bad('the file is not an object');
    if (typeof o.summary === 'string') summary = o.summary.slice(0, MAX.text).replace(INVISIBLE, '').trim();
    if (o.tmviz !== 1) bad('"tmviz" is not 1');
    const visual = { tmviz: 1, title: text(o.title, 'title'), summary: text(o.summary, 'summary', true) };
    if ((o.chart === undefined) === (o.flow === undefined)) bad('there is not exactly one of "chart" and "flow"');
    if (o.chart !== undefined) { visual.chart = chartOf(o.chart); visual.controls = controlsOf(o.controls, visual.chart); } else visual.flow = flowOf(o.flow);
    const ask = text(o.ask, 'ask'); if (ask) visual.ask = ask;
    return { visual };
  } catch (e) { if (!(e instanceof Bad)) return { error: 'the file could not be read', summary }; return { error: e.message, summary }; }
}
module.exports = { parse, MAX };
