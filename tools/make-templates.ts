// Arma el proyecto de ejemplo (`templates/village`) desde el ejemplo jugable del motor: el arte dibujado con código pasa a
// PNG y los datos, los mapas y los eventos, a los archivos de un proyecto. Se corre a mano cuando cambia ese ejemplo o el
// formato: `npx tsx tools/make-templates.ts`.
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { ACTORS, ENEMIES, EVENTS, ITEMS, MAPS, SKILLS, TROOPS } from '../node_modules/tenfold-example/examples/basic/data';
import { ABOVE, defaultData, defaultManifest, newMap, serialize, START_LAYERS, startCharacters, startTileset, type AnyCmd, type GameEvent, type Project } from '../packages/core/src';

const root = path.resolve(import.meta.dirname, '..'), out = path.join(root, 'templates/village');
const example = path.join(root, 'node_modules/tenfold-example/examples/basic');

// ---------- Arte ----------

const entry = `
import { createArt } from ${JSON.stringify(path.join(example, 'art.ts'))};
const made = {};
createArt({ textures: { createCanvas(name, w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; made[name] = c; return { getContext: () => c.getContext('2d'), add() {}, refresh() {} }; } } });
window.art = Object.fromEntries(Object.entries(made).map(([k, c]) => [k, c.toDataURL('image/png')]));`;
const js = (await build({ stdin: { contents: entry, resolveDir: root, loader: 'ts' }, bundle: true, write: false, format: 'iife' })).outputFiles[0].text;
const browser = await chromium.launch(), page = await browser.newPage();
await page.addScriptTag({ content: js });
const art = await page.evaluate(() => (window as unknown as { art: Record<string, string> }).art);
await browser.close();
const FILES: Record<string, string> = { tiles: 'tiles/starter.png', chars: 'characters/starter.png', shadow: 'characters/shadow.png' };
for (const [name, file] of Object.entries(FILES)) {
  const to = path.join(out, 'assets', file);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, Buffer.from(art[name].split(',')[1], 'base64'));
}

// ---------- Datos ----------

const data = defaultData('en'), manifest = defaultManifest('en');
data.graphics = { ...data.graphics, characters: startCharacters(), shadow: FILES.shadow, layout: { framesPerDir: 3, lift: 0, frameDy: 0, shadowDy: 7 } };
data.tilesets = { village: startTileset('Village') };
data.skills = SKILLS;
data.items = ITEMS;
data.actors = Object.fromEntries(Object.entries(ACTORS).map(([id, a]) => [id, { ...a, character: id }]));
data.enemies = Object.fromEntries(Object.entries(ENEMIES).map(([id, e]) => [id, { ...e, art: { image: FILES.chars, x: 16, y: 48, w: 16, h: 16 } }]));
const TROOP_NAMES: Record<string, string> = { slime: 'A slime', slimes: 'Two slimes', king: 'Slime King' };
data.troops = Object.fromEntries(Object.entries(TROOPS).map(([id, ids]) => [id, { name: TROOP_NAMES[id] ?? id, members: ids.map(enemy => ({ enemy })) }]));
data.progression = { ...data.progression, maxLevel: 20, expToNext: '20 + level * 15', enemyExp: '6 + level * 4', enemyGold: '3 + level * 2', zoneLevel: 1 };
data.battle.onDefeat = { mode: 'heal', text: 'The party falls... and wakes up in the village.' };
data.interface.fixed = ['ana'];
data.title = { ...data.title, background: '#0b0f1a' };
data.credits = { styles: { big: { size: 40, color: '#ffffff' }, line: { size: 24, color: '#ffffff' } }, lines: [['big', 'Example Village'], 'gap', ['line', 'Made with Tenfold Engine']] };
Object.assign(manifest, { id: 'example-village', name: 'Example Village', version: '0.8', author: '' });
manifest.screen.background = '#0b0f1a';
manifest.start = { ...manifest.start, map: 1, x: 4, y: 9, dir: 'down', party: ['ana'], intro: '{move} to walk, {ok} to talk and examine, {menu} for the menu.' };

// La cinemática de la roca (examples/basic/cinematic.ts), escrita con fórmulas: el polvo y las piedras salen del segundo.
const DUST: [number, number, number][] = [[232, 220, 196], [204, 188, 160], [166, 148, 124]], X = 328, Y = 200, V = '(1 - (1 - clamp(u / 1.2)) ^ 3)';
data.cutaways = {
  rock: {
    name: 'The rock breaks', map: 1, view: [220, 130], end: 3, blocks: [7], breakAt: 1.4, gloom: '0.4 * ramp(t, 0, 0.4) * (1 - ramp(t, 1.4, 2.2))',
    shapes: [
      { kind: 'pool', layer: 'floor', from: 0, to: 1.4, colors: [[255, 230, 150]], values: { x: X, y: Y + 4, r: '34 * ramp(t, 0.4, 1.4)', alpha: 0.7 } },
      { kind: 'shockwave', layer: 'floor', from: 1.4, to: 2.4, colors: DUST, values: { x: X, y: Y + 4, r: '90 * u', w: '9 * (1 - u)', alpha: '1 - u' } },
      { kind: 'puff', layer: 'air', from: 1.4, to: 2.7, count: 14, colors: DUST, values: { x: `${X} + cos(rand(k) * tau) * mix(14, 40, rand(k + 30)) * ${V}`, y: `${Y} + (sin(rand(k) * tau) * mix(14, 40, rand(k + 30)) * 0.6 - 10) * ${V}`, r: `6 + 9 * ${V}`, alpha: '1 - u / 1.3' } },
      { kind: 'rock', layer: 'air', from: 1.4, to: 3, count: 9, colors: [[190, 190, 200], [140, 140, 154], [96, 96, 112], [44, 42, 56]], values: { x: `${X} + (rand(k + 60) - 0.5) * 170 * u`, y: `${Y} - (60 + 70 * rand(k + 80)) * u + 190 * u * u`, r: '2 + 2.5 * rand(k + 90)', rot: 'u * 8' } },
    ],
    cues: [
      { at: 0.4, do: 'jolt', ms: 700, strength: 0.002 }, { at: 0.4, do: 'balloon', who: [20, 13], text: '?' },
      { at: 1.4, do: 'flash', ms: 120 }, { at: 1.4, do: 'jolt', ms: 500, strength: 0.005 }, { at: 1.9, do: 'hop', who: [20, 13] }, { at: 2.25, do: 'hop', who: [20, 13] },
    ],
  },
};

// ---------- Mapas y eventos ----------

const KEYS = Object.keys(startCharacters());
/** Sin claves vacías (`who: undefined`) y con los gráficos por nombre en vez de por fila. */
function clean(events: unknown): GameEvent[] {
  const list = JSON.parse(JSON.stringify(events)) as GameEvent[];
  for (const e of list) for (const p of e.pages) if (p.graphic.kind === 'char') p.graphic.key = KEYS[Number(p.graphic.key)];
  return list;
}
const project: Project = { manifest, data, maps: {}, plugins: {} };
for (const [key, m] of Object.entries(MAPS)) {
  const id = Number(key), doc = newMap(id, m.meta.name, m.meta.width, m.meta.height, data.tilesets, ['village'], [...START_LAYERS.en]);
  m.layers.forEach((grid, i) => { doc.tiled.layers[i].data = grid.flat().map(t => t + 1); });
  doc.tiled.layers[2].properties = [ABOVE];
  doc.meta = m.meta;
  doc.events = clean(EVENTS[id]);
  project.maps[id] = doc;
}
// El camino del sur termina donde espera el jefe: esa casilla se cierra hacia afuera.
project.maps[1].meta.collision[13 * 24 + 20] = 1;
// Lo que en el ejemplo es código (la cinemática al cubrir la losa) aquí es un evento automático: al terminar, la roca se va.
const village = project.maps[1].events, rock = village.find(e => e.name === 'Rock')!;
rock.pages[1].conds = [{ k: 'flag', name: 'RockGone', v: true }];
const off = { graphic: { kind: 'none' }, priority: 'below', through: true, move: 'fixed' } as const, cmds: AnyCmd[] = [{ t: 'cutaway', id: 'rock' }, { t: 'flag', name: 'RockGone', v: true }];
village.push({ id: 10, name: 'The rock breaks', x: 21, y: 0, pages: [{ conds: [{ k: 'flag', name: 'Bridge', v: true }], ...off, trigger: 'auto', cmds }, { conds: [{ k: 'flag', name: 'RockGone', v: true }], ...off, trigger: 'action', cmds: [] }] });

for (const [file, text] of Object.entries(serialize(project))) {
  const to = path.join(out, file);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, text);
}
console.log(`templates/village: ${Object.keys(serialize(project)).length} archivos`);
