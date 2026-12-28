// Valores de fábrica: lo que tiene un proyecto recién creado y lo que se completa cuando falta un documento. Lo que ve el
// jugador va en el idioma del juego.
import { EN_STATUSES, DEFAULT_STATUSES } from 'tenfold-engine/battle/rules';
import { EN, ES } from 'tenfold-engine/text/locale';
import { initFields, type Lang } from './fields';
import { DOCS, MANIFEST_FIELDS, MENU_ENTRIES } from './descriptors/system';
import type { ElementEntry, InterfaceData, Manifest, MapDoc, OptionId, Project, ProjectData, StatusEntry, TiledTilesetRef, TilesetEntry } from './project';
import { FORMAT_VERSION } from './project';

export function defaultManifest(lang: Lang): Manifest {
  return { ...(initFields(MANIFEST_FIELDS) as unknown as Manifest), formatVersion: FORMAT_VERSION, id: 'game', name: lang === 'es' ? 'Mi juego' : 'My game', version: '0.1.0', language: lang };
}

const STATUS_COLORS: Record<string, string> = { stun: '#ffe066', sleep: '#a8b8ff', mute: '#c9a0ff', poison: '#9be37b' };
/** Los estados del motor, con sus mensajes como plantillas. */
export function defaultStatuses(lang: Lang): Record<string, StatusEntry> {
  return Object.fromEntries(Object.entries(lang === 'es' ? DEFAULT_STATUSES : EN_STATUSES).map(([id, s]) => {
    const { skip, ...rest } = s;
    return [id, { ...rest, ...(skip ? { skip: skip('{name}') } : {}), ...(STATUS_COLORS[id] ? { color: STATUS_COLORS[id] } : {}) }];
  }));
}

const ELEMENTS: Record<string, string> = { phys: '#dfe4ee', fire: '#ff7a3a', ice: '#7fdcff', bolt: '#ffe14a', dark: '#b57cff' };
/** Los elementos del motor (`phys` es el de un golpe sin elemento). */
export const defaultElements = (lang: Lang): Record<string, ElementEntry> => Object.fromEntries(Object.entries(ELEMENTS).map(([id, color]) => [id, { name: (lang === 'es' ? ES : EN).elements[id] ?? id, color }]));

const OPTION_ORDER: OptionId[] = ['master', 'music', 'sfx', 'mute', 'run', 'shake', 'ambient', 'fps', 'fpsCounter', 'buttons', 'fullscreen'];
const MENU: InterfaceData['menu'][number]['id'][] = ['items', 'equip', 'formation', 'bestiary', 'options', 'save', 'load', 'title', 'close'];

export function defaultData(lang: Lang): ProjectData {
  const one = (name: keyof typeof DOCS) => DOCS[name].shape === 'one' ? initFields(DOCS[name].fields) : {};
  const d = Object.fromEntries(Object.keys(DOCS).map(name => [name, one(name as keyof typeof DOCS)])) as unknown as ProjectData;
  const t = (es: string, en: string) => lang === 'es' ? es : en;
  // Las reglas vacías son las del motor: así una mejora de fábrica llega sola a los juegos que no las tocaron.
  d.rules = {};
  d.statuses = defaultStatuses(lang);
  d.elements = defaultElements(lang);
  d.skills = { attack: { id: 'attack', name: t('Atacar', 'Attack'), desc: t('Un golpe simple.', 'A simple hit.'), mp: 0, target: 'enemy', effects: [{ e: 'dmg', stat: 'atk', power: 1 }] } };
  d.progression = {
    ...d.progression,
    slots: [{ id: 'weapon', name: t('Arma', 'Weapon') }, { id: 'armor', name: t('Armadura', 'Armor') }, { id: 'accessory', name: t('Accesorio', 'Accessory') }],
    statNames: {},
    enemyStats: { hp: '30 + level * 8', mp: 0, atk: '7 + level * 2', def: '4 + level', mag: '5 + level * 2', res: '3 + level', agi: '5 + level' },
    zoneLevel: 'max(1, level)',
  };
  d.interface = {
    ...d.interface, theme: {}, options: OPTION_ORDER,
    menu: MENU.map(id => ({ id, label: MENU_ENTRIES[id][lang] })),
    itemTabs: [
      { name: t('Objetos', 'Items'), kinds: ['item'], empty: t('No tienes objetos.', 'You have no items.') },
      { name: t('Equipo', 'Gear'), kinds: ['weapon', 'armor', 'accessory'], empty: t('No tienes equipo.', 'You have no gear.') },
      { name: t('Clave', 'Key'), kinds: ['key'], empty: t('No tienes objetos clave.', 'You have no key items.') },
    ],
  };
  d.battle = { config: {}, fx: {}, lessons: {}, onDefeat: { mode: 'title' } };
  d.credits = { styles: { title: { size: 32, color: '#ffe066', bold: true, gap: 18 }, name: { size: 22, color: '#ffffff', gap: 8 } }, lines: [] };
  d.options.map = { zoom: 3 };
  d.world = { map: 0 };
  return d;
}

const across = (t: TilesetEntry, n: number) => 2 * (t.margin ?? 0) + n * t.tile + Math.max(0, n - 1) * (t.spacing ?? 0);
/** Datos del tileset como los pide Tiled; `path` es la imagen vista desde `maps/`. */
export const tilesetRef = (id: string, t: TilesetEntry, firstgid = 1): TiledTilesetRef => ({
  firstgid, name: id, image: `../assets/${t.image}`, imagewidth: across(t, t.columns), imageheight: across(t, Math.ceil(t.count / t.columns)),
  tilewidth: t.tile, tileheight: t.tile, tilecount: t.count, columns: t.columns, margin: t.margin ?? 0, spacing: t.spacing ?? 0,
});

/** Un mapa vacío con sus capas. */
export function newMap(id: number, name: string, width: number, height: number, tilesets: Record<string, TilesetEntry>, use: string[], layers: string[]): MapDoc {
  const n = width * height, zeros = () => new Array<number>(n).fill(0), tile = tilesets[use[0]]?.tile ?? 16;
  let gid = 1;
  const refs = use.map(t => { const r = tilesetRef(t, tilesets[t], gid); gid += r.tilecount; return r; });
  return {
    tiled: {
      type: 'map', version: '1.10', orientation: 'orthogonal', renderorder: 'right-down', infinite: false, width, height, tilewidth: tile, tileheight: tile,
      nextlayerid: layers.length + 1, nextobjectid: 1,
      layers: layers.map((layer, i) => ({ id: i + 1, name: layer, type: 'tilelayer', width, height, x: 0, y: 0, opacity: 1, visible: true, data: zeros() })),
      tilesets: refs,
    },
    meta: { id, name, width, height, bgm: '', bgs: '', disableDash: false, encounterStep: 30, encounters: [], collision: zeros(), counter: zeros(), regions: zeros() },
    events: [],
  };
}

export const emptyProject = (lang: Lang): Project => ({ manifest: defaultManifest(lang), data: defaultData(lang), maps: {}, plugins: {} });
