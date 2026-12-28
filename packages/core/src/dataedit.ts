// Lo que se hace con las fichas de la base de datos (personajes, habilidades, enemigos…): crear, duplicar, borrar y dónde
// aparecen en la pantalla de combate. Sin interfaz: lo usan el editor y las pruebas.
import type { Rank } from 'tenfold-engine/battle/types';
import { BATTLE_SCREEN } from './descriptors/screen';
import { DOCS } from './descriptors/system';
import { initFields, type RefKind } from './fields';
import type { ActorEntry, CutawayEntry, DocName, EnemyEntry, ImageArt, ItemEntry, Project, TroopEntry } from './project';
import { idsOf } from './refs';
import { slug } from './starter';

/** Los documentos que son un registro de fichas. */
export type ManyDoc = { [K in DocName]: (typeof DOCS)[K] extends { shape: 'many' } ? K : never }[DocName];
export const refOf = (doc: ManyDoc): RefKind => DOCS[doc].ref;

const RESERVED = new Set(Object.getOwnPropertyNames(Object.prototype));
/** ¿Sirve como id? Letras, números, guiones y guion bajo; nada que choque con lo que ya trae un objeto. */
export const goodId = (id: string): boolean => /^[\p{L}\p{N}_][\p{L}\p{N}_-]*$/u.test(id) && !RESERVED.has(id);
/** Un id libre a partir de un nombre: `fuego`, `fuego-2`… */
export function freeId(taken: readonly string[], name: string, fallback: string): string {
  const base = slug(name, fallback), root = RESERVED.has(base) ? `${base}-1` : base;
  let id = root;
  for (let n = 2; taken.includes(id); n++) id = `${root}-${n}`;
  return id;
}

/** Con qué empieza una ficha nueva, además de los valores iniciales de sus campos. */
function begin(p: Project, doc: ManyDoc): Record<string, unknown> {
  switch (doc) {
    case 'actors': return { character: Object.keys(p.data.graphics.characters)[0] ?? '' } satisfies Partial<ActorEntry>;
    case 'skills': return { effects: [{ e: 'dmg', stat: 'atk', power: 1.3 }] };
    case 'items': return { target: 'ally', effects: [{ e: 'heal', flat: 30 }] } satisfies Partial<ItemEntry>;
    case 'troops': { const enemy = Object.keys(p.data.enemies)[0]; return { members: enemy ? [{ enemy }] : [] } satisfies Partial<TroopEntry>; }
    case 'cutaways': { const { map, x, y } = p.manifest.start, t = p.data.graphics.tile; return { map, view: [(x + 0.5) * t, (y + 0.5) * t] } satisfies Partial<CutawayEntry>; }
    default: return {};
  }
}
export function createEntry(p: Project, doc: ManyDoc, name: string): string {
  const bag = p.data[doc] as unknown as Record<string, Record<string, unknown>>, id = freeId(Object.keys(bag), name, refOf(doc)), { fields } = DOCS[doc];
  bag[id] = { ...initFields(fields), ...begin(p, doc), ...('id' in fields ? { id } : {}), ...('name' in fields ? { name } : 'title' in fields ? { title: name } : {}) };
  return id;
}
export function copyEntry(p: Project, doc: ManyDoc, from: string, name: string): string {
  const bag = p.data[doc] as unknown as Record<string, Record<string, unknown>>, id = freeId(Object.keys(bag), name, refOf(doc)), e = JSON.parse(JSON.stringify(bag[from])) as Record<string, unknown>;
  bag[id] = { ...e, ...('id' in e ? { id } : {}), ...('name' in e ? { name } : 'title' in e ? { title: name } : {}) };
  return id;
}
/** El motor usa siempre esta habilidad para el ataque común y este elemento para un golpe sin elemento. */
export const isFixed = (doc: ManyDoc, id: string): boolean => (doc === 'skills' && id === 'attack') || (doc === 'elements' && id === 'phys');

/** Cambia el tipo de un objeto y suelta lo que solo servía para el anterior. */
export function setItemKind(e: ItemEntry, kind: ItemEntry['kind']) {
  const wearable = kind !== 'item' && kind !== 'key';
  e.kind = kind;
  if (kind !== 'item') for (const k of ['target', 'effects', 'battleOnly', 'msg', 'special'] as const) delete e[k];
  else { e.target ??= 'ally'; e.effects ??= []; }
  if (!wearable) delete e.bonus;
}
/** Los objetos que un personaje puede llevar en un espacio (la misma regla del motor: `RpgState.canEquip`). */
export const wearables = (p: Project, slot: string, actor?: string): string[] => Object.keys(p.data.items).filter(id => { const i = p.data.items[id]; return i.kind === slot && (!actor || !i.users || i.users.includes(actor)); });

// ---------- Pantalla de combate ----------

type Spot = [number, number];
const COMMON: readonly Spot[][] = [[], [[300, 470]], [[230, 440], [400, 500]], [[200, 420], [380, 470], [220, 525]], [[180, 420], [370, 430], [210, 520], [410, 528]], [[160, 410], [350, 420], [470, 480], [190, 520], [380, 532]]];
const BOSS: readonly Spot[] = [[300, 500], [120, 432], [470, 448], [150, 540], [470, 540]];
export const MAX_FOES = 5;

export const isBoss = (e: EnemyEntry | undefined): boolean => !!e && (!!e.boss || !!e.rank);
export const rankName = (e: EnemyEntry | undefined): Rank | 'common' => e?.rank ?? (e?.boss ? 'boss' : 'common');
/** Dónde se para cada enemigo de un combate con `n`, si su grupo no dice otra cosa. */
export function standing(p: Project, n: number, boss: boolean): Spot[] {
  const { slots } = p.data.battle, own = boss ? slots?.boss : slots?.common?.[n], base = boss ? BOSS : COMMON[Math.min(MAX_FOES, n)] ?? [];
  return Array.from({ length: Math.min(n, MAX_FOES) }, (_, i) => own?.[i] ?? base[i] ?? [150 + i * 60, 470]);
}
/** Dónde se paran los enemigos de un grupo, en la pantalla de 1152×648. */
export function troopSpots(p: Project, t: TroopEntry): Spot[] {
  const base = standing(p, t.members.length, t.members.some(m => isBoss(p.data.enemies[m.enemy])));
  return t.members.map((m, i) => (m.x !== undefined && m.y !== undefined ? [m.x, m.y] : base[i] ?? [150 + i * 60, 470]));
}
/** Cuántas veces se amplía el dibujo de un enemigo: siempre por enteros, hasta acercarse al alto de su rango. */
export function foeScale(p: Project, e: EnemyEntry | undefined, height: number): number {
  if (e?.art?.scale) return e.art.scale;
  const tall = p.data.battle.config.rankHeight?.[rankName(e)] ?? BATTLE_SCREEN.rankHeight[rankName(e)];
  return Math.min(8, Math.max(1, Math.round(tall / Math.max(1, height))));
}
/** Dónde pisa cada integrante. */
export const partySpots = (p: Project): Spot[] => { const own = p.data.battle.config.partyFeet as Spot[] | undefined; return BATTLE_SCREEN.partyFeet.map((s, i) => own?.[i] ?? s); };

/** Los íconos que el combate busca por nombre: los de su barra de comandos, los de cada tipo de habilidad y los elementos. */
const ICON_NAMES = ['attack', 'skill', 'item', 'guard', 'flee', 'status', 'break', 'special', 'revive', 'heal', 'scan', 'defense', 'buff', 'debuff'];
export const battleIcons = (p: Project): string[] => [...new Set([...ICON_NAMES, ...Object.keys(p.data.elements)])];

// ---------- Imágenes ----------

/** Corta una hoja en cuadros iguales, de izquierda a derecha y de arriba abajo. */
export function sliceArt(image: string, width: number, height: number, w: number, h: number): ImageArt[] {
  const out: ImageArt[] = [];
  if (w > 0 && h > 0) for (let y = 0; y + h <= height; y += h) for (let x = 0; x + w <= width; x += w) out.push({ image, x, y, w, h });
  return out;
}
/** Suma imágenes a un registro (caras, íconos) con ids libres a partir de `name`. Devuelve los ids. */
export function addArt(p: Project, kind: 'faces' | 'icons', name: string, art: readonly ImageArt[]): string[] {
  const bag = p.data.graphics[kind];
  return art.map((a, i) => { const id = freeId(Object.keys(bag), art.length > 1 ? `${name}-${i + 1}` : name, kind === 'faces' ? 'face' : 'icon'); bag[id] = { ...a }; return id; });
}

/** Un nombre para una ficha nueva que no se confunda con otra: «Enemigo nuevo», «Enemigo nuevo 2»… */
export function freeName(p: Project, doc: ManyDoc, base: string): string {
  const taken = new Set(idsOf(p, refOf(doc)).map(id => { const e = (p.data[doc] as unknown as Record<string, { name?: string; title?: string }>)[id]; return e.name ?? e.title; }));
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base} ${n}`;
  return name;
}
