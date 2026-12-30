// Juega la aldea de ejemplo con el reproductor, con los mismos pasos que la prueba del ejemplo del motor: la
// presentación, el título, el cofre, Leo, el bloque y su cinemática, el menú, la depuración, la casa, el jefe y
// Continuar. Después repite el jefe con el ejemplo del motor y la misma semilla: el resultado tiene que ser idéntico.
// Avisa si algo no pasó o si la página tuvo errores.
// Uso: npx tsx tools/check-player.ts [carpeta]
import fs from 'node:fs';
import path from 'node:path';
import { openGame } from 'tenfold-engine/node/capture';
import { root } from '../tests/util';
import { SLOW } from './processes';

const out = process.argv[2] ?? path.join(root, 'player-shots');
fs.rmSync(path.join(root, 'player-shots'), { recursive: true, force: true });
const opts = { root: path.join(root, 'packages/player'), port: 5311, path: '/?seed=7', width: 960, height: 540, out, consoleErrors: true };
const ENGINE = path.join(root, 'node_modules/tenfold-example/examples/basic');
const failures: string[] = [];
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${msg}`); if (!ok) failures.push(msg); };
type Game = Awaited<ReturnType<typeof openGame>>;

async function splash() {
  const g = await openGame({ ...opts, port: 5312, asPlayer: true });
  await g.wait(1200); await g.shot('00-splash');
  // Un proyecto con una presentación propia que además pide, a mano, no mostrar la del motor: igual va primero y entera.
  await g.page.route('**/project/bundle.json', async r => {
    const b = await (await r.fetch()).json();
    b.project.data.title = { ...b.project.data.title, engine: { style: 'none', ms: 0 }, splashes: [{ image: 'tiles/starter.png', ms: 1500, background: '#203040' }] };
    await r.fulfill({ json: b });
  });
  const t0 = Date.now(); await g.page.reload(); await g.page.waitForSelector('canvas');
  for (let i = 0; i < 6; i++) { await g.press('Enter', 1, 60); await g.page.mouse.click(480, 270); }
  await g.shot('00-splash-keys');
  check(!await g.page.evaluate('!!window.tenfold'), 'keys and clicks don’t skip the engine’s splash');
  await g.until('window.tenfold?.session().game.scene.isActive("splash0")', 15000 * SLOW);
  check(Date.now() - t0 > 1800, `the engine's splash goes first and in full, then the game's own (${Date.now() - t0} ms)`);
  await g.wait(700); await g.shot('00-splash-own');
  await g.until('window.tenfold.session().game.scene.isActive("title")', 15000 * SLOW);
  check(await g.page.locator('canvas').count() === 1, 'the splash leaves nothing behind');
  check(!g.errors.length, `the splash shows without errors ${g.errors.join(' | ')}`);
  await g.close();
}

async function story() {
  const game = await openGame({ ...opts, storage: {} }), { page, errors } = game;
  await game.until('window.tenfold?.ui()?.kit', 15000 * SLOW);
  const state = () => page.evaluate(() => { const p = (window as any).tenfold.save(); return { map: p.map, x: p.x, y: p.y, party: [...p.party], items: { ...p.items }, flags: { ...p.flags }, gold: p.gold, foes: p.foes }; });
  const key = (k: string, times = 1, ms = 260) => game.press(k, times, ms);
  const walk = async (steps: string) => { for (const p of steps) await key({ U: 'ArrowUp', D: 'ArrowDown', L: 'ArrowLeft', R: 'ArrowRight' }[p]!, 1, 280); };
  const go = async (map: number, x: number, y: number, dir: string) => { await page.evaluate(([m, a, b, d]) => (window as any).tenfold.map().transferTo(m, a, b, d), [map, x, y, dir] as const); await game.wait(700); };
  // El menú: baja hasta la entrada con ese id y la abre.
  const open = async (id: string) => { const i = await page.evaluate(k => (window as any).tenfold.session().project.data.interface.menu.findIndex((e: any) => e.id === k), id); await key('Escape', 1, 400); await key('ArrowDown', i, 160); await key('Enter', 1, 600); };
  // Cancelar en el mapa abre el menú: se cancela solo mientras haya algo abierto.
  const close = async () => { for (let i = 0; i < 8 && await page.evaluate('!!window.tenfold.map()?.busy'); i++) await key('Escape', 1, 350); };
  let n = 0;
  const shot = (name: string) => game.shot(`${String(++n).padStart(2, '0')}-${name}`);

  await game.wait(600); await shot('title');
  await key('Enter', 1, 800); await shot('start');
  await key('Enter', 1, 500);
  await game.until('!!window.tenfold.map()', 15000 * SLOW);
  await game.wait(400); await shot('village');

  await walk('RRDD');
  await key('Enter', 1, 400); await shot('chest'); await key('Enter', 1, 400);
  check((await state()).items.potion === 2, 'the chest gives 2 potions');

  await go(1, 12, 8, 'right');
  await key('Enter', 1, 400); await shot('leo'); await key('Enter', 2, 400);
  check((await state()).party.includes('leo'), 'Leo joins the party');

  await walk('UURRUR'); await walk('D');
  await game.wait(400); await shot('block');
  check(!!(await state()).flags.Bridge, 'the block on the plate turns on "Bridge"');
  await page.waitForFunction('window.tenfold.cutaway() > 1.6', null, { timeout: 10000 * SLOW });
  await shot('cutaway');
  const before = await state();
  await page.waitForFunction('window.tenfold.map() && !window.tenfold.map().busy', null, { timeout: 15000 * SLOW });
  await game.wait(400);
  const after = await state();
  check(await page.evaluate('window.tenfold.cutaway()') === null && after.map === before.map && after.x === before.x && after.y === before.y, 'the cutaway ends and the game goes back to the map');

  await key('Escape', 1, 400); await shot('menu'); await close();
  for (const id of ['items', 'equip', 'formation', 'options', 'save']) { await open(id); await shot(id); await close(); }
  check(!await page.evaluate('window.tenfold.map().busy'), 'the menus open and close');
  await open('save'); await key('Enter', 1, 1500); await close();
  check(await page.evaluate('window.tenfold.session().slots.read(1) !== null'), 'the menu saves the game');
  check(await page.evaluate('window.tenfold.session().slots.read(0) !== null'), 'the game saves itself when entering a map');

  await key('F9', 1, 500); await shot('debug');
  check(!!await page.evaluate('window.tenfold.map()?.busy'), 'F9 opens the debug menu');
  await close();

  await go(1, 4, 5, 'up'); await walk('U'); await game.wait(800);
  check((await state()).map === 2, 'the door leads to the house');
  await walk('LLU'); await key('ArrowUp', 1, 200);
  await key('Enter', 1, 500); await shot('house'); await key('Enter', 1, 1800); await close();

  await go(1, 20, 11, 'down'); await walk('DD'); await game.wait(600);
  await key('Enter', 1, 1000); await shot('battle');
  for (let i = 0; i < 300 && await page.evaluate('!!window.tenfold.map()?.busy'); i++) await key('Enter', 1, 220);
  await shot('after-battle');
  const end = await state();
  check(!!end.flags.KingDefeated && end.gold > 0, 'attacking nonstop, the party beats the Slime King and earns gold');
  check(end.foes.slime_king?.won === 1, 'the bestiary records the Slime King as defeated');
  await open('bestiary'); await shot('bestiary'); await close();

  await page.reload(); await game.until('window.tenfold?.ui()?.kit', 15000 * SLOW); await game.wait(800); await shot('title-continue');
  await key('Enter', 1, 500); await shot('load'); await key('Enter', 1, 500); await key('Enter', 1, 1000);
  check(!!await page.evaluate("!!window.tenfold.map() && window.tenfold.save().party.includes('leo')"), 'Continue loads the saved game');
  check(!errors.length, `no page errors ${errors.join(' | ')}`);
  await game.close();
}

async function size(w: number, h: number, port: number) {
  const g = await openGame({ ...opts, port, path: `/?seed=7&size=${w}x${h}`, width: w, height: h, storage: {} });
  await g.until('window.tenfold?.ui()?.kit', 15000 * SLOW); await g.wait(600);
  await g.press('Enter', 1, 800); await g.press('Enter', 1, 500);
  await g.until('!!window.tenfold.map()', 15000 * SLOW); await g.wait(300); await g.shot(`size-${w}x${h}-map`);
  void g.page.evaluate("void window.tenfold.fight('slimes')");
  await g.wait(1500); await g.shot(`size-${w}x${h}-battle`);
  for (let i = 0; i < 200 && await g.page.evaluate('!!window.tenfold.map()?.busy'); i++) await g.press('Enter', 1, 200);
  check(await g.page.evaluate('!window.tenfold.map()?.busy && window.tenfold.save().foes.slime?.won >= 1') as boolean && !g.errors.length, `at ${w}×${h}, title, map and a battle work ${g.errors.join(' | ')}`);
  await g.close();
}

/** El mismo combate en el ejemplo del motor y en el reproductor, recién empezada la partida: qué dice y cómo termina. */
async function duel(where: 'example' | 'tenfold', port: number): Promise<string> {
  const g: Game = await openGame({ ...opts, root: where === 'example' ? ENGINE : opts.root, port, storage: {} });
  await g.until(`window.${where}?.ui()?.kit`, 15000 * SLOW); await g.wait(600);
  await g.press('Enter', 1, 800); await g.press('Enter', 1, 500);
  await g.until(`!!window.${where}.map()`, 15000 * SLOW); await g.wait(300);
  await g.page.evaluate(`(() => {
    const scene = window.${where}.map().scene.get('battle'), show = scene.show;
    window.log = [];
    scene.show = function (ev) { window.log.push(JSON.stringify(ev, (k, v) => typeof v === 'function' || k === 'art' ? undefined : v)); return show.call(this, ev); };
    void window.${where}.fight('slimes');
  })()`);
  await g.wait(800);
  for (let i = 0; i < 200 && await g.page.evaluate(`!!window.${where}.map()?.busy`); i++) await g.press('Enter', 1, 200);
  const r = await g.page.evaluate(`JSON.stringify({ log: window.log, save: (({ gold, items, actors }) => ({ gold, items, actors }))(window.${where}.save()) })`) as string;
  await g.close();
  return r;
}

const duels = async () => {
  const [a, b] = await Promise.all([duel('example', 5316), duel('tenfold', 5317)]), x = JSON.parse(a), y = JSON.parse(b);
  check(x.log.length > 3 && a === b, `with the same seed, the battle is identical to the engine's example (${x.log.length} and ${y.log.length} steps)`);
  if (a !== b) { const i = x.log.findIndex((l: string, k: number) => l !== y.log[k]); console.log(i, x.log[i], '\n', y.log[i], '\n', JSON.stringify(x.save), '\n', JSON.stringify(y.save)); }
};
const parts = [splash, () => size(1280, 720, 5313), () => size(640, 360, 5314), () => size(540, 960, 5315), duels];
// Sin GPU, siete juegos a la vez se quitan el procesador unos a otros: en CI, la historia va sola y lo demás, de a uno.
if (process.env.CI) { await story(); for (const p of parts) await p(); } else await Promise.all([story(), ...parts.map(p => p())]);
process.exit(failures.length ? 1 : 0);
