// Los valores del proyecto en los formularios: leerlos, cambiarlos con su paso de deshacer y volver al de fábrica. Lo que no
// toca la interfaz está en `core/valueedit.ts`.
import { factoryAt, factoryRaw, FILE_REFS, idsOf, inOne, isChanged, nameOf, putValue, sameValue as same, valueAt, valueIn as at, type Field, type Fields, type L, type Path, type Project, type RefKind } from '@tenfold-studio/core';
import { S } from './strings';
import { change } from './store';

/** Los campos que hay dentro de un grupo, o de cada ficha de un registro o una lista. */
export const fieldsIn = (f: Field): Fields => (f.kind === 'object' || f.kind === 'list' ? f.fields : f.kind === 'record' ? fieldsIn(f.value) : {});
/** Cambia el valor de una ruta. `undefined` lo quita: el motor usa entonces el suyo. */
export function put(path: Path, value: unknown, name: L, key = path.join('/')) { change(S.changeField(name), p => { putValue(p as Project, path, value); }, key); }
/** Vuelve al valor de fábrica. El que un proyecto nuevo no escribe se quita: así recibe las mejoras del motor. */
export function restore(p: Project, path: Path, field: Field) { put(path, inOne(path) && path.length === 3 && factoryRaw(p, path) === undefined ? undefined : factoryAt(p, path, field), field.label); }

export { at, factoryAt, isChanged, same, valueAt };
export { nameOf };
export const choicesOf = (p: Project, kind: RefKind, assets: ReadonlySet<string>): string[] => (FILE_REFS.has(kind) ? [...assets].filter(f => (kind === 'audioFile' ? /\.(ogg|mp3|m4a|wav)$/i : /\.(png|jpe?g|webp|gif)$/i).test(f)) : idsOf(p, kind));
