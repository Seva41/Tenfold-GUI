// Leer y cambiar un valor del proyecto por su ruta, y saber qué valor traía de fábrica.
import { defaultData, defaultManifest, FILE_REFS, idsOf, type Field, type L, type Path, type Project, type RefKind } from '@tenfold-gui/core';
import { S } from './strings';
import { change } from './store';

type Bag = Record<string | number, unknown>;
export const at = (root: unknown, path: Path): unknown => path.reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Bag)[k] : undefined), root);

/** Cambia el valor de una ruta. `undefined` lo quita: el motor usa entonces el suyo. */
export function put(path: Path, value: unknown, name: L) {
  change(S.changeField(name), p => {
    const owner = path.slice(0, -1).reduce<Bag>((o, k) => (o[k] ??= {}) as Bag, p as unknown as Bag), key = path.at(-1)!;
    if (value === undefined) { if (Array.isArray(owner)) owner.splice(Number(key), 1); else delete owner[key]; } else owner[key] = value;
  }, path.join('/'));
}

const factory = new Map<string, unknown>();
/** Lo que trae un proyecto recién creado en esa ruta (solo de los documentos que son una ficha). */
export function factoryAt(p: Project, path: Path): unknown {
  const lang = p.manifest.language;
  if (!factory.has(lang)) factory.set(lang, { manifest: defaultManifest(lang), data: defaultData(lang) });
  return at(factory.get(lang), path);
}
export const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** ¿Quien hace el juego cambió este valor? Un campo opcional está cambiado si está puesto. */
export const isChanged = (field: Field, value: unknown, base: unknown) => (field.optional && base === undefined ? value !== undefined : !same(value, base));

/** El nombre legible de un id. */
export function nameOf(p: Project, kind: RefKind, id: string): string {
  if (kind === 'map') return p.maps[Number(id)]?.meta.name || id;
  const d = p.data as unknown as Record<string, Record<string, { name?: string; title?: string }>>;
  const doc = ({ actor: 'actors', skill: 'skills', enemy: 'enemies', troop: 'troops', item: 'items', status: 'statuses', element: 'elements', tileset: 'tilesets', tutorial: 'tutorials', cutaway: 'cutaways', common: 'common' } as Partial<Record<RefKind, string>>)[kind];
  const e = doc ? d[doc]?.[id] : undefined;
  return (e?.name ?? e?.title) || id;
}
export const choicesOf = (p: Project, kind: RefKind, assets: ReadonlySet<string>): string[] => (FILE_REFS.has(kind) ? [...assets].filter(f => (kind === 'audioFile' ? /\.(ogg|mp3|m4a|wav)$/i : /\.(png|jpe?g|webp|gif)$/i).test(f)) : idsOf(p, kind));
