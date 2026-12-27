// Made-up visuals, pictures, pages and files for the mock host (Dec 27, 2026): one chat with every kind there is, and the bytes behind them.
// The visuals go through the PC's own check (src/mobile/visual.js), so the phone gets what a real PC would send.
const fs = require('fs'); const path = require('path'); const zlib = require('zlib');
const { parse } = require('../../src/mobile/visual.js');
const example = (n) => fs.readFileSync(path.join(__dirname, '..', '..', 'test', 'fixtures', 'tmviz', n + '.tmviz.json'), 'utf8');

function png(w, h, at) { // at(x, y) -> [r, g, b, a]
  const crc = (b) => zlib.crc32(b); const part = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); const o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rows.set(at(x, y), y * (w * 4 + 1) + 1 + x * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', zlib.deflateSync(rows)), part('IEND', Buffer.alloc(0))]);
}
const hills = png(900, 600, (x, y) => { const h = 330 + 90 * Math.sin(x / 110) + 35 * Math.sin(x / 37); return y < h ? [120 + y / 5, 170 + y / 8, 225, 255] : [40, 110 - (y - h) / 6, 70, 255]; });
const ring = png(300, 300, (x, y) => { const d = Math.hypot(x - 150, y - 150); return d < 140 && d > 90 ? [106, 76, 226, 255] : [0, 0, 0, 0]; });
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" font-family="sans-serif" font-size="13"><rect width="320" height="180" rx="8" fill="#eef3fb"/><g fill="#fff" stroke="#257de0" stroke-width="2"><rect x="20" y="65" width="80" height="50" rx="6"/><rect x="220" y="65" width="80" height="50" rx="6"/></g><path d="M102 90h108" stroke="#d9541a" stroke-width="2.5"/><path d="M218 90l-10 -5v10z" fill="#d9541a"/><g text-anchor="middle" fill="#18181b"><text x="60" y="94">Phone</text><text x="260" y="94">PC</text><text x="160" y="80">HTTPS</text></g></svg>`;
const PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Counter</title><style>body{font:18px sans-serif;padding:24px;background:#f4f1ea}button{font-size:20px;padding:12px 20px}</style><h1>A small page</h1><p>It counts, and it cannot call home.</p><button onclick="n.textContent=+n.textContent+1">Tap me</button> <b id="n">0</b><p id="net">asking...</p><script>fetch('https://example.com').then(()=>net.textContent='network: yes',()=>net.textContent='network: no')</script>`;

const time = (label, points) => ({ name: label, points });
const v = {
  line: { tmviz: 1, title: 'Visitors in December', summary: 'Mobile passed desktop on the 14th and stayed ahead.', ask: 'What happened to {series} on {x}?',
    chart: { type: 'line', x: { label: 'Day', type: 'time' }, y: { label: 'Visitors' }, series: ['Desktop', 'Mobile'].map((n, s) => time(n, Array.from({ length: 27 }, (_, i) => ({ x: `2026-12-${String(i + 1).padStart(2, '0')}`, y: Math.round(1800 + (s ? i * 75 : 900 - i * 8) + 260 * Math.sin(i * 1.1 + s)), ...(i === 13 && s ? { note: 'the new start page went live' } : {}) })))) }, controls: [{ type: 'range', axis: 'x', label: 'Days' }] },
  area: { tmviz: 1, title: 'Memory while it runs', summary: 'It climbs for a minute, then the cache is emptied.', chart: { type: 'area', x: { label: 'Seconds', type: 'number' }, y: { label: 'Memory', unit: 'MB' }, series: [time('Worker', Array.from({ length: 90 }, (_, i) => ({ x: i, y: Math.round(i < 60 ? 120 + i * 6 + 14 * Math.sin(i / 3) : 180 + 9 * Math.sin(i)) })))] } },
  pie: { tmviz: 1, title: 'Where the time goes', summary: 'More than half of the build is tests.', chart: { type: 'pie', y: { unit: 'min' }, series: [time('Build', [['Tests', 31], ['Compile', 14], ['Pictures', 6], ['Lint', 4], ['Upload', 3]].map(([x, y]) => ({ x, y })))] } },
  crumbs: { tmviz: 1, title: 'Size by folder', summary: 'Eleven folders; the small ones are together.', chart: { type: 'pie', y: { unit: 'MB' }, series: [time('', 'abcdefghijk'.split('').map((x, i) => ({ x: 'folder-' + x, y: 60 - i * 5 })))] } },
  minus: { tmviz: 1, title: 'Change since last week', summary: 'Two went up, three went down.', chart: { type: 'bar', y: { label: 'Change', unit: '%' }, series: [time('', [['search', 12], ['list', -8], ['upload', -21.5], ['start', 4], ['a very long name of a screen', -3]].map(([x, y]) => ({ x, y })))] } },
  many: { tmviz: 1, title: 'Twenty machines', summary: 'All of them slow down in the evening.', chart: { type: 'line', x: { label: 'Hour', type: 'number' }, y: { label: 'Answer time', unit: 'ms' }, series: Array.from({ length: 20 }, (_, s) => time('node-' + (s + 1), Array.from({ length: 12 }, (_, i) => ({ x: i * 2, y: Math.round(100 + s * 22 + i * i * 2 + 12 * Math.sin(i + s)) })))) } },
  cloud: { tmviz: 1, title: 'Five thousand requests', summary: 'Two groups: from the cache and from the disk.', chart: { type: 'scatter', x: { label: 'Size (KB)', type: 'number' }, y: { label: 'Time', unit: 'ms' }, series: ['cache', 'disk'].map((n, s) => time(n, Array.from({ length: 2500 }, (_, i) => ({ x: +(1 + ((i * 7919) % 1000) / 10).toFixed(1), y: +(20 + s * 160 + ((i * 104729) % 1000) / (s ? 6 : 12) + i / 60).toFixed(1) })))) } },
  wide: { tmviz: 1, title: 'From commit to phone', summary: 'Two ways lead to the phone; a failed check goes back to the start.', flow: { direction: 'LR', nodes: [['a', 'Commit', 'round'], ['b', 'Build'], ['c', 'Checks pass?', 'diamond'], ['d', 'Sign the APK'], ['e', 'Test on the emulator, light and dark, with large letters'], ['f', 'On the phone', 'round']].map(([id, label, shape]) => ({ id, label, ...(shape ? { shape } : {}) })), edges: [['a', 'b'], ['b', 'c'], ['c', 'd', 'yes'], ['c', 'e', 'only screens'], ['c', 'a', 'no'], ['d', 'f'], ['e', 'f'], ['e', 'e', 'again']].map(([from, to, label]) => ({ from, to, ...(label ? { label } : {}) })) } },
};
const texts = { bars: example('bar-filter'), scatter: example('scatter-range'), flow: example('flow'), ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, JSON.stringify(x)])) };

module.exports = function visuals(db, t) {
  const bytes = db.bytes = new Map(); const file = (id, name, mime, kind, b, more = {}) => { if (b) bytes.set('vf-' + id, Buffer.from(b)); return { id: 'vf-' + id, name, mime, size: b ? b.length : 0, kind, ...more }; };
  const items = [{ id: 'v0', at: t(59), type: 'user', text: 'Show me everything you can draw', files: [] }]; const add = (min, x) => items.push({ id: 'v' + items.length, at: t(min), ...x });
  Object.entries(texts).forEach(([k, text], i) => { const r = parse(text); if (!r.visual) throw new Error(k + ': ' + r.error); add(58 - i, { type: 'visual', visual: r.visual, file: file(k, k + '.tmviz.json', 'application/json', 'visual', text), summary: r.visual.summary }); });
  add(40, { type: 'visual', visual: null, file: file('broken', 'broken.tmviz.json', 'application/json', 'visual', '{"tmviz":1,"summary":"Sales by month, but one value is missing","chart":{}}'), summary: 'Sales by month, but one value is missing' });
  add(39, { type: 'files', caption: 'The pictures', files: [file('hills', 'hills.png', 'image/png', 'image', hills), file('ring', 'ring.png', 'image/png', 'image', ring), file('way', 'way.svg', 'image/svg+xml', 'svg', SVG)] });
  add(38, { type: 'files', caption: 'A page that counts, and the rest', files: [file('page', 'counter.html', 'text/html', 'html', PAGE), file('log', 'build.log', 'text/plain', 'text', Array.from({ length: 300 }, (_, i) => `${i + 1}  compiled module ${i}`).join('\n')), file('pdf', 'report.pdf', 'application/pdf', 'pdf', '%PDF-1.4 made up'),
    file('app', 'game.apk', 'application/vnd.android.package-archive', 'other', 'PK made up'), file('slow', 'video.mp4', 'video/mp4', 'other', Buffer.alloc(3e6, 1)), { ...file('huge', 'disk.img', 'application/octet-stream', 'other', 'x'), size: 60e6 }, file('fake', 'not-a-picture.png', 'image/png', 'image', 'words')] });
  add(37, { type: 'files', caption: 'Last month, before the clean-up', files: [file('gone', 'november.tmviz.json', 'application/json', 'visual', null, { missing: true })] });
  add(36, { type: 'assistant', text: 'These are all the kinds.' });
  db.items['claude:visuals'] = items;
  // as src/mobile/files.js does it: each file a chat showed once, newest first
  db.artifacts = (key) => { const all = []; for (const c of db.chats) { if (key && c.key !== key) continue; const m = new Map(); for (const i of db.items[c.key] || []) if (i.type === 'files' || i.type === 'visual') for (const f of i.files || [i.file]) { m.delete(f.id); m.set(f.id, { id: 'a:' + f.id, key: c.key, chatTitle: c.title, file: f, title: i.visual?.title || f.name, summary: i.summary || i.caption || '', at: i.at }); } all.push(...m.values()); } return all.sort((a, b) => b.at - a.at); };
  return db;
};
Object.assign(module.exports, { hills, SVG, PAGE }); // for gateway-files.cjs
