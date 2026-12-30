// Leer y cambiar un valor del proyecto por su ruta, y saber qué valor traía de fábrica. Sin interfaz: lo usan los formularios
// del editor y las herramientas de los agentes.
import { defaultData, defaultManifest } from './defaults';
import { DOCS } from './descriptors/system';
import { initOf, type Field } from './fields';
import type { DocName, Project } from './project';
import { fieldAt, type Path } from './walk';

type Bag = Record<string | number, unknown>;
export const valueIn = (root: unknown, path: Path): unknown => path.reduce<unknown>((o, k) => (o && typeof o === 'object' && Object.hasOwn(o, k) ? (o as Bag)[k] : undefined), root);
export const sameValue = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

const factory = new Map<string, unknown>();
/** ¿Es de una ficha suelta (el manifiesto, las reglas…)? De esas hay un valor de fábrica. */
export const inOne = (path: Path): boolean => path[0] === 'manifest' || (path[0] === 'data' && DOCS[path[1] as DocName]?.shape === 'one');
/** Lo que trae un proyecto recién creado en esa ruta; `undefined` si no lo escribe. */
export function factoryRaw(p: Pick<Project, 'manifest'>, path: Path): unknown {
  const lang = p.manifest.language;
  if (!factory.has(lang)) factory.set(lang, { manifest: defaultManifest(lang), data: defaultData(lang) });
  return valueIn(factory.get(lang), path);
}

/** Un grupo de campos que falta nace entero: el motor reemplaza el suyo por el del proyecto, no los mezcla. */
const seed = (path: Path): Bag => { const f = fieldAt(path); return f?.kind === 'object' ? initOf(f) as Bag : {}; };
/** Cambia el valor de una ruta en el lugar (sirve sobre un borrador de immer). `undefined` lo quita: el motor usa entonces el suyo. */
export function putValue(p: Project, path: Path, value: unknown): void {
  const owners: Bag[] = [p as unknown as Bag], last = path.at(-1)!;
  path.slice(0, -1).forEach((k, i) => { owners.push((owners[i][k] ??= seed(path.slice(0, i + 1))) as Bag); });
  const owner = owners.at(-1)!;
  if (value !== undefined) {
    owner[last] = value;
    // Un ajuste que un proyecto nuevo no escribe y volvió a valer lo de fábrica se quita, venga de donde venga el cambio.
    const top = path.slice(0, 3), f = path.length > 3 && inOne(top) ? fieldAt(top) : undefined;
    if (f?.kind === 'object' && !f.optional && factoryRaw(p, top) === undefined && sameValue(valueIn(p, top), initOf(f))) delete owners[2][top[2]];
    return;
  }
  if (Array.isArray(owner)) { owner.splice(Number(last), 1); return; }
  delete owner[last];
  // Un grupo que podía faltar y quedó vacío también se va.
  for (let i = owners.length - 1; i > 1 && !Object.keys(owners[i]).length; i--) {
    const at = path.slice(0, i), f = fieldAt(at);
    if (at.length < 3 || f?.kind !== 'object' || !(f.optional || (inOne(at) && factoryRaw(p, at) === undefined))) break;
    delete owners[i - 1][path[i - 1]];
  }
}

/** El valor de fábrica de un campo: el de un proyecto recién creado o, en fichas, mapas y eventos, el de uno nuevo. */
export const factoryAt = (p: Project, path: Path, field: Field): unknown => (inOne(path) ? factoryRaw(p, path) : undefined) ?? (field.optional ? undefined : initOf(field));
/** Lo que vale un campo ahora: si el proyecto no lo dice y es obligatorio, el de fábrica. */
export const valueAt = (p: Project, path: Path, field: Field): unknown => valueIn(p, path) ?? (field.optional ? undefined : initOf(field));
/** ¿Quien hace el juego cambió este valor? Un campo opcional está cambiado si está puesto. */
export const isChanged = (field: Field, value: unknown, base: unknown): boolean => (field.optional && base === undefined ? value !== undefined : !sameValue(value, base));
