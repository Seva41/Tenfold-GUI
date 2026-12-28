// Del proyecto a los archivos de su carpeta y de vuelta. Los archivos se guardan con un formato propio, estable y legible en
// un diff: las listas cortas van en una línea y las de casillas, una línea por fila del mapa. Un archivo cuyo contenido no
// cambió no se vuelve a escribir, así que abrir y guardar deja todo igual byte a byte aunque alguien lo haya editado a mano.
import { defaultData, defaultManifest } from './defaults';
import { DOC_NAMES } from './descriptors/system';
import { migrate, type RawProject } from './migrate';
import { FORMAT_VERSION, mapIds, type GameEvent, type Manifest, type MapDoc, type MetaDoc, type PluginManifest, type Project, type ProjectData, type TiledMap } from './project';

/** Los archivos de texto de un proyecto: ruta (con `/`, desde la carpeta del proyecto) → contenido. */
export type Files = Record<string, string>;
export const MANIFEST_FILE = 'tenfold.json';
const WIDTH = 120;

/** JSON en una sola línea, con espacios. */
function inline(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(inline).join(', ')}]`;
  if (v && typeof v === 'object') {
    const parts = Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`);
    return parts.length ? `{ ${parts.join(', ')} }` : '{}';
  }
  return JSON.stringify(v) ?? 'null';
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
      const rows: string[] = [];
      for (let i = 0; i < v.length; i += grids.width) rows.push(next + v.slice(i, i + grids.width).join(','));
      return `[\n${rows.join(',\n')}\n${indent}]`;
    }
    const line = inline(v);
    if (line.length + indent.length + lead <= WIDTH) return line;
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

export function serialize(p: Project): Files {
  const out: Files = { [MANIFEST_FILE]: stringify(p.manifest) };
  for (const name of DOC_NAMES) out[`data/${name}.json`] = stringify(p.data[name]);
  for (const id of mapIds(p)) {
    const m = p.maps[id], grids = { keys: GRIDS, width: m.meta.width };
    out[`maps/map${id}.json`] = stringify(m.tiled, grids);
    out[`maps/map${id}.meta.json`] = stringify(m.meta, grids);
    out[`maps/map${id}.events.json`] = stringify(m.events);
  }
  return out;
}

const parsed = (text: string): unknown => { try { return JSON.parse(text); } catch { return undefined; } };
/** Compara dos archivos por lo que dicen, no por cómo están escritos. */
export const sameContent = (a: string | undefined, b: string): boolean => a === b || (a !== undefined && a.length > 0 && inline(parsed(a)) === inline(parsed(b)));

/** Lo que hay que escribir y borrar para que la carpeta (con los archivos `disk`) quede como el proyecto. */
export function changes(disk: Files, p: Project): { write: Files; remove: string[] } {
  const next = serialize(p), write: Files = {};
  for (const [path, text] of Object.entries(next)) if (!sameContent(disk[path], text)) write[path] = text;
  const remove = Object.keys(disk).filter(path => path.startsWith('maps/') && isProjectFile(path) && !(path in next));
  return { write, remove };
}

export class ProjectError extends Error {
  constructor(readonly code: 'missing' | 'json' | 'newer', readonly file: string, readonly detail = '') { super(`${code}: ${file} ${detail}`.trim()); }
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** Completa con los valores de fábrica lo que falte en el primer nivel de una ficha. */
const over = <T extends object>(base: T, v: unknown): T => isObject(v) ? { ...base, ...v } as T : base;

/** Lee un proyecto. Un documento que falta queda de fábrica; un JSON roto es un error que dice qué archivo es. */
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

  const lang = manifest.language === 'es' ? 'es' : 'en';
  const base = defaultData(lang), baseManifest = defaultManifest(lang);
  const data = Object.fromEntries(DOC_NAMES.map(name => [name, over(base[name], raw.data[name])])) as unknown as ProjectData;
  const maps: Record<number, MapDoc> = {};
  for (const [id, m] of Object.entries(raw.maps)) maps[Number(id)] = { tiled: m.tiled as TiledMap, meta: { ...(m.meta as MetaDoc), id: Number(id) }, events: m.events as GameEvent[] };
  const plugins: Record<string, PluginManifest> = {};
  for (const path of Object.keys(files)) {
    const id = PLUGIN_FILE.exec(path)?.[1];
    if (id) plugins[id] = { ...(read(path) as PluginManifest), id };
  }
  const m = over(baseManifest, raw.manifest);
  return {
    manifest: { ...m, screen: over(baseManifest.screen, m.screen), start: over(baseManifest.start, m.start), save: over(baseManifest.save, m.save) } satisfies Manifest,
    data, maps, plugins,
  };
}
