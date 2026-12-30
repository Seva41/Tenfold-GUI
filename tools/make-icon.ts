// El ícono del editor (apps/editor/src/lib/brand.ts) en los formatos de cada sistema, y el logo del README. Se guardan en el repo.
// Uso: npx tsx tools/make-icon.ts
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { ICON_SIZES, icns, ico } from '../apps/editor/electron/icons';
import { badge, BARE, GROUND, ON_BADGE, pointer } from '../apps/editor/src/lib/brand';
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

// El de macOS 26 en adelante, en el formato de Icon Composer: fondo y dibujo aparte, con su versión oscura. Con un `.icns` solo,
// el sistema oscurece el fondo por su cuenta y los pliegues oscuros se pierden.
const apple = path.join(out, 'icon.icon'), solid = (hex: string) => ({ solid: `srgb:${[1, 3, 5].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(5)).join(',')},1.00000` });
fs.mkdirSync(path.join(apple, 'Assets'), { recursive: true });
for (const [name, tones] of [['light', ON_BADGE], ['dark', BARE]] as const) fs.writeFileSync(path.join(apple, `Assets/${name}.svg`), `${pointer(tones).replace('width="512" height="512"', 'width="1024" height="1024"')}\n`);
fs.writeFileSync(path.join(apple, 'icon.json'), `${JSON.stringify({
  'fill-specializations': [{ value: solid(GROUND.light) }, { appearance: 'dark', value: solid(GROUND.dark) }],
  groups: [{ layers: [{ glass: false, name: 'pointer', 'image-name-specializations': [{ value: 'light.svg' }, { appearance: 'dark', value: 'dark.svg' }] }], shadow: { kind: 'none', opacity: 0 }, specular: false, translucency: { enabled: false, value: 0 } }],
  'supported-platforms': { squares: ['macOS'] },
}, null, 2)}\n`);
await browser.close();
