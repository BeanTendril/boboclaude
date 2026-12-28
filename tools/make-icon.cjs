// The app's icon (Dec 28, 2026): a friendly face in a chat bubble, "Bobo" above and "babak" below. Written as
// build/icon.ico and src/icon.ico (256, 64, 48, 32, 24 and 16 px; the small ones without the words, which would not read),
// build/icon.png, the web client's icons in src/net/icons, and the Android app's foreground.
// usage: node tools/make-icon.cjs  (draws in a headless Edge; nothing opens on the screen)
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'build');
const FACE = '<path d="M256 92c-100 0-176 68-176 156 0 46 21 87 56 116l-14 64 76-33c18 5 38 8 58 8 100 0 176-67 176-155S356 92 256 92z" fill="#fff6ee"/><circle cx="196" cy="236" r="26" fill="#2b1d17"/><circle cx="316" cy="236" r="26" fill="#2b1d17"/><circle cx="205" cy="227" r="8" fill="#fff"/><circle cx="325" cy="227" r="8" fill="#fff"/><path d="M212 298q44 40 88 0" fill="none" stroke="#2b1d17" stroke-width="20" stroke-linecap="round"/>';
const word = (t, y, size) => `<text x="256" y="${y}" text-anchor="middle" font-family="Segoe UI, sans-serif" font-weight="800" font-size="${size}" fill="#fff6ee">${t}</text>`;
const WORDS = `${word('Bobo', 104, 92)}<g transform="translate(256 268) scale(0.7) translate(-256 -260)">${FACE}</g>${word('babak', 470, 80)}`;
const DEFS = '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e8825c"/><stop offset="1" stop-color="#c4562f"/></linearGradient></defs>';
const svg = (size, ground, inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${size}" height="${size}">${DEFS}${ground}${inner}</svg>`;
const TILE = '<rect width="512" height="512" rx="115" fill="url(#g)"/>';
const inside = (scale, inner) => `<g transform="translate(256 256) scale(${scale}) translate(-256 -256)">${inner}</g>`;
const SVG = svg(256, TILE, WORDS);
const SVG_SMALL = svg(256, TILE, FACE);
const SVG_FULL = svg(512, '<rect width="512" height="512" fill="url(#g)"/>', inside(0.74, WORDS)); // maskable: within the middle 80%
const SVG_ANDROID = svg(432, '', inside(0.6, WORDS)); // the adaptive foreground: within the safe circle
const SIZES = [256, 64, 48, 32, 24, 16];
const WEB = path.join(__dirname, '..', 'src', 'net', 'icons');
const RES = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'res', 'mipmap-xxxhdpi');

// An .ico holding PNG images (Windows Vista and later read these).
function ico(pngs) {
  const head = Buffer.alloc(6); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  const dir = Buffer.alloc(16 * pngs.length); let offset = 6 + dir.length;
  pngs.forEach(({ size, data }, i) => {
    const o = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, o); dir.writeUInt8(size >= 256 ? 0 : size, o + 1); // 0 means 256
    dir.writeUInt8(0, o + 2); dir.writeUInt8(0, o + 3); dir.writeUInt16LE(1, o + 4); dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(data.length, o + 8); dir.writeUInt32LE(offset, o + 12); offset += data.length;
  });
  return Buffer.concat([head, dir, ...pngs.map((p) => p.data)]);
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.TM_BROWSER || 'msedge' });
  const page = await browser.newPage();
  const draw = async (art, size) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<body style="margin:0">${art.replace(/width="\d+" height="\d+"/, `width="${size}" height="${size}"`)}</body>`);
    return page.screenshot({ omitBackground: true });
  };
  const pngs = [];
  for (const size of SIZES) pngs.push({ size, data: await draw(size > 48 ? SVG : SVG_SMALL, size) });
  for (const dir of [OUT, path.join(__dirname, '..', 'src')]) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'icon.ico'), ico(pngs)); fs.writeFileSync(path.join(dir, 'icon.png'), pngs[0].data);
  }
  fs.mkdirSync(WEB, { recursive: true }); fs.mkdirSync(RES, { recursive: true });
  for (const [name, art, size] of [['icon-512.png', SVG, 512], ['icon-192.png', SVG, 192], ['maskable-512.png', SVG_FULL, 512], ['apple-touch-icon.png', SVG_FULL, 180]]) fs.writeFileSync(path.join(WEB, name), await draw(art, size));
  fs.writeFileSync(path.join(RES, 'ic_foreground.png'), await draw(SVG_ANDROID, 432));
  await browser.close();
  console.log('icons written');
})();
