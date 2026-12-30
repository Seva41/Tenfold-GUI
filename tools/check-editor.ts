// Usa el editor de verdad (Electron con Playwright): crea un proyecto, lo cambia, deshace, guarda, lo juega, nota los
// cambios de afuera, recupera lo que quedó sin guardar y revisa que el juego esté aislado. Antes: `npm run build`.
// Uso: [SIZE=1024x720] [CPU=6] npx tsx tools/check-editor.ts [carpeta de capturas] [working|making|data|finishing|looking|surviving]
import type { ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { _electron, type ElectronApplication, type Page } from 'playwright';
import { parse, validate } from '@tenfold-studio/core';
import { assetsOf, readFiles, root } from '../tests/util';
import { endTree, removeTemp, SLOW } from './processes';

const out = process.argv[2] ?? path.join(root, 'editor-shots');
fs.rmSync(path.join(root, 'editor-shots'), { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tenfold-check-')));
const failures: string[] = [], procs: ChildProcess[] = [];
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${msg}`); if (!ok) failures.push(msg); };

async function launch(name: string, lang = 'es', files: string[] = []): Promise<{ app: ElectronApplication; page: Page; errors: string[]; pick: string }> {
  const pick = path.join(tmp, name);
  fs.mkdirSync(pick, { recursive: true });
  const open = () => _electron.launch({ args: [path.join(root, 'apps/editor'), `--lang=${lang}`, ...(process.env.CI ? ['--enable-unsafe-swiftshader'] : [])], env: { ...process.env as Record<string, string>, TENFOLD_USER_DATA: path.join(tmp, `${name}-data`), TENFOLD_PICK: pick, TENFOLD_PICK_FILES: files.join(path.delimiter) } });
  // Playwright a veces pierde la conexión con una app recién abierta, sobre todo en Windows: se abre de nuevo.
  const app = await open().catch((e: unknown) => { console.log(`(se abre otra vez: ${String(e).split('\n')[0]})`); return open(); });
  procs.push(app.process());
  const page = await app.firstWindow({ timeout: 30000 * SLOW }), errors: string[] = [];
  page.setDefaultTimeout(8000 * SLOW);
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  // `SIZE=1024x720` repite aquí lo que se ve en una pantalla chica, como la de las máquinas de CI.
  const size = process.env.SIZE?.split('x').map(Number);
  if (size) await app.evaluate(({ BrowserWindow }, [w, h]) => { BrowserWindow.getAllWindows()[0].setSize(w, h); }, size);
  await page.waitForSelector('main');
  await page.evaluate(l => { localStorage.setItem('lang', l); }, lang);
  await page.reload(); await page.waitForSelector('main');
  return { app, page, errors, pick };
}
async function shot(page: Page, name: string) {
  for (let n = 1; ; n++) {
    try { await page.screenshot({ path: path.join(out, `${name}.png`), timeout: 30000 * SLOW }); return; } catch (e) {
      // En una máquina recién encendida, Chromium a veces todavía no tiene un cuadro que entregar. Solo ese error se repite.
      if (n === 5 || !String(e).includes('Unable to capture screenshot')) throw e;
      console.log(`(se repite la captura ${name}: ${n})`); await sleep(1000);
    }
  }
}
const theme = async (page: Page, t: 'light' | 'dark') => { await page.emulateMedia({ colorScheme: t }); await page.waitForTimeout(150); };
async function create(page: Page, name: string, example = false) {
  await page.locator('.choice').nth(example ? 1 : 0).click();
  await page.fill('#new-name', name); await page.click('dialog button.primary');
  await page.waitForSelector('.studio');
  await page.waitForTimeout(700);
}
/**
 * Espera a que el juego llegue a algo. Las cinemáticas y los combates avanzan por cuadros dibujados, así que el plazo es del
 * juego y no del reloj: en una máquina lenta se sigue esperando mientras dibuje. Si se detiene, dice cómo quedó.
 */
async function reaches(game: Page, what: string, cond: string) {
  const state = () => game.evaluate(`(() => { const t = window.tenfold, ask = f => { try { return f(); } catch { return null; } }, g = ask(() => t.session().game); return { done: !!ask(() => ${cond}), frame: g?.loop?.frame ?? -1, info: JSON.stringify({ frame: g?.loop?.frame, fps: Math.round(g?.loop?.actualFps ?? 0), page: document.visibilityState, scenes: ask(() => g.scene.getScenes(true).map(s => s.scene.key)), busy: ask(() => t.map().busy), cutaway: ask(() => t.cutaway()) }) }; })()`) as Promise<{ done: boolean; frame: number; info: string }>;
  let s = await state(), frame = s.frame, moved = Date.now();
  const t0 = moved;
  while (!s.done) {
    if (s.frame !== frame) { frame = s.frame; moved = Date.now(); }
    if (Date.now() - moved > 20000 * SLOW || Date.now() - t0 > 60000 * SLOW) throw new Error(`el juego no llegó a: ${what} (${Math.round((Date.now() - t0) / 1000)} s) ${s.info}`);
    await sleep(50); s = await state();
  }
}
/** Pasa el título apretando `key` hasta que se puede caminar: una tecla apretada antes de tiempo se pierde. `CPU=6` frena el juego seis veces. */
async function enterGame(game: Page, key = 'Enter') {
  if (process.env.CPU) await (await game.context().newCDPSession(game)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU) });
  const ready = () => game.evaluate(() => { const m = (window as any).tenfold.map(); return !!m && !m.busy; });
  for (let i = 0; i < 40 * SLOW && !await ready(); i++) { await game.keyboard.press(key, { delay: 40 }); await game.waitForTimeout(400); }
  if (!await ready()) throw new Error('el juego no llegó al mapa');
}
const kill = (app: ElectronApplication) => endTree(app.process());

async function working() {
  const { app, page, errors, pick } = await launch('work');
  await shot(page, '01-welcome');
  await create(page, 'Isla Ñandú');
  const dir = path.join(pick, 'isla-nandu'), manifest = () => JSON.parse(fs.readFileSync(path.join(dir, 'tenfold.json'), 'utf8'));
  check(manifest().name === 'Isla Ñandú' && fs.existsSync(path.join(dir, 'assets/tiles/starter.png')), 'a new project is created in its own folder');
  await shot(page, '02-new-project');
  const before = readFiles(dir);

  await page.locator('nav button').last().click();
  const name = page.locator('[data-field="name"] input');
  await name.fill('Isla Ñandú 2');
  check(await page.locator('.scope').textContent() === 'Isla Ñandú 2', 'a change shows at once');
  await page.click('button[aria-label="Deshacer"]');
  check(await name.inputValue() === 'Isla Ñandú', 'undo brings the name back in one step');
  check(await page.locator('.tools button').nth(2).isDisabled(), 'undoing everything leaves nothing to save');
  await page.click('button[aria-label="Rehacer"]');
  check(await name.inputValue() === 'Isla Ñandú 2', 'redo');
  const pic = page.locator('.picker .map-picture'), box = (await pic.boundingBox())!;
  await pic.scrollIntoViewIfNeeded();
  await pic.click({ position: { x: box.width * (5.5 / 24), y: box.height * (4.5 / 16) } });
  await shot(page, '03-settings');
  await page.locator('.tools button').nth(2).click();
  await page.waitForFunction(() => /Guardado/.test(document.querySelector('footer')!.textContent!));
  const m = manifest(), after = readFiles(dir);
  check(m.name === 'Isla Ñandú 2' && m.start.x === 5 && m.start.y === 4, `saving writes the changes (${m.name}, ${m.start.x}, ${m.start.y})`);
  check(Object.keys(before).every(f => f === 'tenfold.json' || before[f] === after[f]), 'saving leaves every other file byte for byte the same');
  check(!fs.readdirSync(dir).some(f => f.endsWith('.tmp')), 'no temporary files are left');

  // Un número fuera de rango no llega al proyecto.
  const wide = page.locator('[data-field="width"] input');
  await wide.fill('5'); await wide.blur();
  check(Number(await wide.inputValue()) >= 320, `an impossible width is corrected (${await wide.inputValue()})`);
  await page.click('button[aria-label="Deshacer"]');

  // Jugar, con un cambio que todavía no se guardó.
  await name.fill('Sin guardar');
  const [game] = await Promise.all([app.waitForEvent('window'), page.locator('.tools button.primary').click()]);
  const gameErrors: string[] = [];
  game.on('pageerror', e => gameErrors.push(String(e)));
  await reaches(game, 'la primera pantalla', 't?.ui()?.kit');
  check(await game.title() === 'Sin guardar' && manifest().name === 'Isla Ñandú 2', 'Play uses what is on screen, saved or not');
  await game.waitForTimeout(500); await enterGame(game);
  await game.waitForTimeout(800); await shot(game, '04-play');
  check(await game.evaluate(() => (window as any).tenfold.save().x) === 5, 'the game starts where the editor says');
  check(!/error/.test((await page.locator('footer').textContent())!), `playing reports no errors (${await page.locator('footer').textContent()})`);
  const open = await game.evaluate(async () => {
    const tries = ['tenfold-editor://app/', 'tenfold-editor://app/assets-of-project/tiles/starter.png', 'file:///etc/hosts', 'tenfold-game://play/project/assets/..%2f..%2ftenfold.json', 'tenfold-game://play/..%2f..%2fpackage.json', 'tenfold-game://play/project/tenfold.json'], got: string[] = [];
    for (const u of tries) { try { const r = await fetch(u); if (r.ok) got.push(u); } catch { /* cerrado, como tiene que ser */ } }
    return { got, node: typeof (window as any).require !== 'undefined' || typeof (window as any).process !== 'undefined', bridge: 'editor' in window };
  });
  check(!open.got.length && !open.node && !open.bridge, `the game can’t reach the editor, Node or the disk ${open.got.join(' ')}`);
  check(!gameErrors.length, `the game runs without errors ${gameErrors.join(' | ')}`);
  await game.close();
  const seen = errors.length;
  const leaks = await page.evaluate(async () => { const got: string[] = []; for (const u of ['/assets-of-project/..%2ftenfold.json', '/..%2fmain.cjs']) { const r = await fetch(u); if (r.ok) got.push(u); } return got; });
  await page.waitForTimeout(100);
  // Los 404 de estos dos intentos son lo que se espera.
  errors.splice(seen);
  check(!leaks.length, `the editor only serves the project’s own files ${leaks.join(' ')}`);
  check(await page.evaluate(() => (window as any).editor.save({ write: { '../fuera.json': '{}' }, remove: [] }).then(() => false, () => true)) && !fs.existsSync(path.join(pick, 'fuera.json')), 'nothing is written outside the project folder');

  // Alguien cambia un archivo por fuera, con trabajo sin guardar de este lado.
  fs.writeFileSync(path.join(dir, 'tenfold.json'), JSON.stringify({ ...manifest(), author: 'Afuera' }, null, 2));
  await page.waitForSelector('.banner'); await shot(page, '05-outside');
  await page.locator('.tools button').nth(2).click();
  await page.waitForSelector('dialog .files'); await shot(page, '06-conflict');
  check(manifest().author === 'Afuera', 'saving does not overwrite a change made outside');
  await page.locator('dialog .actions button').nth(1).click();
  await page.waitForFunction(() => document.querySelector('.scope')!.textContent === 'Isla Ñandú 2');
  check(await page.locator('[data-field="author"] input').inputValue() === 'Afuera', 'the version on disk can be read again');
  fs.writeFileSync(path.join(dir, 'tenfold.json'), JSON.stringify({ ...manifest(), author: 'Otra vez' }, null, 2));
  await page.waitForFunction(() => document.querySelector<HTMLInputElement>('[data-field="author"] input')!.value === 'Otra vez', null, { timeout: 5000 * SLOW });
  check(true, 'with nothing pending, a change made outside is read by itself');
  await page.waitForTimeout(3200);

  // Se corta la luz con trabajo sin guardar.
  await name.fill('Rescatado'); await page.waitForTimeout(2600);
  await kill(app);
  check(!errors.length, `no errors in the editor ${errors.join(' | ')}`);
  const again = await launch('work');
  await again.page.locator('.recent').first().click();
  await again.page.waitForSelector('.banner'); await shot(again.page, '07-recovery');
  await again.page.locator('.banner button').first().click();
  check(await again.page.locator('.scope').textContent() === 'Rescatado' && !(await again.page.locator('.tools button').nth(2).isDisabled()), 'unsaved work comes back after a crash');
  await kill(again.app);
}

/** Una plantilla de 47 piezas en PNG: camino café sobre pasto, con 3 px de orilla donde no hay vecino. Devuelve también sus vecinos. */
function blobSheet(): { png: Buffer; masks: number[] } {
  const N = 1, E = 2, S = 4, W = 8, NE = 16, SE = 32, SW = 64, NW = 128, masks = Array.from({ length: 256 }, (_, m) => m).filter(m => !((m & NE && (m & (N | E)) !== (N | E)) || (m & SE && (m & (S | E)) !== (S | E)) || (m & SW && (m & (S | W)) !== (S | W)) || (m & NW && (m & (N | W)) !== (N | W))));
  const w = 160, h = 80, raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const m = masks[Math.floor(y / 16) * 10 + Math.floor(x / 16)], u = x % 16, v = y % 16, n = v < 3, s = v > 12, o = u < 3, e = u > 12;
    const land = m !== undefined && !((n && !(m & N)) || (s && !(m & S)) || (o && !(m & W)) || (e && !(m & E)) || (n && e && !(m & NE)) || (s && e && !(m & SE)) || (s && o && !(m & SW)) || (n && o && !(m & NW)));
    raw.set(land ? [150, 100, 50, 255] : [90, 170, 80, 255], y * (w * 4 + 1) + 1 + x * 4);
  }
  const chunk = (type: string, data: Buffer) => { const b = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(b.length + 8); out.writeUInt32BE(data.length, 0); b.copy(out, 4); out.writeUInt32BE(zlib.crc32(b), b.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 6, 0, 0, 0], 8);
  return { png: Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]), masks };
}

/** Un juego chico desde cero: dos mapas, un cofre, una puerta, alguien que habla y una ruta, todo con clics y teclas. */
async function making() {
  const tiled = path.join(tmp, 'tiled'), sheet = path.join(root, 'templates/village/assets/tiles/starter.png');
  fs.mkdirSync(tiled); fs.copyFileSync(sheet, path.join(tiled, 'cueva.png'));
  fs.writeFileSync(path.join(tiled, 'cueva.tmx'), `<?xml version="1.0"?><map orientation="orthogonal" width="4" height="3" tilewidth="16" tileheight="16" infinite="0"><tileset firstgid="1" name="Cueva" tilewidth="16" tileheight="16" tilecount="14" columns="14"><image source="cueva.png" width="224" height="16"/></tileset><layer id="1" name="Piso" width="4" height="3"><data encoding="csv">5,5,5,5,5,3,3,5,5,5,5,5</data></layer></map>`);
  const blob = blobSheet(); fs.writeFileSync(path.join(tiled, 'camino.png'), blob.png);
  const { app, page, errors, pick } = await launch('make', 'es', [path.join(tiled, 'cueva.tmx'), path.join(tiled, 'camino.png')]);
  await create(page, 'Mi juego');
  const dir = path.join(pick, 'mi-juego'), json = (f: string) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), canvas = page.locator('.map-canvas');
  const spot = async (x: number, y: number) => { const [vx, vy, z] = (await canvas.getAttribute('data-view'))!.split(',').map(Number), b = (await canvas.boundingBox())!; return [b.x + vx + (x + 0.5) * z, b.y + vy + (y + 0.5) * z] as const; };
  const tap = async (x: number, y: number) => { await page.mouse.click(...await spot(x, y)); await page.waitForTimeout(40); };
  const pull = async (a: [number, number], b: [number, number]) => { await page.mouse.move(...await spot(...a)); await page.mouse.down(); await page.mouse.move(...await spot(...b), { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(40); };
  const save = async () => { await page.locator('.tools button').nth(2).click(); await page.waitForFunction(() => document.querySelectorAll<HTMLButtonElement>('.tools button')[2].disabled); };
  const clip = (kind: 'copy' | 'paste', text = '') => page.evaluate(([k, s]) => { const d = new DataTransfer(); if (s) d.setData('text/plain', s); dispatchEvent(new ClipboardEvent(k, { clipboardData: d, bubbles: true, cancelable: true })); return d.getData('text/plain'); }, [kind, text] as const);

  // Un mapa nuevo, pintado.
  await page.locator('nav button').nth(1).click();
  await page.locator('.map-list .list-head button').nth(1).click();
  await page.fill('#map-name', 'Casa'); await page.fill('#map-w', '12'); await page.fill('#map-h', '8');
  await page.locator('dialog .sheet-view').click({ position: { x: 28 * 5.5, y: 14 } }); await shot(page, '10-new-map');
  await page.click('dialog button.primary'); await page.waitForTimeout(250);
  check(await page.locator('.list-body [aria-current]').textContent() === 'Casa12×8', 'a new map opens as soon as it is created');
  await page.keyboard.press('2');
  const palette = page.locator('.side-body .sheet-scroll .sheet-view'), swatch = async (n: number) => { const b = (await palette.boundingBox())!, k = b.width / 14; await palette.click({ position: { x: k * (n + 0.5), y: k / 2 } }); };
  await swatch(4); await page.keyboard.press('r'); await pull([0, 0], [11, 1]);
  await page.keyboard.press('b'); await swatch(6); await pull([2, 5], [6, 5]); await shot(page, '11-paint');
  await page.click('button[aria-label="Deshacer"]'); await page.waitForTimeout(80);
  await save();
  let m = json('maps/map2.json'), meta = json('maps/map2.meta.json');
  check(m.layers[0].data.slice(0, 24).every((g: number) => g === 5) && m.layers[0].data.slice(24).every((g: number) => g === 6), 'painting a rectangle and undoing a whole stroke leave exactly the wall and the floor');
  check(meta.collision.slice(0, 24).every((c: number) => c === 15) && meta.collision.slice(24).every((c: number) => c === 0), 'painted walls block the way on their own');
  await page.keyboard.press('3'); await page.keyboard.press('r'); await pull([9, 6], [10, 7]); await shot(page, '12-passage');
  await page.keyboard.press('4'); await page.locator('.regions button').nth(8).click(); await page.keyboard.press('b'); await pull([1, 7], [4, 7]); await shot(page, '13-zones');

  // Eventos con plantillas, comandos y condiciones.
  await page.keyboard.press('1');
  await tap(4, 4); await page.locator('[data-template="chest"]').click(); await page.waitForTimeout(80);
  check(await page.locator('.cmd[aria-expanded="true"]').count() === 1, 'a template opens the command to fill in');
  await page.locator('.cmd-form [data-field="n"] input').fill('3'); await page.locator('.cmd-form [data-field="n"] input').blur(); await shot(page, '14-chest');
  await tap(8, 4); await page.locator('[data-template="person"]').click(); await page.waitForTimeout(80);
  await page.fill('.event-name', 'Guía');
  await page.locator('.rich textarea').fill('Hola, \\N[1]. Ya abriste el cofre.');
  await page.locator('.event-cmds .add').last().click(); await page.keyboard.type('interruptor'); await page.waitForTimeout(80); await shot(page, '15-picker'); await page.keyboard.press('Enter');
  await page.locator('.cmd-form [data-field="name"] input').fill('HabloConGuia'); await page.locator('.cmd-form [data-field="name"] input').blur();
  await page.locator('.event-cmds .add').last().click(); await page.keyboard.type('mover'); await page.keyboard.press('Enter'); await page.waitForTimeout(60);
  await page.locator('.route-tools button', { hasText: 'Dibujar' }).click(); await tap(8, 6); await tap(6, 6); await page.waitForTimeout(80); await shot(page, '16-route');
  await canvas.focus(); await page.keyboard.press('Escape');
  await page.click('button[aria-label="Agregar una página"]'); await page.locator('.conds .add').click(); await page.keyboard.press('Enter'); await page.waitForTimeout(60);
  await page.locator('.cond [data-field="name"] input').fill('HabloConGuia'); await page.locator('.cond [data-field="name"] input').blur(); await shot(page, '17-second-page');
  await save();
  let events = json('maps/map2.events.json');
  check(events[0].pages[0].cmds[0].n === 3 && events[0].pages.length === 2, 'the chest gives what the form says');
  check(events[1].name === 'Guía' && events[1].pages[0].cmds.map((c: any) => c.t).join() === 'say,flag,route' && events[1].pages[1].conds[0].name === 'HabloConGuia', `an event is built with commands and conditions (${events[1].pages[0].cmds.map((c: any) => c.t).join()})`);
  check(events[1].pages[0].cmds[2].steps.map((s: any) => s.dir).join() === 'down,down,left,left', `a route is drawn on the map (${events[1].pages[0].cmds[2].steps.map((s: any) => s.dir).join()})`);

  // Una puerta entre los dos mapas, copiar entre mapas y mover arrastrando.
  await tap(5, 7); await page.locator('[data-template="door"]').click(); await page.waitForTimeout(80); await page.locator('.cmd-form .picker .map-picture').scrollIntoViewIfNeeded(); await shot(page, '18-door');
  await tap(4, 4); const copied = await clip('copy');
  await page.locator('.list-body li button').first().click(); await page.waitForTimeout(250); await tap(3, 3); await clip('paste', copied); await page.waitForTimeout(80);
  await pull([3, 3], [5, 5]); await save();
  events = json('maps/map1.events.json');
  check(events.at(-1).x === 5 && events.at(-1).y === 5 && events.at(-1).pages[0].cmds[0].n === 3, `an event is copied to another map and dragged into place (${events.at(-1).x}, ${events.at(-1).y})`);

  // Traer un mapa de Tiled.
  await page.locator('.map-list .list-head button').first().click(); await page.waitForFunction(() => document.querySelectorAll('.list-body li').length === 3); await page.waitForTimeout(300); await shot(page, '19-tiled');
  await page.locator('dialog button.primary').click({ timeout: 500 }).catch(() => undefined);
  await save(); m = json('maps/map3.json');
  check(m.layers[0].data.join() === '5,5,5,5,5,3,3,5,5,5,5,5' && fs.existsSync(path.join(dir, 'assets/tiles/cueva.png')), 'a Tiled map arrives with its tiles and its image');

  // Qué bloquea cada tile, y los mapas ya pintados se ponen al día.
  await page.locator('.view-tabs button').nth(1).click(); await page.locator('.list-body li button').nth(1).click(); await page.waitForTimeout(150);
  const at3 = page.locator('.sheet-stage .sheet-view'), side = (await at3.boundingBox())!.width / 14; await at3.click({ position: { x: side * 2.5, y: side / 2 } });
  await page.locator('.side-body .segments.wide button').nth(1).click(); await page.waitForTimeout(80); await shot(page, '20-tileset'); await save();
  check(json('maps/map3.meta.json').collision.join() === '0,0,0,0,0,15,15,0,0,0,0,0', 'saying that a tile blocks updates the maps that use it');

  // Una plantilla de 47 piezas se vuelve un pincel que elige solo cada pieza.
  await page.locator('.map-list .list-head button').click(); await page.waitForFunction(() => document.querySelectorAll('.list-body li').length === 3); await page.waitForTimeout(200);
  await page.locator('.sheet-stage .sheet-view').click({ position: { x: 5, y: 5 } }); await page.locator('.side-body section button', { hasText: 'Agregar desde' }).click(); await page.locator('.auto-list select').selectOption('corner'); await page.waitForTimeout(150); await shot(page, '20b-auto');
  await page.locator('.view-tabs button').first().click(); await page.locator('.list-body li button').nth(1).click(); await page.waitForTimeout(250); await page.keyboard.press('2');
  await page.locator('.layers .layer').nth(1).click(); await page.locator('.side-body select').selectOption({ label: 'camino' }); await page.waitForTimeout(150); await page.locator('.autos button').click(); await page.keyboard.press('r'); await pull([8, 2], [10, 4]); await shot(page, '20c-auto-paint'); await save();
  m = json('maps/map2.json');
  const first = m.tilesets.find((t: any) => t.name === 'camino').firstgid, piece = (x: number, y: number) => blob.masks[m.layers[1].data[y * 12 + x] - first];
  check([[8, 2], [9, 3], [10, 4], [9, 2]].map(([x, y]) => piece(x, y)).join() === [2 + 4 + 32, 255, 1 + 8 + 128, 2 + 4 + 8 + 32 + 64].join(), `an automatic brush picks the piece that fits (${[piece(8, 2), piece(9, 3), piece(10, 4), piece(9, 2)].join()})`);

  // Cambiar el nombre de un interruptor llega a cada uso.
  await page.locator('nav button').nth(5).click(); await page.locator('.tabs button').nth(1).click();
  await page.locator('.name-row input').first().fill('ConoceAlGuia'); await page.locator('.name-row input').first().blur(); await page.locator('.name-row .quiet').first().click(); await shot(page, '21-switches');
  await page.locator('.uses .link').first().click(); await page.waitForTimeout(250);
  check(await page.locator('.event-name').inputValue() === 'Guía', 'a use of a switch leads to its event');
  await save(); events = json('maps/map2.events.json');
  check(events[1].pages[0].cmds[1].name === 'ConoceAlGuia' && events[1].pages[1].conds[0].name === 'ConoceAlGuia', 'renaming a switch updates every use');

  // Cambiar las medidas y volver atrás.
  await canvas.focus(); await page.keyboard.press('Escape'); await page.locator('.side-body .inline-row button').click(); await page.fill('#size-w', '6'); await page.waitForTimeout(60); await shot(page, '22-size');
  check(await page.locator('dialog .warning').count() === 1, 'making a map smaller warns about the events it would lose');
  await page.click('dialog button.primary'); await page.waitForTimeout(100); await page.click('button[aria-label="Deshacer"]');

  // Reabrir: todo sigue igual, y se juega desde al lado del cofre.
  check(/Sin problemas/.test((await page.locator('footer').textContent())!), `the finished game has no problems (${await page.locator('footer').textContent()})`);
  const before = readFiles(dir);
  await kill(app);
  const again = await launch('make');
  await again.page.locator('.recent').first().click(); await again.page.waitForSelector('.studio'); await again.page.waitForTimeout(400);
  check(JSON.stringify(readFiles(dir)) === JSON.stringify(before), 'opening the project again changes nothing on disk');
  await again.page.locator('nav button').nth(1).click(); await again.page.locator('.list-body li button').nth(1).click(); await again.page.waitForTimeout(300);
  const box = again.page.locator('.map-canvas'), [vx, vy, z] = (await box.getAttribute('data-view'))!.split(',').map(Number), b = (await box.boundingBox())!;
  await again.page.locator('.here').click(); await again.page.waitForTimeout(80); await shot(again.page, '23-play-aim');
  const [game] = await Promise.all([again.app.waitForEvent('window'), again.page.mouse.click(b.x + vx + 4.5 * z, b.y + vy + 3.5 * z)]);
  await reaches(game, 'el mapa', 't?.map() && !t.map().busy');
  const from = await game.evaluate(() => (window as any).tenfold.save());
  check(from.map === 2 && from.x === 4 && from.y === 3, `Play from here starts on that tile (${from.map}, ${from.x}, ${from.y})`);
  await game.waitForTimeout(500);
  const chest = () => game.evaluate(() => { const v = (window as any).tenfold.save(); return { n: v.items?.potion ?? 0, busy: !!(window as any).tenfold.map()?.busy }; }), had = (await chest()).n;
  await game.keyboard.press('Enter'); await game.waitForTimeout(700); await shot(game, '24-chest');
  for (let i = 0; i < 30 && (await chest()).busy; i++) { await game.keyboard.press('Enter'); await game.waitForTimeout(150); }
  await game.waitForTimeout(300); await shot(game, '25-chest-open');
  const got = (await chest()).n; await game.keyboard.press('Enter'); await game.waitForTimeout(500);
  check(got === had + 3 && (await chest()).n === got, `the chest made in the editor gives its items only once (${had}, ${got}, ${(await chest()).n})`);
  await game.close();
  check(!errors.length && !again.errors.length, `no errors while making a game ${[...errors, ...again.errors].join(' | ')}`);
  await kill(again.app);
}

/** La base de datos: fichas nuevas, efectos, fórmulas, lugares en el combate, el simulador y un combate de prueba de verdad. */
async function data() {
  const { app, page, errors, pick } = await launch('data', 'es');
  await create(page, 'Balance', true);
  const dir = path.join(pick, 'balance'), read = (f: string) => JSON.parse(fs.readFileSync(path.join(dir, 'data', `${f}.json`), 'utf8')), nav = async (i: number) => { await page.locator('nav button').nth(i).click(); await page.waitForTimeout(80); }, tab = async (name: string) => { await page.getByRole('tab', { name, exact: true }).click(); await page.waitForTimeout(80); };
  const save = async () => { await page.locator('.tools button').nth(2).click(); await page.waitForFunction(() => document.querySelectorAll<HTMLButtonElement>('.tools button')[2].disabled); };
  const title = page.locator('.event-name'), field = (name: string) => page.locator(`[data-field="${name}"]`), entry = async (name: string) => { await page.locator('.entry').filter({ hasText: name }).first().click(); await page.waitForTimeout(60); }, fresh = async (name: string) => { await page.locator('.list-tools button').first().click(); await page.waitForTimeout(80); await title.fill(name); await title.press('Enter'); await page.waitForTimeout(60); };
  const before = readFiles(dir);

  // Habilidad nueva: su id sigue a su nombre, y los efectos se eligen de una lista.
  await nav(3); await fresh('Golpe de Trueno');
  check(await page.locator('.entry-id input').inputValue() === 'golpe-de-trueno', 'a new entry takes its id from its name');
  await page.locator('.effects .add').click(); await page.keyboard.type('aplicar un estado'); await page.keyboard.press('Enter'); await page.waitForTimeout(60);
  await field('id').locator('select').selectOption({ index: 1 });
  check(await page.locator('.effects .cond-row').count() === 2, 'effects are added to a skill');
  await field('mp').locator('input').fill('7');
  const peak = () => page.locator('.side-body .chart tbody tr').last().locator('td').last().textContent(), weak = await peak();
  await page.locator('.effects .cmd').first().click(); await field('power').locator('input').fill('3'); await page.waitForTimeout(60);
  check(Number((await peak())!.replace(/\D/g, '')) > Number(weak!.replace(/\D/g, '')), `the chart follows the power (${weak} → ${await peak()})`);
  await shot(page, 'data-skill');

  // Quien la aprende, y sus estadísticas.
  await nav(2); await page.locator('.learn > select').selectOption('golpe-de-trueno');
  await page.locator('.stats input[aria-label="Vida, Nivel 1"]').fill('75');
  check(await page.locator('.learn-row').count() === 2, 'a character learns the new skill');
  await shot(page, 'data-actor');
  // Un id cambiado a mano se actualiza donde se usa.
  await nav(3); await entry('Golpe de Trueno');
  await page.locator('.entry-id input').fill('trueno'); await page.locator('.entry-id input').press('Enter'); await page.waitForTimeout(60);
  await save();
  check(JSON.stringify(read('actors').ana.learn).includes('"trueno"') && read('skills').trueno?.id === 'trueno' && !read('skills')['golpe-de-trueno'] && read('actors').ana.base.hp === 75, 'renaming an id updates everything that uses it');
  // Borrar algo en uso pregunta primero.
  let asked = '';
  page.once('dialog', d => { asked = d.message(); void d.dismiss(); });
  await page.locator('.list-tools button').last().click(); await page.waitForTimeout(60);
  check(/1 lugar/.test(asked) && await page.locator('.entry').filter({ hasText: 'Golpe de Trueno' }).count() === 1, `deleting something in use asks first (${asked})`);
  await entry('Attack');
  check(await page.locator('.list-tools button').last().isDisabled() && await page.locator('.entry-id input').getAttribute('readonly') !== null, 'the basic attack can’t be deleted or renamed');

  // Enemigo nuevo con su dibujo, en un grupo, y su lugar en la pantalla.
  await tab('Enemigos'); await fresh('Limo Rojo');
  await page.locator('.graphic').click(); await page.locator('.art-pick select').selectOption('characters/starter.png'); await page.waitForTimeout(200);
  const sheet = (await page.locator('.art-sheet').boundingBox())!; await page.mouse.click(sheet.x + sheet.width * (0.5 / 12), sheet.y + sheet.height * (3.5 / 8)); await page.waitForTimeout(60); await shot(page, 'data-art');
  await page.locator('dialog button.primary').click();
  await field('actions').locator('.quiet').last().click(); await page.waitForTimeout(60);
  check((await field('actions').locator('.row-end .num').allTextContents()).join() === '50 %,50 %', 'the actions tell how often each comes up');
  await tab('Grupos'); await fresh('Emboscada');
  await field('members').locator('select').first().selectOption('limo-rojo'); await page.waitForTimeout(100);
  const foe = page.locator('button.standing').first(), stage = (await page.locator('.battle-stage').boundingBox())!, at = (await foe.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2); await page.mouse.down(); await page.mouse.move(at.x + at.width / 2 - stage.width * (100 / 1152), at.y + at.height / 2 - stage.height * (50 / 648), { steps: 5 }); await page.mouse.up();
  await foe.press('ArrowRight'); await shot(page, 'data-troop'); await save();
  const member = read('troops').emboscada?.members[0];
  check(member?.enemy === 'limo-rojo' && Math.abs(member.x - 201) <= 2 && Math.abs(member.y - 420) <= 2, `an enemy is dragged into place (${JSON.stringify(member)})`);
  const art = read('enemies')['limo-rojo'].art;
  check(art.x === 0 && art.y === 48 && art.w === 16 && art.h === 16, `a part of a sheet is chosen with a click (${JSON.stringify(art)})`);

  // Reglas: un grupo de campos nunca queda a medias, y una fórmula mal escrita se nota y se encuentra.
  await tab('Reglas'); await field('mpGuard').locator('[data-field="frac"] input').fill('30'); await save();
  const { frac, min } = read('rules').mpGuard;
  check(frac === 0.3 && typeof min === 'number' && Object.keys(read('rules')).length === 1, `changing one rule writes only that rule, whole (${JSON.stringify(read('rules'))})`);
  await field('mpGuard').locator('.restore').click(); await save();
  await field('damageBase').locator('input').fill('power * atk +');
  await page.waitForFunction(() => /1 error/.test(document.querySelector('footer')!.textContent!));
  check(await page.locator('.hint.wrong').count() === 1 && await field('damageBase').locator('.chart').count() === 0, 'a broken formula says what is wrong');
  await nav(4); await page.locator('footer button').click(); await page.locator('.problems button.row').first().click(); await page.waitForTimeout(150);
  check(await page.evaluate(() => document.activeElement?.closest('[data-field]')?.getAttribute('data-field')) === 'damageBase', 'and the problem leads to it');
  await page.locator('footer button').click(); await page.keyboard.press('Meta+A'); await field('damageBase').locator('.restore').click(); await shot(page, 'data-rules');

  // Un objeto pasa de consumible a arma sin arrastrar lo que ya no sirve.
  await nav(4); await fresh('Vara'); await field('kind').locator('select').selectOption('weapon'); await field('mag').locator('input').fill('5'); await save();
  const rod = read('items').vara;
  check(rod.kind === 'weapon' && !('effects' in rod) && rod.bonus.mag === 5 && Object.keys(rod.bonus).length === 1, `an item changes type cleanly (${JSON.stringify(rod)})`);

  // El simulador: el mismo combate da lo mismo, y el nivel cambia el resultado.
  await nav(3); await tab('Grupos'); await entry('Slime King'); await page.getByRole('button', { name: 'Simular' }).click();
  const settled = async () => { await page.waitForTimeout(400); await page.waitForFunction(() => document.querySelector('.sim-head')?.hasAttribute('data-busy') === false && document.querySelectorAll('.charts .chart')[0]?.querySelectorAll('tbody tr').length === 9, null, { timeout: 15000 * SLOW }); await page.waitForTimeout(100); return (await page.locator('.figures').textContent())! + await page.locator('.sim-table tbody').textContent(); };
  const first = await settled(); await shot(page, 'data-simulator');
  await page.locator('.sim-member input[aria-label^="Nivel"]').first().fill('9'); const strong = await settled();
  await page.locator('.sim-member input[aria-label^="Nivel"]').first().fill('2'); const again = await settled();
  check(first === again && first !== strong, `the simulator is repeatable and follows the level (${first.slice(0, 40)} / ${strong.slice(0, 40)})`);

  // Probar el combate: el motor de verdad, sin pasar por el mapa, y la ventana se cierra sola.
  const [game] = await Promise.all([app.waitForEvent('window'), page.locator('.sim-head button').click()]), wrong: string[] = [];
  game.on('pageerror', e => wrong.push(String(e)));
  await reaches(game, 'el combate', 't?.battling()'); await game.waitForTimeout(1200); await shot(game, 'data-try');
  for (let i = 0; i < 400 && !game.isClosed() && await game.evaluate(() => (window as any).tenfold.battling()).catch(() => false); i++) { await game.keyboard.press('Enter').catch(() => undefined); await game.waitForTimeout(60).catch(() => undefined); }
  check(!game.isClosed(), 'a test battle plays to the end in the real engine');
  await game.waitForTimeout(900); await shot(game, 'data-try-end');
  const closed = game.waitForEvent('close', { timeout: 8000 * SLOW }).then(() => true, () => false);
  for (let i = 0; i < 6 && !game.isClosed(); i++) { await game.keyboard.press('Escape').catch(() => undefined); await page.waitForTimeout(300); }
  check(await closed && !wrong.length, `and its window closes when you are done ${wrong.join(' | ')}`);

  // Dibujos: un ícono que faltaba, y todo lo de esta prueba es un proyecto sano.
  await nav(2); await tab('Dibujos'); await page.locator('button.chip').filter({ hasText: 'fire' }).click(); await page.waitForTimeout(80);
  check(await title.inputValue() === 'fire', 'a missing battle icon is created from its name'); await save();
  const files = readFiles(dir), errorsLeft = validate(parse(files), assetsOf(dir)).filter(x => x.level === 'error');
  check(!errorsLeft.length, `the project is sound ${errorsLeft.map(x => x.text.en).join(' | ')}`);
  const touched = Object.keys(files).filter(f => files[f] !== before[f]).sort().join();
  check(touched === 'data/actors.json,data/enemies.json,data/graphics.json,data/items.json,data/skills.json,data/troops.json', `only the files that changed are written (${touched})`);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(960, 600); });
  for (const [i, name] of [[2, 'actors'], [3, 'battle'], [4, 'items']] as const) { await nav(i); await page.waitForTimeout(250); await shot(page, `data-small-${name}`); check(await page.evaluate(() => { const m = document.querySelector('main')!, f = document.querySelector('.entry-form'); return m.scrollWidth <= m.clientWidth && (!f || (f.clientWidth > 240 && f.scrollWidth <= f.clientWidth)); }), `${name} fits in the smallest window`); }
  check(!errors.length, `no errors while editing data ${errors.join(' | ')}`);
  await kill(app);
}

async function looking() {
  const { app, page, errors, pick } = await launch('look', 'en');
  fs.mkdirSync(path.join(pick, 'nada'));
  await create(page, 'Example Village', true);
  await page.waitForTimeout(600);
  for (const mode of ['light', 'dark'] as const) {
    await theme(page, mode);
    for (const [i, name] of [[0, 'overview'], [1, 'maps'], [3, 'battle'], [10, 'settings']] as const) { await page.locator('nav button').nth(i).click(); await page.waitForTimeout(350); await shot(page, `${mode}-${name}`); }
  }
  for (const mode of ['light', 'dark'] as const) {
    await theme(page, mode);
    await page.locator('.search').click(); await page.keyboard.type('elder'); await page.waitForTimeout(150); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    if (await page.locator('.cmd[aria-expanded="true"]').count() === 0) await page.locator('.event-cmds .cmd').first().click();
    await page.waitForTimeout(100); await shot(page, `${mode}-event`);
    await page.locator('.map-canvas').focus(); await page.keyboard.press('2'); await page.waitForTimeout(150); await shot(page, `${mode}-paint`); await page.keyboard.press('1');
    await page.locator('.view-tabs button').nth(1).click(); await page.waitForTimeout(150); await shot(page, `${mode}-tilesets`); await page.locator('.view-tabs button').first().click();
    await page.locator('nav button').nth(5).click(); await page.waitForTimeout(150); await shot(page, `${mode}-story`);
  }
  await theme(page, 'light');
  // Un evento común, y borrar un mapa al que lleva una puerta: el problema conduce al evento que quedó sin destino.
  await page.locator('.side-list .add').click(); await page.waitForTimeout(80); await page.locator('.common-cmds .add').click(); await page.keyboard.type('wait'); await page.keyboard.press('Enter'); await page.waitForTimeout(80); await shot(page, 'light-common');
  check(await page.locator('.common-cmds .cmd').count() === 1, 'a common event is created and takes commands');
  await page.locator('nav button').nth(1).click(); await page.locator('.list-body li button').nth(1).click(); await page.locator('.list-tools button').last().click(); await page.waitForTimeout(80); await shot(page, 'light-delete-map'); await page.locator('dialog button.primary').click();
  await page.waitForFunction(() => /1 error/.test(document.querySelector('footer')!.textContent!)); await page.locator('footer button').click(); await page.locator('.problems button.row').first().click(); await page.waitForTimeout(250); await shot(page, 'light-map-problem');
  check(await page.locator('.event-name').count() === 1 && await page.locator('.cmd-form').count() === 1, 'a problem leads to the event and the command that cause it');
  await page.locator('footer button').click();
  for (let i = 0; i < 3; i++) await page.click('button[aria-label="Undo"]');
  check(await page.locator('.tools button').nth(2).isDisabled(), 'undoing leaves the village as it was');
  await page.locator('nav button').last().click();
  await page.locator('.tabs button').nth(1).click(); await page.locator('summary').first().click(); await shot(page, 'light-options');
  await page.locator('.tabs button').nth(2).click(); await shot(page, 'light-editor');
  await page.locator('.search').click(); await page.keyboard.type('slime'); await page.waitForTimeout(200); await shot(page, 'light-search');
  check(await page.locator('.palette li').count() > 2, 'the search finds what the project has');
  await page.fill('.palette > input', 'engine texts'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  check(await page.locator('.tabs [aria-selected="true"]').textContent() === 'Engine texts', 'the search opens a tab');
  await page.locator('.search').click();
  await page.fill('.palette > input', 'autosave'); await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  check(await page.evaluate(() => document.activeElement?.closest('[data-field]')?.getAttribute('data-field')) === 'autosave', 'the search takes you to a setting');
  // Un problema se ve al momento y lleva a su lugar.
  await page.locator('[data-field="party"] .chip button').click();
  await page.waitForFunction(() => /1 error/.test(document.querySelector('footer')!.textContent!));
  await page.locator('footer button').click(); await page.waitForTimeout(150); await shot(page, 'light-problems');
  check(await page.locator('.problems li').count() === 1, 'a problem shows up as soon as it exists');
  await page.click('button[aria-label="Undo"]');
  await page.waitForFunction(() => /No problems/.test(document.querySelector('footer')!.textContent!));
  await page.locator('.brand button').first().click(); await page.waitForTimeout(150); await shot(page, 'light-menu'); await page.keyboard.press('Escape');
  await page.locator('footer button').click();
  // La aldea dentro de la app: la cinemática y un combate, con las mismas protecciones que tendrá quien la juegue.
  const [game] = await Promise.all([app.waitForEvent('window'), page.locator('.tools button.primary').click()]);
  await reaches(game, 'la primera pantalla', 't?.ui()?.kit');
  await game.waitForTimeout(500); await enterGame(game);
  await game.evaluate(() => { void (window as any).tenfold.playCutaway('rock'); });
  await reaches(game, 'la mitad de la cinemática', 't.cutaway() > 1.6'); await shot(game, 'play-cutaway');
  await reaches(game, 'el final de la cinemática', 't.map() && t.cutaway() === null');
  await game.waitForTimeout(500);
  await game.evaluate(() => { void (window as any).tenfold.fight('slimes'); });
  await game.waitForTimeout(1800); await shot(game, 'play-battle');
  for (let i = 0; i < 150 && await game.evaluate(() => !!(window as any).tenfold.map()?.busy); i++) { await game.keyboard.press('Enter'); await game.waitForTimeout(120); }
  const fought = await game.evaluate(() => { const t = (window as any).tenfold; return JSON.stringify({ busy: !!t.map()?.busy, foes: t.save().foes }); });
  check(/^{"busy":false,.*"slime"/.test(fought), `the village plays inside the app, cinematic and battle included ${fought}`);
  await game.close();
  check(/No problems/.test((await page.locator('footer').textContent())!), 'the village reports no errors while playing');
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(960, 600); });
  await page.locator('nav button').first().click(); await page.waitForTimeout(400); await shot(page, 'small-overview');
  await page.locator('nav button').nth(1).click(); await page.waitForTimeout(400); await page.keyboard.press('2'); await page.waitForTimeout(200); await shot(page, 'small-maps');
  check(await page.evaluate(() => { const m = document.querySelector('.map-stage')!.getBoundingClientRect(), b = document.querySelector('.stage-bar')!; return m.width > 300 && b.scrollWidth <= b.clientWidth && b.clientHeight < 100; }), 'the map still has room in the smallest window');
  await page.locator('nav button').last().click(); await page.waitForTimeout(300); await shot(page, 'small-settings');
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('main')!.scrollWidth <= document.querySelector('main')!.clientWidth), 'everything fits in the smallest window');
  check(!errors.length, `no errors while looking around ${errors.join(' | ')}`);
  await kill(app);
}

/** Lo que rodea al juego: aspecto, música compuesta aquí, una cinemática, el ambiente, las teclas y un plugin. Y se juega. */
async function finishing() {
  const { app, page, errors, pick } = await launch('finish');
  await create(page, 'Faro');
  const dir = path.join(pick, 'faro'), json = (f: string) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), nav = (i: number) => page.locator('nav button').nth(i).click(), tab = (i: number) => page.locator('main [role="tablist"]').first().locator('button').nth(i).click();
  const save = async () => { await page.locator('.tools button').nth(2).click(); await page.waitForFunction(() => document.querySelectorAll<HTMLButtonElement>('.tools button')[2].disabled, null, { timeout: 20000 * SLOW }); };
  /** La vista previa es otro juego: hay que esperar a que avise que ya se ve. */
  const seen = async (name: string) => { await page.waitForSelector('.preview [data-ready] iframe[data-on]', { timeout: 15000 * SLOW }); await page.waitForTimeout(400); await shot(page, name); };

  // El aspecto, con el juego de verdad al lado.
  await nav(6); await seen('50-look');
  await page.locator('.looks button').nth(1).click(); await page.waitForTimeout(1800); await shot(page, '51-look-classic');
  await tab(1); await page.locator('.ordered input').last().click(); await seen('52-menus');
  await tab(3); await page.locator('.stage.none button').click(); await page.keyboard.type('Caminar'); await page.keyboard.press('Enter'); await page.locator('#tutorial-lines').fill('Usa las flechas.\nEnter para hablar.'); await seen('53-tutorial');
  await tab(4); await page.locator('.credit-lines + *, .inline-row button').first().waitFor(); await page.locator('.inline-row button').first().click(); await page.keyboard.type('Hecho por Ana'); await shot(page, '54-credits');
  await tab(5); await page.locator('.text-filter').fill('Nueva partida'); await page.waitForTimeout(150); await page.locator('.texts input').first().fill('Zarpar'); await shot(page, '55-texts');

  // Una canción: se compone, se escucha y al guardar queda su archivo.
  await nav(7); await page.locator('.stage.none button').first().click(); await page.locator('dialog .toggles button').last().click(); await page.fill('#song-name', 'Mar'); await page.click('dialog button.primary');
  await page.waitForSelector('.roll canvas'); const roll = page.locator('.roll-body canvas'); await roll.scrollIntoViewIfNeeded(); await page.locator('.roll').evaluate(e => { e.scrollTo(0, 0); }); const notes = () => page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('.roll-body canvas')!; return c.toDataURL().length; }), was = await notes();
  await roll.click({ position: { x: 5, y: 30 } }); await page.waitForTimeout(150);
  check(await notes() !== was, 'a click on the piano roll writes a note');
  await page.locator('.song-top .primary').click(); await page.waitForSelector('.song-strip [data-live]', { timeout: 15000 * SLOW }); await shot(page, '56-song'); await page.locator('.song-top .primary').click();
  await tab(2); await page.locator('[data-field="title"] select').selectOption('mar');
  await save();
  const audio = json('data/audio.json'), track = audio.music.mar, sound = await page.evaluate(async u => { const b = await new AudioContext().decodeAudioData(await (await fetch(`/assets-of-project/${u}?check`)).arrayBuffer()); const d = b.getChannelData(0); let top = 0; for (const v of d) top = Math.max(top, Math.abs(v)); return { s: b.duration, top }; }, track.url as string);
  check(fs.existsSync(path.join(dir, 'assets/music/mar.ogg')) && track.loopEnd > track.loopStart && sound.s > track.loopEnd - 0.02 && sound.top > 0.05, `saving writes the song as a file that plays (${sound.s.toFixed(4)} s, loops ${track.loopStart} to ${track.loopEnd}, peak ${sound.top.toFixed(2)})`);
  await tab(0); await page.locator('.entry-head').waitFor(); check(await page.locator('.tools button').nth(2).isDisabled(), 'the rendered song doesn’t count as an unsaved change');

  // Una cinemática con un efecto armado, movida en la escena y en el tiempo.
  await nav(8); await page.locator('.stage.none button').click(); await page.keyboard.type('Rayo'); await page.keyboard.press('Enter');
  await page.locator('.cut-bar input').fill('0.5'); await page.locator('.cut-bar button').last().click(); await page.locator('[data-id="kits/blast"]').click(); await page.waitForTimeout(200);
  check(await page.locator('.cut-shape').count() === 3 && await page.locator('.cut-cue').count() === 2, 'a ready-made effect adds its shapes and cues to the timeline');
  await page.locator('.cut-stage').scrollIntoViewIfNeeded(); const scene = (await page.locator('.cut-stage').boundingBox())!; await page.locator('.cut-stage').click({ position: { x: scene.width / 4, y: scene.height / 4 } });
  const cue = page.locator('.cut-cue').first(); await cue.scrollIntoViewIfNeeded(); const dot = (await cue.boundingBox())!, lane = (await page.locator('.cut-track').first().boundingBox())!; await page.mouse.move(dot.x + 6, dot.y + 6); await page.mouse.down(); await page.mouse.move(dot.x + 6 + lane.width / 3, dot.y + 6, { steps: 5 }); await page.mouse.up();
  await page.locator('.cut-bar input').fill('0.9'); await page.waitForTimeout(150); await shot(page, '57-cutaway');
  await page.locator('.side-panel .start').click(); await seen('58-cutaway-game'); await save();
  const cut = json('data/cutaways.json').rayo, [vx, vy] = cut.view as [number, number];
  const { width: sw, height: sh } = json('tenfold.json').screen as { width: number; height: number }, zoom = json('data/options.json').map.zoom as number;
  check(Math.abs(cut.shapes[0].values.x - (vx - sw / zoom / 4)) <= 2 && Math.abs(cut.shapes[0].values.y - (vy - sh / zoom / 4)) <= 2, `clicking the scene moves the shape there (${cut.shapes[0].values.x}, ${cut.shapes[0].values.y})`);
  check(Math.abs(cut.cues[0].at - (0.5 + cut.end / 3)) < 0.06, `dragging a cue moves it in time (${cut.cues[0].at} s)`);

  // Ambiente pintado y clima.
  await nav(1); await page.waitForTimeout(300); await page.locator('.map-canvas').focus(); await page.keyboard.press('4'); await page.locator('.side-panel .segments button').nth(1).click(); await page.locator('.ambients button').nth(2).click();
  const view = (await page.locator('.map-canvas').getAttribute('data-view'))!.split(',').map(Number), box = (await page.locator('.map-canvas').boundingBox())!, spot = (x: number, y: number) => [box.x + view[0] + (x + 0.5) * view[2], box.y + view[1] + (y + 0.5) * view[2]] as const, { x: sx, y: sy } = json('tenfold.json').start as { x: number; y: number };
  await page.mouse.click(...spot(sx, sy + 2)); await page.selectOption('#map-weather', 'snow'); await page.waitForTimeout(100); await shot(page, '59-ambient');

  // Un plugin: nace con un comando, que se usa en un evento.
  await nav(9); await page.locator('.stage.none button').first().click(); await page.fill('#plugin-name', 'Saludos'); await page.click('dialog button.primary'); await page.waitForSelector('.code textarea');
  const code = page.locator('.code textarea'); await code.fill("import Phaser from 'phaser';\nimport { nada } from 'node:fs';\nexport default () => nada;"); await page.waitForSelector('.code-errors');
  check(/main\.ts:2.*node:fs/.test((await page.locator('.code-errors').textContent())!), 'code that reaches for the disk doesn’t compile, and the message says where'); await shot(page, '60-plugin-error');
  await code.fill("import Phaser from 'phaser';\nimport { rand } from 'tenfold-engine/render/pixels';\n\nexport default function setup(api) {\n  api.command('greet', async c => { window.greeted = api.settings.shout ? c.who.toUpperCase() : c.who; await api.say(window.greeted); });\n  api.extendMap(Base => class extends Base { create() { super.create(); window.own = `${Phaser.VERSION} ${rand(1) > 0}`; } });\n  let times = 0;\n  api.addMenuEntry(() => `Marea ${times}`, () => { window.tide = ++times; });\n}\n");
  await page.waitForFunction(() => !document.querySelector('.code-errors') && /Sin errores/.test(document.querySelector('.entry-form [role="status"]')?.textContent ?? '')); await page.locator('.side-panel input[role="switch"]').first().click(); await shot(page, '61-plugin');
  await nav(1); await page.waitForTimeout(250); await page.locator('.map-canvas').focus(); await page.keyboard.press('1'); await page.mouse.click(...spot(sx + 1, sy)); await page.locator('[data-template="sign"]').click(); await page.waitForTimeout(80);
  await page.locator('.event-cmds .add').last().click(); await page.keyboard.type('saludar'); await page.waitForTimeout(100); await page.keyboard.press('Enter'); await page.locator('.cmd-form [data-field="who"] input').fill('marea'); await page.locator('.cmd-form [data-field="who"] input').blur(); await shot(page, '62-plugin-command');

  // Las teclas, y el recorrido automático.
  await nav(10); await tab(2); await page.locator('.key-rows li').nth(4).locator('button').last().click(); await page.keyboard.press('e'); await page.waitForTimeout(80); await shot(page, '63-keys');
  await nav(5); await tab(3); await page.locator('.walk button').first().click(); await page.waitForSelector('[data-verdict]', { timeout: 20000 * SLOW }); await shot(page, '64-walk');
  check(/saludos:greet/i.test((await page.locator('[data-verdict]').textContent())!), 'the automatic walk finishes and says which plugin commands it skipped');
  await save();
  check(json('data/options.json').keys.ok.join() === 'Z,ENTER,SPACE,E' && json('tenfold.json').plugins.join() === 'saludos' && json('maps/map1.meta.json').ambient.weather === 'snow' && json('data/texts.json').ui['title.newGame'] === 'Zarpar', 'keys, plugins, weather and texts are saved');
  const files = readFiles(dir), broken = validate(parse(files), assetsOf(dir)); check(!broken.length, `the project has no problems ${JSON.stringify(broken).slice(0, 300)}`);

  // Y se juega: la tecla nueva, el comando del plugin y su cambio a la escena del mapa.
  const [game] = await Promise.all([app.waitForEvent('window'), page.locator('.tools button.primary').click()]), bad: string[] = []; game.on('pageerror', e => bad.push(String(e)));
  await reaches(game, 'la primera pantalla', 't?.ui()?.kit'); await game.waitForTimeout(700); await shot(game, 'play-title');
  await enterGame(game, 'e');
  for (let i = 0; i < 10 && await game.evaluate(() => (window as any).tenfold.save().dir) !== 'right'; i++) { await game.keyboard.press('ArrowRight', { delay: 60 }); await game.waitForTimeout(100); } await game.waitForTimeout(300); await shot(game, 'play-ambient'); await game.keyboard.press('e'); await game.waitForTimeout(500);
  for (let i = 0; i < 12 && !await game.evaluate(() => (window as any).greeted); i++) { await game.keyboard.press('e'); await game.waitForTimeout(250); } await shot(game, 'play-plugin');
  const own = await game.evaluate(() => [(window as any).greeted, (window as any).own].join('|'));
  check(/^MAREA\|4\.\d.* true$/.test(own), `the plugin runs its command with its settings, and extends the map (${own})`);
  // Su entrada en el menú: va justo antes de «Opciones» y su texto se vuelve a pedir cada vez.
  for (let i = 0; i < 12 && await game.evaluate(() => (window as any).tenfold.map().busy); i++) { await game.keyboard.press('e'); await game.waitForTimeout(250); }
  const at = (JSON.parse(files['data/interface.json']) as { menu: { id: string }[] }).menu.findIndex(e => e.id === 'options');
  await game.keyboard.press('Escape', { delay: 40 }); await game.waitForTimeout(400); for (let i = 0; i < at; i++) { await game.keyboard.press('ArrowDown', { delay: 40 }); await game.waitForTimeout(150); }
  await game.keyboard.press('Enter', { delay: 40 }); await game.waitForTimeout(400); await shot(game, 'play-plugin-menu');
  check(await game.evaluate(() => (window as any).tide) === 1, 'a plugin adds an entry to the main menu');
  await game.close();
  check(!bad.length && !errors.length, `no errors while finishing a game ${[...bad, ...errors].join(' | ')}`);

  // Vuelve a abrir igual, y los plugins se van a la papelera solo si se confirma.
  await nav(9); page.once('dialog', d => { void d.dismiss(); }); await page.locator('.side-panel .stack.start button').last().click(); await page.waitForTimeout(150);
  check(fs.existsSync(path.join(dir, 'plugins/saludos/main.ts')), 'a plugin isn’t removed without a yes');
  for (const mode of ['light', 'dark'] as const) { await theme(page, mode); for (const [i, name] of [[6, 'interface'], [7, 'sound'], [8, 'cutaways'], [9, 'plugins']] as const) { await nav(i); await page.waitForTimeout(mode === 'dark' && i === 6 ? 2500 : 500); await shot(page, `${mode}-${name}`); } }
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(960, 600); });
  const wide: string[] = [];
  for (const [i, name] of [[6, 'interface'], [7, 'sound'], [8, 'cutaways'], [9, 'plugins'], [5, 'story'], [10, 'settings']] as const) { await nav(i); await page.waitForTimeout(400); await shot(page, `small-${name}`); if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('main, .entry-form')].some(e => e.scrollWidth > e.clientWidth + 1))) wide.push(name); }
  check(!wide.length, `the new screens fit in the smallest window ${wide.join()}`);
  await kill(app);
}

/** Lo que sale mal: se corta la luz dos veces, falla una pantalla, el proyecto viene dañado o un juego ajeno prueba suerte. */
async function surviving() {
  const nav = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).first().click(), named = (p: Page) => p.locator('[data-field="name"] input').first();
  // Solo las terminadas: si la app se cierra mientras una es todavía `.tmp` (`writeAtomic`), esa copia no existe.
  const copies = () => { const d = path.join(tmp, 'survive-data/recovery'); return fs.existsSync(d) ? fs.readdirSync(d).filter(f => f.endsWith('.json')).map(f => fs.readFileSync(path.join(d, f), 'utf8')) : []; };
  const has = async (p: Page, text: string) => { for (let i = 0; i < 100 * SLOW && !copies().some(c => c.includes(text)); i++) await p.waitForTimeout(100); return copies().some(c => c.includes(text)); };
  let { app, page, errors, pick } = await launch('survive');
  await create(page, 'Aguanta');
  const dir = path.join(pick, fs.readdirSync(pick)[0]), manifest = () => JSON.parse(fs.readFileSync(path.join(dir, 'tenfold.json'), 'utf8')) as Record<string, unknown>;
  await nav(page, 'Ajustes'); await named(page).fill('Primera caída');
  check(await has(page, 'Primera caída'), 'unsaved work is copied');
  await kill(app);

  // Se sigue trabajando sin decidir qué hacer con esa copia, cambia algo por fuera y se cae otra vez.
  const open = async () => { ({ app, page, errors } = await launch('survive')); await page.locator('.recent').first().click(); await page.waitForSelector('.banner'); };
  await open(); await nav(page, 'Ajustes'); await named(page).fill('Segunda caída');
  check(await has(page, 'Segunda caída') && copies().some(c => c.includes('Primera caída')), 'new work doesn’t replace the copy still waiting for an answer');
  await kill(app);
  await open(); await page.locator('.banner button').last().click();
  await page.waitForFunction(() => !!document.querySelector('.banner')); await page.locator('.banner button').first().click();
  check(await page.locator('.scope').textContent() === 'Primera caída', `after turning down one copy, the one before it is offered (${await page.locator('.scope').textContent()})`);
  await page.locator('.tools button').nth(2).click(); await page.waitForFunction(() => /Guardado/.test(document.querySelector('footer')!.textContent!));
  check(manifest().name === 'Primera caída', 'the restored work can be saved');

  // Una pantalla que falla no se lleva el resto.
  const seen = errors.length;
  await page.evaluate(() => { const p = CanvasRenderingContext2D.prototype; (window as any).keep = p.clearRect; p.clearRect = () => { throw new Error('de prueba'); }; });
  await nav(page, 'Mapas'); await page.waitForSelector('.broken'); await shot(page, 'broken');
  check(await page.locator('.tools button').count() > 2, 'when a screen fails, the rest of the editor stays');
  await page.evaluate(() => { CanvasRenderingContext2D.prototype.clearRect = (window as any).keep; }); await page.locator('.broken button.primary').click(); await page.waitForSelector('.map-canvas');
  errors.splice(seen);

  // Un mapa enorme: se abre, y sus dibujos caben en un lienzo (con más de 16384 de lado quedarían en blanco).
  await page.evaluate(() => { (document.querySelector('.studio nav button') as HTMLElement).click(); }); await page.waitForSelector('.map-picture canvas');
  const wide = path.join(dir, 'maps', fs.readdirSync(path.join(dir, 'maps')).find(f => /^map\d+\.json$/.test(f))!), small = fs.readFileSync(wide, 'utf8'), metaFile = wide.replace('.json', '.meta.json'), smallMeta = fs.readFileSync(metaFile, 'utf8');
  const tiled = JSON.parse(small) as { width: number; height: number; layers: { data: number[]; width: number; height: number }[] }, meta = JSON.parse(smallMeta) as Record<string, unknown> & { width: number }, W = 1500, H = 1100, w0 = tiled.width, h0 = tiled.height;
  const grow = (g: number[]) => Array.from({ length: W * H }, (_, i) => g[(Math.floor(i / W) % h0) * w0 + (i % W) % w0]);
  for (const y of tiled.layers) Object.assign(y, { data: grow(y.data), width: W, height: H });
  for (const [k, v] of Object.entries(meta)) if (Array.isArray(v) && v.length === w0 * h0) meta[k] = grow(v as number[]);
  Object.assign(tiled, { width: W, height: H }); Object.assign(meta, { width: W, height: H });
  fs.writeFileSync(wide, JSON.stringify(tiled)); fs.writeFileSync(metaFile, JSON.stringify(meta));
  const painted = () => page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('.map-picture canvas')!, d = c.getContext('2d')!.getImageData(c.width >> 1, c.height >> 1, 1, 1).data; return { w: c.width, h: c.height, solid: d[3] === 255 }; });
  await page.waitForFunction(r => getComputedStyle(document.querySelector('.map-picture')!).aspectRatio.replace(/ /g, '') === r, `${W}/${H}`); await page.waitForTimeout(1500 * SLOW);
  const pic = await painted(); await shot(page, 'huge');
  check(pic.solid && pic.w % W === 0 && pic.w * pic.h <= 4096 * 4096, `a huge map is drawn at a size that fits (${pic.w}×${pic.h})`);
  fs.writeFileSync(wide, small); fs.writeFileSync(metaFile, smallMeta); await page.waitForFunction(r => getComputedStyle(document.querySelector('.map-picture')!).aspectRatio.replace(/ /g, '') === r, `${w0}/${h0}`);

  // El juego no abre páginas ni lee el portapapeles.
  await app.evaluate(({ shell }) => { (globalThis as any).opened = []; shell.openExternal = (u: string) => { (globalThis as any).opened.push(u); return Promise.resolve(); }; });
  const [game] = await Promise.all([app.waitForEvent('window'), page.locator('.tools button.primary').click()]);
  await reaches(game, 'la primera pantalla', 't?.ui()?.kit');
  const got = await game.evaluate(async () => { window.open('https://example.invalid/'); return navigator.permissions.query({ name: 'clipboard-read' as PermissionName }).then(r => r.state); }); await sleep(300);
  check(got === 'denied' && await app.evaluate(() => (globalThis as any).opened.length === 0), `the game can’t open pages or read the clipboard (${got})`);
  await game.close();
  check(!errors.length, `no errors in the editor ${errors.join(' | ')}`);
  await kill(app);

  // Un archivo dañado: se dice cuál es y no se toca.
  const file = path.join(dir, 'maps', fs.readdirSync(path.join(dir, 'maps')).find(f => /^map\d+\.json$/.test(f))!), bad = JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')) as object, layers: undefined });
  fs.writeFileSync(file, bad);
  ({ app, page, errors } = await launch('survive')); await page.locator('.recent').first().click();
  await page.waitForFunction(f => document.body.innerText.includes(f), `maps/${path.basename(file)}`); await shot(page, 'damaged');
  check(await page.locator('.studio').count() === 0 && fs.readFileSync(file, 'utf8') === bad, 'a damaged project isn’t opened or changed, and the message names the file');
  await kill(app);
}

try { await Promise.all(Object.entries({ working, making, data, finishing, looking, surviving }).filter(([k]) => !process.argv[3] || process.argv[3] === k).map(([, run]) => run())); } catch (e) { console.error(e); failures.push('error'); } finally { await Promise.all(procs.map(endTree)); removeTemp(tmp); }
process.exit(failures.length ? 1 : 0);
