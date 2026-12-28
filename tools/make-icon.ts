// El ícono del editor: el logo del motor, en los formatos de cada sistema. Se guarda en el repo (apps/editor/build).
// Uso: npx tsx tools/make-icon.ts
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { ICON_SIZES, icns, ico } from '../apps/editor/electron/icons';
import { root } from '../tests/util';

const svg = fs.readFileSync(path.join(root, 'node_modules/tenfold-engine/src/brand/logo.svg')).toString('base64'), out = path.join(root, 'apps/editor/build');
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
await browser.close();
