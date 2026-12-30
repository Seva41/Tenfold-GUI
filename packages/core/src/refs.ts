// Referencias entre las partes de un proyecto: qué ids existen de cada tipo, dónde se usa uno y cómo cambiarle el nombre en
// todas partes a la vez.
import type { RefKind } from './fields';
import type { DocName, Project, TiledTilesetRef } from './project';
import { walkProject, type Path, type Visit } from './walk';

/** De dónde sale cada tipo de id: un documento de fichas, o un registro dentro de otro. */
const HOME: Partial<Record<RefKind, readonly [DocName, ...string[]]>> = {
  actor: ['actors'], skill: ['skills'], enemy: ['enemies'], troop: ['troops'], item: ['items'], status: ['statuses'], element: ['elements'], tileset: ['tilesets'], tutorial: ['tutorials'], cutaway: ['cutaways'], common: ['common'],
  character: ['graphics', 'characters'], face: ['graphics', 'faces'], icon: ['graphics', 'icons'], sfx: ['audio', 'sfx'],
};
/** Tipos cuyos ids no están en ninguna lista: existen porque alguien los usa. */
const FREE: ReadonlySet<RefKind> = new Set<RefKind>(['flag', 'var', 'self', 'plate']);
/** Archivos de `assets/`. */
export const FILE_REFS: ReadonlySet<RefKind> = new Set<RefKind>(['image', 'audioFile', 'battleback']);

type Bag = Record<string, unknown>;
const dig = (p: Project, home: readonly string[]): Bag => home.reduce<Bag>((o, k) => (o[k] ?? {}) as Bag, p.data as unknown as Bag);

export interface Use { kind: RefKind; id: string; path: Path }

type EachUse = (u: Use, rename: (to: string) => void) => void;
/** Para `Walk`: llama a `fn` por cada id que haya en un campo. */
export function refVisit(fn: EachUse): Visit {
  return ({ field, value, path, owner, set }) => {
    const as = (v: unknown, to: string) => (typeof v === 'number' ? Number(to) : to);
    if (field.kind === 'ref') {
      if (value !== '' && value !== 0 && value !== undefined) fn({ kind: field.ref, id: String(value), path }, to => { set(as(value, to)); });
    } else if (field.kind === 'refs' && Array.isArray(value)) value.forEach((v, i) => { fn({ kind: field.ref, id: String(v), path: [...path, i] }, to => { value[i] = as(v, to); }); });
    else if (field.kind === 'record' && field.key !== 'text' && value && typeof value === 'object') {
      // Las claves de un registro que define ids (los personajes de una hoja, los efectos de sonido) no son usos.
      if (path[0] === 'data' && HOME[field.key]?.join('/') === path.slice(1).join('/')) return;
      if (field.key === 'music' && path.join('/') === 'data/audio/zones') return;
      for (const k of Object.keys(value)) fn({ kind: field.key, id: k, path: [...path, k] }, to => { renameKey(value as Bag, k, to); });
    } else if (field.kind === 'learn' && Array.isArray(value)) value.forEach((v, i) => { if (Array.isArray(v)) fn({ kind: 'skill', id: String(v[1]), path: [...path, i, 1] }, to => { v[1] = to; }); });
    else if (field.kind === 'graphic' && (value as Bag).kind === 'char') fn({ kind: 'character', id: String((value as Bag).key), path: [...path, 'key'] }, to => { (value as Bag).key = to; });
    else if (field.kind === 'target' && typeof value === 'number') fn({ kind: 'event', id: String(value), path }, to => { set(Number(to)); });
    else if (field.kind === 'choice' && path[0] === 'data' && path[1] === 'items' && path[3] === 'kind' && value !== 'item' && value !== 'key') fn({ kind: 'slot', id: String(value), path }, to => { owner.kind = to; });
  };
}
/** Los usos que ningún campo describe: los nombres alternativos de los sonidos y los tilesets de cada mapa. */
export function looseRefs(p: Project, fn: EachUse) {
  p.data.audio.sfxAliases.forEach((a, i) => { if (a[1]) fn({ kind: 'sfx', id: a[1], path: ['data', 'audio', 'sfxAliases', i, 1] }, to => { a[1] = to; }); });
  for (const [id, m] of Object.entries(p.maps)) m.tiled.tilesets.forEach((t: TiledTilesetRef, i) => { fn({ kind: 'tileset', id: t.name, path: ['maps', Number(id), 'tiled', 'tilesets', i, 'name'] }, to => { t.name = to; }); });
}

/** Llama a `fn` por cada id que el proyecto usa. `rename` cambia ese uso (sirve sobre un borrador de immer). */
export function eachRef(p: Project, fn: EachUse) { walkProject(p, refVisit(fn)); looseRefs(p, fn); }

/** Cambia una clave de un registro sin moverla de su lugar. */
function renameKey(bag: Bag, from: string, to: string) {
  const entries = Object.entries(bag);
  for (const k of Object.keys(bag)) delete bag[k];
  for (const [k, v] of entries) bag[k === from ? to : k] = v;
}

/** Los ids que existen de un tipo. De los que se inventan al escribirlos, los que se usan. */
export function idsOf(p: Project, kind: RefKind): string[] {
  if (kind === 'map') return Object.keys(p.maps);
  if (kind === 'slot') return p.data.progression.slots.map(s => s.id);
  if (kind === 'music') return [...new Set([...Object.keys(p.data.audio.zones), ...Object.keys(p.data.audio.music), ...Object.keys(p.data.audio.zoneAliases)])];
  const home = HOME[kind];
  if (home) return Object.keys(dig(p, home));
  if (!FREE.has(kind)) return [];
  const out = new Set<string>();
  eachRef(p, u => { if (u.kind === kind || (kind === 'flag' && u.kind === 'plate')) out.add(u.id); });
  return [...out].sort((a, b) => a.localeCompare(b));
}

/** Dónde se usa un id. Una placa y el interruptor que enciende son el mismo nombre. */
export function usesOf(p: Project, kind: RefKind, id: string): Path[] {
  const kinds = linked(kind), out: Path[] = [];
  eachRef(p, u => { if (kinds.includes(u.kind) && u.id === id) out.push(u.path); });
  return out;
}
const linked = (kind: RefKind): RefKind[] => (kind === 'flag' || kind === 'plate' ? ['flag', 'plate'] : [kind]);

/** Cambia el nombre de un id donde se define y donde se usa. Devuelve cuántos usos cambió, o `null` si no se puede. */
export function renameId(p: Project, kind: RefKind, from: string, to: string): number | null {
  if (!to || from === to || kind === 'map' || kind === 'event' || FILE_REFS.has(kind) || (!FREE.has(kind) && idsOf(p, kind).includes(to))) return null;
  const kinds = linked(kind);
  let n = 0;
  // Primero los usos: al renombrar la ficha cambian las rutas.
  const pending: (() => void)[] = [];
  eachRef(p, (u, rename) => { if (kinds.includes(u.kind) && u.id === from) { n++; pending.push(() => { rename(to); }); } });
  pending.forEach(run => { run(); });
  const home = HOME[kind];
  if (home) {
    const bag = dig(p, home);
    if (bag[from] === undefined) return n;
    renameKey(bag, from, to);
    const entry = bag[to] as Bag;
    if (home.length === 1 && entry && entry.id === from) entry.id = to;
  } else if (kind === 'slot') { const s = p.data.progression.slots.find(x => x.id === from); if (s) s.id = to; for (const tab of p.data.interface.itemTabs) tab.kinds = tab.kinds.map(k => (k === from ? to : k)); }
  else if (kind === 'music') for (const bag of [p.data.audio.music, p.data.audio.zones, p.data.audio.zoneAliases, p.data.audio.songs] as unknown as Bag[]) if (bag[from] !== undefined) renameKey(bag, from, to);
  return n;
}
