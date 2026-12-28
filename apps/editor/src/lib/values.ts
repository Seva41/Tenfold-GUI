// Leer y cambiar un valor del proyecto por su ruta, y saber qué valor traía de fábrica.
import { defaultData, defaultManifest, DOCS, FILE_REFS, idsOf, initOf, nameOf, type DocName, type Field, type L, type Path, type Project, type RefKind } from '@tenfold-gui/core';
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
/** El valor de fábrica de un campo: el de un proyecto recién creado o, en fichas, mapas y eventos, el de uno nuevo. */
export function factoryAt(p: Project, path: Path, field: Field): unknown {
  if (path[0] !== 'manifest' && (path[0] !== 'data' || DOCS[path[1] as DocName]?.shape !== 'one')) return field.optional ? undefined : initOf(field);
  const lang = p.manifest.language;
  if (!factory.has(lang)) factory.set(lang, { manifest: defaultManifest(lang), data: defaultData(lang) });
  return at(factory.get(lang), path);
}
export const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** ¿Quien hace el juego cambió este valor? Un campo opcional está cambiado si está puesto. */
export const isChanged = (field: Field, value: unknown, base: unknown) => (field.optional && base === undefined ? value !== undefined : !same(value, base));

export { nameOf };
export const choicesOf = (p: Project, kind: RefKind, assets: ReadonlySet<string>): string[] => (FILE_REFS.has(kind) ? [...assets].filter(f => (kind === 'audioFile' ? /\.(ogg|mp3|m4a|wav)$/i : /\.(png|jpe?g|webp|gif)$/i).test(f)) : idsOf(p, kind));
