// Draws the app icon, favicon, Android adaptive icon layers, splash image and
// social share image from the Mercer Island Beach Club logo
// (assets/images/brand/club-logo-white.png, taken from mibeachclub.com): the
// club's swirl on a club-navy square, and the full logo on the share image.
//
// Needs Playwright with Chromium (not an app dependency):
//   npm i -g playwright && npx playwright install chromium
//   node scripts/make-icons.mjs
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const NAVY = '#282B73';
const LOGO = `data:image/png;base64,${readFileSync(join(root, 'assets/images/brand/club-logo-white.png')).toString('base64')}`;
/** The logo is 558 x 122; its round swirl sits in the 121 x 121 box at x 2. */
const LOGO_W = 558;
const LOGO_H = 122;
const SWIRL = { x: 2, y: 0, size: 121 };

/**
 * The logo is small, so when it's drawn large its soft edges are blurred a
 * touch and then sharpened back into crisp ones.
 */
const CRISP = `<filter id="crisp" color-interpolation-filters="sRGB">
  <feGaussianBlur stdDeviation="0.6"/>
  <feComponentTransfer><feFuncA type="linear" slope="6" intercept="-2.5"/></feComponentTransfer>
</filter>`;

/** The swirl, scaled to `size` and centred on a `w` x `h` page; `bg` fills the page (or leaves it clear). */
function swirl({ w, h, size, bg = NAVY }) {
  const s = size / SWIRL.size;
  const x = (w - size) / 2 - SWIRL.x * s;
  const y = (h - size) / 2 - SWIRL.y * s;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs>${CRISP}<clipPath id="c"><rect x="${(w - size) / 2}" y="${(h - size) / 2}" width="${size}" height="${size}"/></clipPath></defs>
    ${bg ? `<rect width="${w}" height="${h}" fill="${bg}"/>` : ''}
    <g clip-path="url(#c)"><image href="${LOGO}" x="${x}" y="${y}" width="${LOGO_W * s}" height="${LOGO_H * s}"
      ${size > 64 ? 'filter="url(#crisp)"' : ''}/></g></svg>`;
}

/** The share image: the full white logo and "SWIM LESSONS" on club navy. */
function share() {
  const w = 1200;
  const h = 630;
  const lw = 900;
  const lh = (LOGO_H * lw) / LOGO_W;
  const x = (w - lw) / 2;
  const y = 200;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs>${CRISP}</defs>
    <rect width="${w}" height="${h}" fill="${NAVY}"/>
    <image href="${LOGO}" x="${x}" y="${y}" width="${lw}" height="${lh}" filter="url(#crisp)"/>
    <rect x="${x}" y="${y + lh + 36}" width="${lw}" height="4" fill="#FFFFFF"/>
    <text x="${w / 2}" y="${y + lh + 100}" text-anchor="middle" fill="#FFFFFF"
      font-family="Helvetica, Arial, sans-serif" font-weight="800" font-size="44" letter-spacing="12">SWIM LESSONS</text></svg>`;
}

const outputs = [
  // Full-bleed square: the stores and the browser add their own corner rounding.
  ['assets/images/icon.png', swirl({ w: 1024, h: 1024, size: 634 })],
  ['assets/images/favicon.png', swirl({ w: 48, h: 48, size: 36 })],
  ['public/favicon.png', swirl({ w: 48, h: 48, size: 36 })],
  ['public/apple-touch-icon.png', swirl({ w: 180, h: 180, size: 112 })],
  // Android adaptive icon: the swirl sits inside the 66% safe zone over a navy layer.
  ['assets/images/android-icon-foreground.png', swirl({ w: 512, h: 512, size: 205, bg: '' })],
  ['assets/images/android-icon-background.png', swirl({ w: 512, h: 512, size: 0 })],
  ['assets/images/android-icon-monochrome.png', swirl({ w: 432, h: 432, size: 173, bg: '' })],
  // Splash: the navy square on the pale splash background (set in app.json).
  ['assets/images/splash-icon.png', swirl({ w: 512, h: 512, size: 317 })],
  // Link previews (og:image).
  ['public/og-image.png', share()],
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
