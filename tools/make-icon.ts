// El ícono del editor (apps/editor/src/lib/brand.ts) en los formatos de cada sistema, y el logo del README. Se guardan en el repo.
// Uso: npx tsx tools/make-icon.ts
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { ICON_SIZES, icns, ico } from '../apps/editor/electron/icons';
import { badge } from '../apps/editor/src/lib/brand';
import { root } from '../tests/util';

const svg = Buffer.from(badge()).toString('base64'), out = path.join(root, 'apps/editor/build');
const browser = await chromium.launch(), page = await browser.newPage();
/** `margin`: macOS deja aire alrededor de cada ícono; Windows, no. */
async function render(margin: number) {
  const set: Record<number, Uint8Array> = {};
  for (const size of ICON_SIZES) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<body style="margin:0"><img src="data:image/svg+xml;base64,${svg}" style="display:block;box-sizing:border-box;width:${size}px;height:${size}px;padding:${size * margin}px"></body>`);
    set[size] = await page.screenshot({ omitBackground: true });
  }
  return set;
}
const mac = await render(0.098), win = await render(0);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'icon.icns'), icns(mac)); fs.writeFileSync(path.join(out, 'icon.ico'), ico(win)); fs.writeFileSync(path.join(out, 'icon.png'), win[512]);
fs.writeFileSync(path.join(root, 'docs/images/logo.png'), win[256]);
await browser.close();
