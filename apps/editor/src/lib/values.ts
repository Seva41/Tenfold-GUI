// Leer y cambiar un valor del proyecto por su ruta, y saber qué valor traía de fábrica.
import { defaultData, defaultManifest, DOCS, fieldAt, FILE_REFS, idsOf, initOf, nameOf, type DocName, type Field, type Fields, type L, type Path, type Project, type RefKind } from '@tenfold-studio/core';
import { S } from './strings';
import { change } from './store';

type Bag = Record<string | number, unknown>;
/** Los campos que hay dentro de un grupo, o de cada ficha de un registro o una lista. */
export const fieldsIn = (f: Field): Fields => (f.kind === 'object' || f.kind === 'list' ? f.fields : f.kind === 'record' ? fieldsIn(f.value) : {});
export const at = (root: unknown, path: Path): unknown => path.reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Bag)[k] : undefined), root);

/** Un grupo de campos que falta nace entero: el motor reemplaza el suyo por el del proyecto, no los mezcla. */
const seed = (path: Path): Bag => { const f = fieldAt(path); return f?.kind === 'object' ? initOf(f) as Bag : {}; };
/** Cambia el valor de una ruta. `undefined` lo quita: el motor usa entonces el suyo. */
export function put(path: Path, value: unknown, name: L, key = path.join('/')) {
  change(S.changeField(name), p => {
    const owners: Bag[] = [p as unknown as Bag], last = path.at(-1)!;
    path.slice(0, -1).forEach((k, i) => { owners.push((owners[i][k] ??= seed(path.slice(0, i + 1))) as Bag); });
    const owner = owners.at(-1)!;
    if (value !== undefined) {
      owner[last] = value;
      // Un ajuste que un proyecto nuevo no escribe y volvió a valer lo de fábrica se quita, venga de donde venga el cambio.
      const top = path.slice(0, 3), f = path.length > 3 && inOne(top) ? fieldAt(top) : undefined;
      if (f?.kind === 'object' && !f.optional && factoryRaw(p as Project, top) === undefined && same(at(p, top), initOf(f))) delete owners[2][top[2]];
      return;
    }
    if (Array.isArray(owner)) { owner.splice(Number(last), 1); return; }
    delete owner[last];
    // Un grupo que podía faltar y quedó vacío también se va.
    for (let i = owners.length - 1; i > 1 && !Object.keys(owners[i]).length; i--) {
      const at = path.slice(0, i), f = fieldAt(at);
      if (at.length < 3 || f?.kind !== 'object' || !(f.optional || (inOne(at) && factoryRaw(p as Project, at) === undefined))) break;
      delete owners[i - 1][path[i - 1]];
    }
  }, key);
}

const factory = new Map<string, unknown>();
const inOne = (path: Path) => path[0] === 'manifest' || (path[0] === 'data' && DOCS[path[1] as DocName]?.shape === 'one');
function factoryRaw(p: Project, path: Path): unknown {
  const lang = p.manifest.language;
  if (!factory.has(lang)) factory.set(lang, { manifest: defaultManifest(lang), data: defaultData(lang) });
  return at(factory.get(lang), path);
}
/** El valor de fábrica de un campo: el de un proyecto recién creado o, en fichas, mapas y eventos, el de uno nuevo. */
export const factoryAt = (p: Project, path: Path, field: Field): unknown => (inOne(path) ? factoryRaw(p, path) : undefined) ?? (field.optional ? undefined : initOf(field));
/** Lo que vale un campo ahora: si el proyecto no lo dice y es obligatorio, el de fábrica. */
export const valueAt = (p: Project, path: Path, field: Field): unknown => at(p, path) ?? (field.optional ? undefined : initOf(field));
/** Vuelve al valor de fábrica. El que un proyecto nuevo no escribe se quita: así recibe las mejoras del motor. */
export function restore(p: Project, path: Path, field: Field) { put(path, inOne(path) && path.length === 3 && factoryRaw(p, path) === undefined ? undefined : factoryAt(p, path, field), field.label); }
export const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** ¿Quien hace el juego cambió este valor? Un campo opcional está cambiado si está puesto. */
export const isChanged = (field: Field, value: unknown, base: unknown) => (field.optional && base === undefined ? value !== undefined : !same(value, base));

export { nameOf };
export const choicesOf = (p: Project, kind: RefKind, assets: ReadonlySet<string>): string[] => (FILE_REFS.has(kind) ? [...assets].filter(f => (kind === 'audioFile' ? /\.(ogg|mp3|m4a|wav)$/i : /\.(png|jpe?g|webp|gif)$/i).test(f)) : idsOf(p, kind));
