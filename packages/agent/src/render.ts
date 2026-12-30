// El proyecto como texto corto: una línea por comando, un carácter por casilla. Lo que se lee aquí se puede escribir de vuelta
// con `edit` sin perder nada; los números del mapa son la excepción, y para esos está la vista de tiles.
import { describeCommand, DOCS, isAbove, mapIds, tileOf, type DocName, type GameEvent, type MapDoc, type Path, type Project } from '@tenfold-studio/core';
import { AgentError } from './host';
import { formatPath } from './paths';

/** Tope de una respuesta, en caracteres. */
export const LIMIT = 12_000;
type Bag = Record<string, unknown>;
const isBag = (v: unknown): v is Bag => !!v && typeof v === 'object' && !Array.isArray(v);

/** JSON sin comillas en las claves: se entiende igual y ocupa menos. */
export function js(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(js).join(',')}]`;
  if (isBag(v)) return `{${Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => `${/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(k) ? k : JSON.stringify(k)}:${js(x)}`).join(',')}}`;
  return JSON.stringify(v) ?? 'null';
}
export const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Corta por líneas y dice cómo seguir. */
export function page(text: string, offset = 0, limit = LIMIT): string {
  const lines = text.split('\n');
  if (offset >= lines.length && offset > 0) return `(nothing after line ${lines.length})`;
  let n = offset, size = 0;
  for (; n < lines.length && (n === offset || size + lines[n].length + 1 <= limit - 120); n++) size += lines[n].length + 1;
  // Una sola línea más larga que todo el tope se corta: no hay cómo seguirla por líneas.
  const body = lines.slice(offset, n).join('\n'), cut = body.length > limit - 120 ? `${body.slice(0, limit - 160)}… (line cut)` : body;
  return n < lines.length ? `${cut}\n… ${lines.length - n} more lines: repeat with offset ${n}` : cut;
}

const isCmds = (v: unknown): v is Bag[] => Array.isArray(v) && v.length > 0 && v.every(c => isBag(c) && typeof c.t === 'string');
const isBranches = (v: unknown): v is Bag[][] => Array.isArray(v) && v.length > 0 && v.every(b => Array.isArray(b) && (b.length === 0 || isCmds(b))) && v.some(b => (b as unknown[]).length > 0);

/** Los comandos, uno por línea y con los de adentro más a la derecha. El número es su lugar en la ruta. */
export function commandLines(cmds: readonly Bag[], pad = ''): string[] {
  return cmds.flatMap((c, i) => {
    const nested: string[] = [], own = Object.entries(c).filter(([k, v]) => {
      if (k === 't' || v === undefined) return false;
      if (isCmds(v)) { nested.push(`${pad}  ${k}/`, ...commandLines(v, `${pad}    `)); return false; }
      if (isBranches(v)) { v.forEach((b, j) => { nested.push(`${pad}  ${k}/${j}/${b.length ? '' : ' (empty)'}`, ...commandLines(b, `${pad}    `)); }); return false; }
      return true;
    });
    return [`${pad}${i} ${String(c.t)}${own.map(([k, v]) => ` ${k}:${js(v)}`).join('')}`, ...nested];
  });
}

/** Cualquier valor: una clave por línea en el primer nivel, y los comandos en sus líneas. */
export function valueLines(v: unknown): string[] {
  if (isCmds(v)) return commandLines(v);
  if (Array.isArray(v)) return v.length ? v.map((x, i) => `${i} ${js(x)}`) : ['[] (empty list)'];
  if (!isBag(v)) return [js(v)];
  const out = Object.entries(v).filter(([, x]) => x !== undefined).flatMap(([k, x]) => (isCmds(x) ? [`${k}/`, ...commandLines(x, '  ')] : isBranches(x) ? x.flatMap((b, j) => [`${k}/${j}/`, ...commandLines(b, '  ')]) : [`${k}: ${js(x)}`]));
  return out.length ? out : ['{} (empty)'];
}

export function eventLines(e: GameEvent): string[] {
  return [`#${e.id} ${js(e.name)} at ${e.x},${e.y}`, ...e.pages.flatMap((g, i) => {
    const { cmds, ...rest } = g;
    return [` pages/${i} ${Object.entries(rest).filter(([k, v]) => !(k === 'conds' && (v as unknown[]).length === 0) && !(k === 'through' && v === false)).map(([k, v]) => `${k}:${js(v)}`).join(' ')}`, ...(cmds.length ? ['  cmds/', ...commandLines(cmds as unknown as Bag[], '   ')] : ['  cmds/ (empty)'])];
  })];
}
/** Un evento en una línea: dónde está, cómo se activa y qué es lo primero que hace. */
export function eventLine(p: Project, map: number, e: GameEvent): string {
  const g = e.pages[0], n = e.pages.reduce((a, q) => a + q.cmds.length, 0), first = g?.cmds[0];
  return `#${e.id} ${js(e.name)} ${e.x},${e.y} ${g?.trigger ?? ''}${e.pages.length > 1 ? ` ${e.pages.length} pages` : ''} ${n} cmds${first ? `: ${clip(describeCommand(p, first, 'en', map), 60)}` : ''}`;
}

// ---------- Listas ----------

/** Una ficha en una línea: su id, su nombre y lo que cabe de sus datos sueltos. */
function entryLine(id: string, e: Bag): string {
  const name = e.name ?? e.title, more = Object.entries(e).filter(([k, v]) => !['id', 'name', 'title', 'image', 'desc'].includes(k) && (typeof v !== 'object' || (Array.isArray(v) && v.length <= 4 && v.every(x => typeof x !== 'object')))).map(([k, v]) => `${k}:${js(v)}`).join(' ');
  return `${id}${name !== undefined && name !== id ? ` ${js(name)}` : ''}${more ? ` ${clip(more, 90)}` : ''}`;
}
export function docLines(p: Project, doc: DocName): string[] {
  const v = p.data[doc] as unknown as Bag;
  if (DOCS[doc].shape === 'one') return valueLines(v);
  const list = Object.entries(v).map(([id, e]) => entryLine(id, e as Bag));
  return list.length ? list : ['(empty)'];
}
export const mapLine = (p: Project, id: number): string => { const { meta, events } = p.maps[id]; return `${id} ${js(meta.name)} ${meta.width}x${meta.height}, ${events.length} events${meta.folder ? `, in ${js(meta.folder)}` : ''}`; };

// ---------- Mapas ----------

export interface Area { x: number; y: number; w: number; h: number }
export type MapView = 'solid' | 'tiles' | 'regions';
const MARKS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
/** Lo más que se dibuja de una vez. */
const MAX_W = 100, MAX_H = 60;

function grid(area: Area, cell: (x: number, y: number) => string): string[] {
  const { x: ax, y: ay, w, h } = area, cols = Array.from({ length: w }, (_, i) => ax + i), pad = String(ay + h - 1).length;
  return [
    ...(ax + w > 10 ? [`${' '.repeat(pad)} ${cols.map(x => (x % 10 ? ' ' : String(Math.floor(x / 10) % 10))).join('')}`] : []), `${' '.repeat(pad)} ${cols.map(x => x % 10).join('')}`,
    ...Array.from({ length: h }, (_, j) => `${String(ay + j).padStart(pad)} ${cols.map(x => cell(x, ay + j)).join('')}`),
  ];
}
export function areaOf(m: MapDoc, want?: readonly number[]): Area {
  const { width, height } = m.meta, [x = 0, y = 0, w = width, h = height] = want ?? [];
  if (x < 0 || y < 0 || x >= width || y >= height || w < 1 || h < 1) throw new AgentError(`area is [x, y, width, height] inside ${width}x${height}`);
  return { x, y, w: Math.min(w, width - x, MAX_W), h: Math.min(h, height - y, MAX_H) };
}

export function mapGrid(p: Project, id: number, view: MapView, want?: readonly number[], layer?: string | number): string[] {
  const m = p.maps[id], a = areaOf(m, want), { meta, tiled } = m, at = (x: number, y: number) => y * meta.width + x, all = a.w * a.h === meta.width * meta.height;
  const head = all ? '' : ` (showing x ${a.x}–${a.x + a.w - 1}, y ${a.y}–${a.y + a.h - 1} of ${meta.width}x${meta.height}; use area to see more)`;
  if (view === 'regions') return [`regions${head}: . none`, ...grid(a, (x, y) => { const r = meta.regions[at(x, y)]; return r ? (r < 10 ? String(r) : MARKS[(r - 10) % MARKS.length]) : '.'; })];
  if (view === 'tiles') {
    const i = layerIndex(m, layer ?? 0), { data, name } = tiled.layers[i], seen = new Map<number, string>();
    let spare = 0;
    const body = grid(a, (x, y) => { const g = data[at(x, y)]; if (!g) return '.'; if (!seen.has(g)) { if (seen.size < MARKS.length) seen.set(g, MARKS[seen.size]); else { spare++; return '?'; } } return seen.get(g)!; });
    const what = (g: number) => { const t = tileOf(tiled, g), props = t && p.data.tilesets[t.set]?.props[t.tile]; return t ? `${t.set}:${t.tile}${props?.solid ? ' solid' : ''}${props?.above ? ' above' : ''}` : `gid ${g}`; };
    return [`tiles of layer ${i} ${js(name)}${head}: . empty`, ...body, [...seen].map(([g, c]) => `${c}=${what(g)}`).join(', '), ...(spare ? [`? = ${spare} cells with other tiles: use a smaller area`] : [])];
  }
  const marks = new Map<string, string>(), inside = m.events.filter(e => e.x >= a.x && e.y >= a.y && e.x < a.x + a.w && e.y < a.y + a.h);
  inside.forEach((e, i) => { const k = `${e.x},${e.y}`; if (!marks.has(k)) marks.set(k, i < MARKS.length ? MARKS[i] : '*'); });
  return [`passage${head}: . free, # blocked, + blocked from some sides, letters are events`, ...grid(a, (x, y) => marks.get(`${x},${y}`) ?? (meta.collision[at(x, y)] === 15 ? '#' : meta.collision[at(x, y)] ? '+' : '.')),
    ...inside.map(e => `${marks.get(`${e.x},${e.y}`)}=${eventLine(p, id, e)}`)];
}
export function layerIndex(m: MapDoc, layer: string | number): number {
  const { layers } = m.tiled, i = typeof layer === 'number' ? layer : layers.findIndex(y => y.name === layer);
  if (!layers[i]) throw new AgentError(`No layer ${js(layer)}. Layers: ${layers.map((y, k) => `${k} ${js(y.name)}`).join(', ')}`);
  return i;
}
/** Un mapa: sus datos, sus capas y sus tilesets. Las casillas van aparte. */
export function mapHead(p: Project, id: number): string[] {
  const { meta, tiled } = p.maps[id], { collision: _c, counter: _k, regions, brush: _b, ambient, ...rest } = meta;
  return [`map ${mapLine(p, id)}`, `meta: ${js(rest)}`, `layers: ${tiled.layers.map((y, i) => `${i} ${js(y.name)}${isAbove(y) ? ' (above the player)' : ''}`).join(', ')}`, `tilesets: ${tiled.tilesets.map(t => `${t.name} (${t.tilecount} tiles)`).join(', ') || 'none'}`,
    ...(regions.some(Boolean) ? [`regions used: ${[...new Set(regions)].filter(Boolean).sort((a, b) => a - b).join(', ')} (view "regions")`] : []), ...(ambient?.weather ? [`weather: ${ambient.weather}`] : [])];
}

export const problemLine = (p: Project, x: { level: string; path: Path; text: { en: string }; at?: { x: number; y: number } }): string => `${x.level} ${formatPath(p, x.path)}: ${x.text.en}`;
export const mapsOf = (p: Project): string[] => mapIds(p).map(id => mapLine(p, id));
