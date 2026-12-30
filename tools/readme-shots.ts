// Las imágenes del README y de `.github/social-preview.png`, sacadas de la app de verdad con la aldea de ejemplo, en inglés.
// Se guardan en el repo: rehacerlas cuando cambie la interfaz. Antes: `npm run build`.
// Uso: npx tsx tools/readme-shots.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron, chromium } from 'playwright';
import { badge, BRAND_NAME } from '../apps/editor/src/lib/brand';
import { root } from '../tests/util';
import { endTree, removeTemp } from './processes';

const out = path.join(root, 'docs/images'), tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tenfold-shots-')));
fs.mkdirSync(out, { recursive: true }); fs.mkdirSync(path.join(tmp, 'pick'));
const app = await _electron.launch({ args: [path.join(root, 'apps/editor'), '--lang=en'], env: { ...process.env as Record<string, string>, TENFOLD_USER_DATA: path.join(tmp, 'data'), TENFOLD_PICK: path.join(tmp, 'pick') } });
try {
  const page = await app.firstWindow(), wait = (ms: number) => page.waitForTimeout(ms);
  page.setDefaultTimeout(15000);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setContentSize(1440, 900); });
  const shot = (name: string) => page.screenshot({ path: path.join(out, `${name}.png`), scale: 'css' });
  const nav = (i: number) => page.locator('nav button').nth(i).click(), look = async (mode: 'light' | 'dark') => { await page.emulateMedia({ colorScheme: mode }); await wait(150); };
  await page.waitForSelector('main'); await page.evaluate(() => { localStorage.setItem('lang', 'en'); }); await page.reload(); await page.waitForSelector('main');
  await page.locator('.choice').nth(1).click(); await page.fill('#new-name', 'Example Village'); await page.click('dialog button.primary'); await page.waitForSelector('.studio'); await wait(900);

  // Un evento abierto sobre el mapa, en claro y en oscuro: la portada.
  await page.locator('.search').click(); await page.keyboard.type('elder'); await wait(200); await page.keyboard.press('Enter'); await wait(400);
  if (!await page.locator('.cmd[aria-expanded="true"]').count()) await page.locator('.event-cmds .cmd').first().click();
  for (const mode of ['dark', 'light'] as const) { await look(mode); await wait(300); await shot(`maps-${mode}`); }

  // Mil combates contra el jefe.
  await nav(3); await page.getByRole('tab', { name: 'Troops' }).click(); await page.locator('.list-body li button', { hasText: 'Slime King' }).click(); await page.getByRole('button', { name: 'Simulate' }).click(); await wait(500);
  await page.waitForFunction(() => document.querySelector('.sim-head')?.hasAttribute('data-busy') === false && document.querySelectorAll('.charts .chart')[0]?.querySelectorAll('tbody tr').length === 9); await wait(500); await shot('simulator');

  await nav(6); await page.waitForSelector('.preview [data-ready] iframe[data-on]'); await page.locator('.looks button').nth(1).click(); await wait(2200); await shot('interface');
  await nav(8); await wait(400); await page.locator('.cut-bar input').fill('1.75'); await wait(400); await shot('cinematics');

  // El juego: el combate de verdad, sin el aviso de las teclas.
  await nav(3); await page.getByRole('tab', { name: 'Troops' }).click(); await page.locator('.list-body li button', { hasText: 'Slime King' }).click();
  const [game] = await Promise.all([app.waitForEvent('window'), page.getByRole('button', { name: 'Try the battle' }).click()]);
  await game.waitForFunction(() => (window as any).tenfold?.battling(), null, { timeout: 20000 }); await game.waitForTimeout(5500); await game.screenshot({ path: path.join(out, 'battle.png'), scale: 'css' });
} finally { await endTree(app.process()); }

// La tarjeta para compartir el repo (1280×640), con el fondo y la letra de la del motor.
const data = (f: string, type: string) => `data:${type};base64,${fs.readFileSync(path.join(root, f)).toString('base64')}`;
const browser = await chromium.launch(), card = await browser.newPage({ viewport: { width: 1280, height: 640 } });
await card.setContent(`<body style="margin:0;width:1280px;height:640px;overflow:hidden;position:relative;background:linear-gradient(#0a0912,#17112a);font-family:'Trebuchet MS',sans-serif">
  <img src="data:image/svg+xml;base64,${Buffer.from(badge()).toString('base64')}" style="position:absolute;left:72px;top:112px;width:132px">
  <div style="position:absolute;left:72px;top:272px;width:470px;color:#f2eefc;font:bold 62px/1 'Trebuchet MS'">${BRAND_NAME}</div>
  <div style="position:absolute;left:74px;top:362px;width:440px;color:#ee8438;font-size:32px;line-height:1.3">Make 2D turn-based RPGs without writing code</div>
  <div style="position:absolute;left:74px;top:466px;color:#c3bcdc;font-size:26px">macOS · Windows</div>
  <img src="${data('docs/images/maps-dark.png', 'image/png')}" style="position:absolute;left:572px;top:92px;width:900px;border-radius:12px;box-shadow:0 0 0 1px #3a3450"></body>`);
await card.waitForTimeout(200); await card.screenshot({ path: path.join(root, '.github/social-preview.png') });
await browser.close(); removeTemp(tmp);
