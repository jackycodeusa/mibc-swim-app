// Draws the MIBC Swim mark (a navy square with "MIBC" and a wave line) and
// saves it as the app icon, favicon, Android adaptive icon layers, splash
// image and social share image.
//
// Needs Playwright with Chromium (not an app dependency):
//   npm i -g playwright && npx playwright install chromium
//   node scripts/make-icons.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const NAVY = '#1E3A6D';
const SOFT_BLUE = '#E4EAF5';
const WAVE = '#9DB6E0';
const FONT = `-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif`;

/** The mark itself, drawn in a 100x100 box. `fg` is the text and wave colour; `bg` the square (or none). */
function mark({ bg = NAVY, fg = '#FFFFFF', wave = WAVE } = {}) {
  return `
    ${bg ? `<rect x="0" y="0" width="100" height="100" fill="${bg}"/>` : ''}
    <text x="50" y="54" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="27"
      letter-spacing="1" fill="${fg}">MIBC</text>
    <path d="M18 70 q8 -7 16 0 t16 0 t16 0 t16 0" fill="none" stroke="${wave}" stroke-width="5"
      stroke-linecap="square" stroke-linejoin="miter"/>`;
}

/** An SVG page of `w` x `h` with the mark scaled to `size` and centred, on `page` colour (or transparent). */
function svg({ w, h, size, page, extra = '', ...opts }) {
  const x = (w - size) / 2;
  const y = (h - size) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    ${page ? `<rect width="${w}" height="${h}" fill="${page}"/>` : ''}
    <g transform="translate(${x} ${y}) scale(${size / 100})">${mark(opts)}</g>${extra}</svg>`;
}

const outputs = [
  // Full-bleed square: the stores and the browser add their own corner rounding.
  ['assets/images/icon.png', svg({ w: 1024, h: 1024, size: 1024 })],
  ['assets/images/favicon.png', svg({ w: 48, h: 48, size: 48 })],
  ['public/favicon.png', svg({ w: 48, h: 48, size: 48 })],
  ['public/apple-touch-icon.png', svg({ w: 180, h: 180, size: 180 })],
  // Android adaptive icon: the mark sits inside the 66% safe zone over a soft-blue layer.
  ['assets/images/android-icon-foreground.png', svg({ w: 512, h: 512, size: 300 })],
  ['assets/images/android-icon-background.png', svg({ w: 512, h: 512, size: 0, page: SOFT_BLUE, bg: '' })],
  ['assets/images/android-icon-monochrome.png', svg({ w: 432, h: 432, size: 250, bg: '', fg: '#FFFFFF', wave: '#FFFFFF' })],
  // Splash: the navy square on the soft-blue splash background (set in app.json).
  ['assets/images/splash-icon.png', svg({ w: 512, h: 512, size: 512 })],
  // Link previews (og:image).
  [
    'public/og-image.png',
    svg({
      w: 1200,
      h: 630,
      size: 300,
      page: SOFT_BLUE,
      extra: `<text x="600" y="560" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="44" fill="${NAVY}">MIBC Swim Lessons</text>`,
    }).replace('translate(450 165)', 'translate(450 120)'),
  ],
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, markup] of outputs) {
  const w = Number(/width="(\d+)"/.exec(markup)[1]);
  const h = Number(/height="(\d+)"/.exec(markup)[1]);
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<html><body style="margin:0;background:transparent">${markup}</body></html>`);
  const out = join(root, file);
  mkdirSync(dirname(out), { recursive: true });
  await page.locator('svg').screenshot({ path: out, omitBackground: true });
  console.log('wrote', file, `${w}x${h}`);
}
await browser.close();
