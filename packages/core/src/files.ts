// Del proyecto a los archivos de su carpeta y de vuelta. Los archivos se guardan con un formato propio, estable y legible en
// un diff: las listas cortas van en una línea y las de casillas, una línea por fila del mapa. Un archivo cuyo contenido no
// cambió no se vuelve a escribir, así que abrir y guardar deja todo igual byte a byte aunque alguien lo haya editado a mano.
import { defaultData, defaultManifest } from './defaults';
import { DOC_NAMES } from './descriptors/system';
import { migrate, type RawProject } from './migrate';
import { checkShape } from './shape';
import { FORMAT_VERSION, mapIds, type GameEvent, type Manifest, type MapDoc, type MetaDoc, type PluginManifest, type Project, type ProjectData, type TiledMap } from './project';

/** Los archivos de texto de un proyecto: ruta (con `/`, desde la carpeta del proyecto) → contenido. */
export type Files = Record<string, string>;
export const MANIFEST_FILE = 'tenfold.json';
const WIDTH = 120;

/** JSON en una sola línea, con espacios. `null` si no cabe en `room`: se deja apenas se pasa, sin escribir el resto. */
function inline(v: unknown, room: number): string | null {
  if (!v || typeof v !== 'object') { const s = JSON.stringify(v) ?? 'null'; return s.length <= room ? s : null; }
  const list = Array.isArray(v), out: string[] = [];
  let left = room - 2;
  const put = (key: string, x: unknown): boolean => {
    const s = inline(x, left - key.length - (out.length ? 2 : 0));
    if (s === null) return false;
    left -= key.length + s.length + (out.length ? 2 : 0);
    out.push(key + s);
    return true;
  };
  if (list) { for (const x of v as unknown[]) if (!put('', x)) return null; } else {
    // Las llaves de un objeto con algo adentro llevan un espacio a cada lado.
    left -= 2;
    for (const [k, x] of Object.entries(v)) if (x !== undefined && !put(`${JSON.stringify(k)}: `, x)) return null;
    if (!out.length) return room >= 2 ? '{}' : null;
  }
  if (left < 0) return null;
  return list ? `[${out.join(', ')}]` : `{ ${out.join(', ')} }`;
}

/**
 * JSON legible: lo que cabe en una línea va en una línea. `grids` nombra las claves que son una casilla por número y el ancho
 * de su mapa.
 */
export function stringify(value: unknown, grids: { keys: readonly string[]; width: number } = { keys: [], width: 1 }): string {
  const go = (v: unknown, indent: string, key: string, lead: number): string => {
    if (!v || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
    const next = `${indent}  `;
    if (Array.isArray(v) && grids.keys.includes(key) && v.length > 0) {
      // Con un ancho que no sirve va todo en una fila: nunca se deja una casilla afuera.
      const rows: string[] = [], width = Number.isInteger(grids.width) && grids.width > 0 ? grids.width : v.length;
      for (let i = 0; i < v.length; i += width) rows.push(next + v.slice(i, i + width).join(','));
      return `[\n${rows.join(',\n')}\n${indent}]`;
    }
    const line = inline(v, WIDTH - indent.length - lead);
    if (line !== null) return line;
    if (Array.isArray(v)) return `[\n${v.map(x => next + go(x, next, '', 0)).join(',\n')}\n${indent}]`;
    return `{\n${Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => `${next}${JSON.stringify(k)}: ${go(x, next, k, k.length + 4)}`).join(',\n')}\n${indent}}`;
  };
  return `${go(value, '', '', 0)}\n`;
}

const MAP_FILE = /^maps\/map(\d+)\.json$/;
const PLUGIN_FILE = /^plugins\/([^/]+)\/plugin\.json$/;
const GRIDS = ['data', 'collision', 'counter', 'regions', 'brush'];

/** Los archivos de texto que forman el proyecto (los demás, imágenes y código, no pasan por aquí). */
export const isProjectFile = (path: string): boolean => path === MANIFEST_FILE || /^data\/[a-z]+\.json$/.test(path) || /^maps\/map\d+\.(json|meta\.json|events\.json)$/.test(path) || PLUGIN_FILE.test(path);

/** Lo ya escrito de cada parte del proyecto, y si dice lo mismo que el archivo con que se comparó la última vez. */
interface Written { text: string; /** El ancho del mapa; `null` si no tiene casillas. */ width: number | null; disk?: string; same?: boolean }
const written = new WeakMap<object, Written>();
/**
 * El texto de una parte. Se recuerda solo si está congelada (immer congela lo que devuelve, entero): entonces no puede haber
 * cambiado, y guardar un proyecto grande cuesta lo que se tocó y no lo que pesa.
 */
function write(v: object, width: number | null): Written {
  const had = written.get(v);
  if (had && had.width === width && Object.isFrozen(v)) return had;
  const w: Written = { text: width === null ? stringify(v) : stringify(v, { keys: GRIDS, width }), width };
  if (Object.isFrozen(v)) written.set(v, w); else written.delete(v);
  return w;
}
function writeAll(p: Project): Record<string, Written> {
  const plain = (v: object): Written => write(v, null), out: Record<string, Written> = { [MANIFEST_FILE]: plain(p.manifest) };
  for (const name of DOC_NAMES) out[`data/${name}.json`] = plain(p.data[name]);
  for (const id of mapIds(p)) {
    const m = p.maps[id];
    out[`maps/map${id}.json`] = write(m.tiled, m.meta.width);
    out[`maps/map${id}.meta.json`] = write(m.meta, m.meta.width);
    out[`maps/map${id}.events.json`] = plain(m.events);
  }
  return out;
}
export const serialize = (p: Project): Files => Object.fromEntries(Object.entries(writeAll(p)).map(([path, w]) => [path, w.text]));

/** Compara dos archivos por lo que dicen, no por cómo están escritos. */
export function sameContent(a: string | undefined, b: string): boolean {
  if (a === b) return true;
  if (!a) return false;
  try { return JSON.stringify(JSON.parse(a)) === JSON.stringify(JSON.parse(b)); } catch { return false; }
}

/** Lo que hay que escribir y borrar para que la carpeta (con los archivos `disk`) quede como el proyecto. */
export function changes(disk: Files, p: Project): { write: Files; remove: string[] } {
  const next = writeAll(p), out: Files = {};
  for (const [path, w] of Object.entries(next)) {
    const was = disk[path] as string | undefined;
    if (w.same === undefined || w.disk !== was) { w.disk = was; w.same = sameContent(was, w.text); }
    if (!w.same) out[path] = w.text;
  }
  const remove = Object.keys(disk).filter(path => path.startsWith('maps/') && isProjectFile(path) && !(path in next));
  return { write: out, remove };
}

export class ProjectError extends Error {
  constructor(readonly code: 'missing' | 'json' | 'newer' | 'shape', readonly file: string, readonly detail = '') { super(`${code}: ${file} ${detail}`.trim()); }
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** Completa con los valores de fábrica lo que falte en el primer nivel de una ficha. */
const over = <T extends object>(base: T, v: unknown): T => isObject(v) ? { ...base, ...v } as T : base;

/** Lee un proyecto. Un documento que falta queda de fábrica; uno roto, o con algo que no puede ir ahí, es un error que dice cuál es. */
export function parse(files: Files): Project {
  const read = (path: string): unknown => {
    try { return JSON.parse(files[path]); } catch (e) { throw new ProjectError('json', path, e instanceof Error ? e.message : ''); }
  };
  if (files[MANIFEST_FILE] === undefined) throw new ProjectError('missing', MANIFEST_FILE);
  const manifest = read(MANIFEST_FILE);
  if (!isObject(manifest)) throw new ProjectError('json', MANIFEST_FILE);
  const raw: RawProject = { manifest, data: {}, maps: {} };
  if (typeof manifest.formatVersion === 'number' && manifest.formatVersion > FORMAT_VERSION) throw new ProjectError('newer', MANIFEST_FILE, String(manifest.formatVersion));
  for (const name of DOC_NAMES) if (files[`data/${name}.json`] !== undefined) raw.data[name] = read(`data/${name}.json`);
  for (const path of Object.keys(files)) {
    const id = MAP_FILE.exec(path)?.[1];
    if (!id) continue;
    const meta = `maps/map${id}.meta.json`, events = `maps/map${id}.events.json`;
    if (files[meta] === undefined) throw new ProjectError('missing', meta);
    raw.maps[id] = { tiled: read(path), meta: read(meta), events: files[events] === undefined ? [] : read(events) };
  }
  migrate(raw);
  const bad = checkShape(raw);
  if (bad) throw new ProjectError('shape', bad.file, bad.at);

  const lang = manifest.language === 'es' ? 'es' : 'en';
  const base = defaultData(lang), baseManifest = defaultManifest(lang);
  const data = Object.fromEntries(DOC_NAMES.map(name => [name, over(base[name], raw.data[name])])) as unknown as ProjectData;
  const maps: Record<number, MapDoc> = {};
  for (const [id, m] of Object.entries(raw.maps)) {
    const meta = m.meta as MetaDoc, none = () => new Array<number>(meta.width * meta.height).fill(0);
    maps[Number(id)] = { tiled: m.tiled as TiledMap, meta: { ...meta, id: Number(id), counter: meta.counter ?? none(), regions: meta.regions ?? none() }, events: m.events as GameEvent[] };
  }
  const plugins: Record<string, PluginManifest> = {};
  for (const path of Object.keys(files)) {
    const id = PLUGIN_FILE.exec(path)?.[1];
    if (!id) continue;
    const own = read(path);
    if (!isObject(own)) throw new ProjectError('shape', path);
    plugins[id] = { ...(own as unknown as PluginManifest), id };
  }
  const m = over(baseManifest, raw.manifest);
  return {
    manifest: { ...m, language: lang, screen: over(baseManifest.screen, m.screen), start: over(baseManifest.start, m.start), save: over(baseManifest.save, m.save) } satisfies Manifest,
    data, maps, plugins,
  };
}
