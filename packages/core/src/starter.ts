// Con qué parte un juego nuevo: el arte de inicio (el de la aldea de ejemplo), un personaje, un enemigo y un mapa chico
// donde ya se puede caminar. Todo se puede cambiar o borrar desde el editor.
import { setAmbient, type AmbientKind } from './ambient';
import { defaultData, defaultManifest, newMap } from './defaults';
import type { Lang } from './fields';
import type { CharacterArt, Project, TilesetEntry } from './project';

/** Tiles del tileset de inicio, por su número. */
export const START_TILES = { grass: 0, grass2: 1, path: 2, water: 3, wall: 4, floor: 5, tree: 6, flowers: 7, roof: 8, door: 9, bed: 10, table: 11, plate: 12, rock: 13 } as const;
const CHARACTERS = ['ana', 'leo', 'elder', 'slime', 'chest', 'chestOpen', 'block', 'sign'] as const;
const OBJECTS = new Set<string>(['chest', 'chestOpen', 'block', 'sign']);

export const startCharacters = (): Record<string, CharacterArt> => Object.fromEntries(CHARACTERS.map((id, row) => [id, { image: 'characters/starter.png', row, ...(OBJECTS.has(id) ? { object: true } : {}) }]));
export function startTileset(name: string): TilesetEntry {
  const solid = [START_TILES.water, START_TILES.wall, START_TILES.tree, START_TILES.roof, START_TILES.bed, START_TILES.table, START_TILES.rock];
  const props: TilesetEntry['props'] = Object.fromEntries(solid.map(t => [String(t), { solid: 15 }]));
  props[START_TILES.table] = { solid: 15, counter: true };
  props[START_TILES.grass2] = { region: 1 };
  for (const [t, ambient] of [[START_TILES.water, 'water'], [START_TILES.tree, 'canopy'], [START_TILES.flowers, 'flowers']] as const) props[t] = { ...props[t], ambient };
  return { name, image: 'tiles/starter.png', tile: 16, columns: 14, count: 14, props };
}
export const START_LAYERS = { es: ['Suelo', 'Detalles', 'Encima'], en: ['Ground', 'Details', 'Above'] } as const satisfies Record<Lang, readonly string[]>;
/** Marca una capa que se dibuja sobre los personajes. */
export const ABOVE = { name: 'above', type: 'bool', value: true } as const;

/** Un nombre como id: minúsculas, sin acentos ni espacios. */
export const slug = (s: string, fallback = 'game'): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || fallback;

export function starterProject(lang: Lang, name: string): Project {
  const t = (es: string, en: string) => (lang === 'es' ? es : en);
  const manifest = defaultManifest(lang), data = defaultData(lang), T = START_TILES;
  data.graphics = { ...data.graphics, characters: startCharacters(), shadow: 'characters/shadow.png', layout: { framesPerDir: 3, lift: 0, frameDy: 0, shadowDy: 7 } };
  data.tilesets = { starter: startTileset(t('Inicio', 'Starter')) };
  data.actors = { hero: { id: 'hero', name: t('Héroe', 'Hero'), role: t('Aventurero', 'Adventurer'), character: 'ana', base: { hp: 60, mp: 12, atk: 12, def: 8, mag: 6, res: 6, agi: 9 }, growth: { hp: 9, mp: 2, atk: 3, def: 2, mag: 1, res: 1, agi: 1 }, learn: [] } };
  data.enemies = { slime: { id: 'slime', name: 'Slime', level: 0, mult: {}, weak: ['fire'], actions: [{ skill: 'attack', weight: 1 }], art: { image: 'characters/starter.png', x: 16, y: 48, w: 16, h: 16 }, drop: { item: 'potion', chance: 0.3 } } };
  data.troops = { slime: { name: 'Slime', members: [{ enemy: 'slime' }] } };
  data.items = { potion: { id: 'potion', name: t('Poción', 'Potion'), desc: t('Recupera 40 de vida.', 'Restores 40 HP.'), price: 20, kind: 'item', target: 'ally', effects: [{ e: 'heal', flat: 40 }] } };

  const w = 24, h = 16, map = newMap(1, t('Primer mapa', 'First map'), w, h, data.tilesets, ['starter'], [...START_LAYERS[lang]]);
  const ground = map.tiled.layers[0].data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, edge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
    ground[i] = 1 + (edge ? T.tree : (x * 7 + y * 13) % 11 === 0 ? T.flowers : T.grass);
    if (edge) map.meta.collision[i] = 15;
  }
  setAmbient(map, ground.flatMap((g, i): [number, AmbientKind][] => (g === 1 + T.tree ? [[i, 'canopy']] : g === 1 + T.flowers ? [[i, 'flowers']] : [])));
  map.tiled.layers[2].properties = [ABOVE];
  manifest.id = slug(name);
  manifest.name = name;
  manifest.start = { ...manifest.start, map: 1, x: 12, y: 8, dir: 'down', party: ['hero'], items: { potion: 3 } };
  return { manifest, data, maps: { 1: map }, plugins: {} };
}
