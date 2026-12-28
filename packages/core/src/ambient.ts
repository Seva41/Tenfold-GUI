// El ambiente de un mapa: qué casillas llevan ondas, burbujas, hojas o mariposas. El motor guarda una lista por cada cosa
// (`AmbientData`); aquí cada casilla tiene un solo ambiente con nombre, que es como se pinta y como lo heredan los tiles.
import type { AmbientData } from 'tenfold-engine/map/ambient';
import { l, type L, type Option } from './fields';
import type { MapDoc } from './project';

export const AMBIENTS = {
  water: { label: l('Agua', 'Water'), help: l('Ondas y destellos', 'Ripples and glints'), color: '#3f9fe0' },
  deep: { label: l('Agua profunda', 'Deep water'), help: l('Ondas oscuras y destellos', 'Dark ripples and glints'), color: '#2f5fc4' },
  lava: { label: l('Lava', 'Lava'), help: l('Ondas y burbujas', 'Ripples and bubbles'), color: '#f0702a' },
  poison: { label: l('Veneno', 'Poison'), help: l('Ondas y burbujas', 'Ripples and bubbles'), color: '#a050c8' },
  glint: { label: l('Destello', 'Glint'), help: l('Algo que brilla', 'Something shiny'), color: '#f2d64a' },
  canopy: { label: l('Copa de árbol', 'Tree canopy'), help: l('Caen hojas', 'Leaves fall'), color: '#4c9a46' },
  flowers: { label: l('Flores', 'Flowers'), help: l('Vuelan mariposas', 'Butterflies fly around'), color: '#e07ab0' },
} as const satisfies Record<string, { label: L; help: L; color: string }>;
export type AmbientKind = keyof typeof AMBIENTS;
export const AMBIENT_KINDS = Object.keys(AMBIENTS) as AmbientKind[];

const opt = (value: NonNullable<AmbientData['weather']>, es: string, en: string): Option & { value: NonNullable<AmbientData['weather']> } => ({ value, label: l(es, en) });
export const WEATHERS = [
  opt('snow', 'Nieve', 'Snow'), opt('ash', 'Ceniza', 'Ash'), opt('sand', 'Arena al viento', 'Blowing sand'), opt('dust', 'Polvo dorado', 'Golden dust'), opt('embers', 'Chispas', 'Embers'), opt('pixels', 'Píxeles', 'Pixels'),
] as const;
/** Si el motor suma un clima, esto no compila hasta darle nombre. */
export const allWeathers: Exclude<NonNullable<AmbientData['weather']>, (typeof WEATHERS)[number]['value']> extends never ? true : never = true;

/** En qué listas del motor está cada ambiente. */
const LISTS: Readonly<Record<AmbientKind, readonly (readonly [keyof AmbientData, string?])[]>> = {
  water: [['ripples', 'water'], ['glints']], deep: [['ripples', 'deep'], ['glints']], lava: [['ripples', 'lava'], ['bubbles', 'lava']], poison: [['ripples', 'poison'], ['bubbles', 'poison']],
  glint: [['glints']], canopy: [['canopy']], flowers: [['flowers']],
};
const listOf = (d: AmbientData | undefined, [key, sub]: readonly [keyof AmbientData, string?]): readonly number[] => {
  const v = d?.[key] as unknown, list = sub ? (v as Record<string, number[]> | undefined)?.[sub] : v;
  return Array.isArray(list) ? list as number[] : [];
};
/** Un líquido manda sobre las demás listas donde también está la casilla. */
const ORDER: readonly AmbientKind[] = ['glint', 'canopy', 'flowers', 'poison', 'lava', 'deep', 'water'];

/** El ambiente de cada casilla que tiene alguno. */
export function ambientCells(d: AmbientData | undefined): Map<number, AmbientKind> {
  const out = new Map<number, AmbientKind>();
  for (const kind of ORDER) for (const i of listOf(d, LISTS[kind][0])) out.set(i, kind);
  return out;
}
/** Pone (o con '' quita) el ambiente de unas casillas. */
export function setAmbient(map: MapDoc, cells: Iterable<readonly [i: number, kind: AmbientKind | '']>) {
  const want = new Map(cells);
  if (!want.size) return;
  const d = map.meta.ambient, now = ambientCells(d);
  for (const [i, kind] of want) if (kind) now.set(i, kind); else now.delete(i);
  put(map, now);
}
/** Guarda las listas del motor a partir del ambiente de cada casilla, en orden (para que un diff sea corto). */
function put(map: MapDoc, cells: ReadonlyMap<number, AmbientKind>) {
  const { weather, clouds } = map.meta.ambient ?? {}, next: AmbientData = {};
  for (const [i, kind] of [...cells].sort((a, b) => a[0] - b[0])) for (const [key, sub] of LISTS[kind]) {
    const bag = next as Record<string, unknown>;
    if (!sub) ((bag[key] ??= []) as number[]).push(i);
    else (((bag[key] ??= {}) as Record<string, number[]>)[sub] ??= []).push(i);
  }
  if (weather) next.weather = weather;
  if (clouds) next.clouds = true;
  if (Object.keys(next).length) map.meta.ambient = next; else delete map.meta.ambient;
}
export function setWeather(map: MapDoc, patch: { weather?: AmbientData['weather'] | ''; clouds?: boolean }) {
  const next: AmbientData = { ...map.meta.ambient };
  if (patch.weather !== undefined) { if (patch.weather) next.weather = patch.weather; else delete next.weather; }
  if (patch.clouds !== undefined) { if (patch.clouds) next.clouds = true; else delete next.clouds; }
  if (Object.keys(next).length) map.meta.ambient = next; else delete map.meta.ambient;
}
/** Corre el ambiente al cambiar las medidas del mapa. `to` da la casilla nueva, o -1 si queda fuera. */
export function moveAmbient(map: MapDoc, to: (i: number) => number) {
  if (!map.meta.ambient) return;
  put(map, new Map([...ambientCells(map.meta.ambient)].map(([i, k]) => [to(i), k] as const).filter(([i]) => i >= 0)));
}
