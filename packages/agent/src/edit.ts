// Las operaciones con que un agente cambia el proyecto. Se prueban todas juntas sobre una copia: si una falla, o si el
// resultado trae errores que antes no había, no entra ninguna.
import {
  checkFields, copyEntry, copyEvent, copyMap, createEntry, createMap, DOCS, EVENT_TEMPLATES, floodOf, freeCell, gidOf, goodId, isFixed, mapIds, newPage, nextEventId, pasteEvent, placeTemplate, paint, putValue, readClip, readEvent, rectOf, refOf, renameId, resizeMap, checkShape, START_LAYERS, useTileset, validate, valueIn,
  type Cell, type DocName, type GamePage, type ManyDoc, type MapDoc, type Path, type Project, type RefKind, type TemplateId,
} from '@tenfold-studio/core';
import { current, isDraft, produce } from 'immer';
import { AgentError } from './host';
import { existing, formatPath, isDoc, parsePath, unitOf, type Unit } from './paths';
import { eventLines, js, layerIndex, problemLine } from './render';

export interface Op {
  op: 'set' | 'insert' | 'remove' | 'create' | 'copy' | 'rename' | 'place' | 'paint' | 'map';
  path?: string; value?: unknown; values?: unknown[]; at?: number;
  doc?: string; id?: string; name?: string; to?: string;
  map?: number; x?: number; y?: number; template?: string;
  layer?: string | number; tile?: string; solid?: number; region?: number; cells?: [number, number][]; rect?: [number, number, number, number]; fill?: [number, number];
  width?: number; height?: number; dx?: number; dy?: number; tileset?: string; layers?: string[]; folder?: string;
}
export interface Edited { project: Project; /** Lo mismo, para repetirlo sobre el proyecto de verdad. */ recipe: (p: Project) => void; notes: string[]; touched: Unit[]; warnings: string[] }

type Bag = Record<string, unknown>;
const isBag = (v: unknown): v is Bag => !!v && typeof v === 'object' && !Array.isArray(v);
const plain = <T,>(v: T): T => (isDraft(v) ? current(v as object) as T : v);
const int = (v: unknown, what: string, min = 0, max = 500): number => { if (!Number.isInteger(v) || (v as number) < min || (v as number) > max) throw new AgentError(`${what} should be an integer from ${min} to ${max}`); return v as number; };
const text = (v: unknown, what: string): string => { if (typeof v !== 'string' || !v.trim()) throw new AgentError(`“${what}” is missing`); return v; };

/** Lo que no se escribe a mano, y con qué se cambia. */
const SEALED: readonly [RegExp, string][] = [
  [/^maps\/\d+\/tiled(\/|$)/, 'use the paint or map operation'], [/^maps\/\d+\/meta\/(collision|counter|regions|brush|ambient)(\/(?!weather)|$)/, 'use the paint operation'], [/^maps\/\d+\/meta\/(width|height)$/, 'use the map operation'],
  [/^maps\/\d+(\/(meta|events))?$/, 'change one field or one event at a time'], [/^maps\/\d+\/(meta|events\/#\d+)\/id$/, 'ids are assigned by the project'], [/^tilesets\/[^/]+\/(tile|columns|count|margin|spacing)$/, 'cut tilesets in Tenfold Studio'],
  [/^manifest(\/formatVersion)?$/, 'change one field at a time'],
];
function open(p: Project, path: Path) {
  const at = formatPath(p, path), why = SEALED.find(([re]) => re.test(at))?.[1] ?? (path[0] === 'data' && path.length === 2 && DOCS[path[1] as DocName].shape === 'many' ? 'change one entry at a time' : undefined);
  if (why) throw new AgentError(`${at} can’t be written directly: ${why}`);
}

/** Un valor que llega para una lista: a los eventos y a las páginas se les completa lo que falte. */
function shaped(p: Project, list: Path, v: unknown): unknown {
  if (list[0] !== 'maps' || list[2] !== 'events') return v;
  if (list.length === 3) { const e = readEvent(v); if (!e) throw new AgentError('An event needs x, y and pages: [{…}]. Ask for schema "event", or use the place operation'); const map = p.maps[Number(list[1])]; return { ...e, id: map.events.some(x => x.id === e.id) || !e.id ? nextEventId(map) : e.id }; }
  if (list.length === 5 && list[4] === 'pages') { if (!isBag(v)) throw new AgentError('A page should be an object'); return newPage(v as Partial<GamePage>); }
  return v;
}

function cellsOf(m: MapDoc, o: Op, value: (i: number) => unknown): [number, number][] {
  const { width, height } = m.meta, ways = [o.cells, o.rect, o.fill].filter(Boolean).length;
  if (ways !== 1) throw new AgentError('Say where with one of cells: [[x,y]…], rect: [x,y,w,h] or fill: [x,y]');
  const cells = o.cells ?? (o.rect ? rectOf(o.rect[0], o.rect[1], o.rect[0] + int(o.rect[2], 'rect width', 1) - 1, o.rect[1] + int(o.rect[3], 'rect height', 1) - 1) : floodOf(width, height, int(o.fill![0], 'x', 0, width - 1), int(o.fill![1], 'y', 0, height - 1), value));
  for (const c of cells) if (!Array.isArray(c) || !Number.isInteger(c[0]) || !Number.isInteger(c[1]) || c[0] < 0 || c[1] < 0 || c[0] >= width || c[1] >= height) throw new AgentError(`${js(c)} is outside the map (${width}x${height})`);
  return cells;
}

function run(p: Project, o: Op, touch: (path: Path) => void): string[] {
  const mapOf = (): [number, MapDoc] => { const id = Number(o.map); if (!Object.hasOwn(p.maps, id)) throw new AgentError(`There is no map ${String(o.map)}. Maps: ${mapIds(p).join(', ')}`); return [id, p.maps[id]]; };
  const manyDoc = (doc: unknown): ManyDoc => { if (typeof doc !== 'string' || !isDoc(doc) || DOCS[doc].shape !== 'many') throw new AgentError(`doc should be one of: ${Object.entries(DOCS).filter(([, d]) => d.shape === 'many').map(([k]) => k).join(', ')}`); return doc as ManyDoc; };
  /** Le pone a una ficha recién creada el id pedido. */
  const named = (doc: ManyDoc, made: string): string => {
    if (!o.id || o.id === made) return made;
    if (!goodId(o.id)) throw new AgentError(`“${o.id}” isn’t a valid id: use letters, numbers, hyphens and underscores`);
    if (renameId(p, refOf(doc), made, o.id) === null) throw new AgentError(`There is already a ${refOf(doc)} “${o.id}”`);
    return o.id;
  };
  switch (o.op) {
    case 'set': {
      const path = parsePath(p, text(o.path, 'path'));
      open(p, path);
      if (o.value === undefined) throw new AgentError('“value” is missing. To delete something use remove');
      touch(path);
      // Una ruta con un nombre mal escrito no puede crear grupos nuevos: solo falta lo último, o un grupo que tiene descriptor.
      if (path[0] === 'maps') existing(p, path.slice(0, -1)); else existing(p, path.slice(0, path[0] === 'manifest' ? 1 : DOCS[path[1] as DocName].shape === 'many' ? 3 : 2));
      const owner = valueIn(p, path.slice(0, -1)), last = path.at(-1)!;
      if (Array.isArray(owner) && Number(last) >= owner.length) throw new AgentError(`${o.path}: the list has ${owner.length} items. To add one use insert`);
      const value = structuredClone(o.value), whole = path[0] === 'data' && path.length === 3 && DOCS[path[1] as DocName].shape === 'many';
      if (whole && isBag(value) && 'id' in DOCS[path[1] as DocName].fields) value.id = path[2];
      if (path[0] === 'maps' && path[2] === 'events' && path.length === 4) { const e = readEvent(value); if (!e) throw new AgentError('An event needs x, y and pages: [{…}]'); putValue(p, path, { ...e, id: (existing(p, path) as { id: number }).id }); } else putValue(p, path, path[0] === 'maps' && path.length === 6 ? shaped(p, path.slice(0, 5), value) : value);
      return [`${formatPath(p, path)} set`];
    }
    case 'insert': {
      const path = parsePath(p, text(o.path, 'path')), items = o.values ?? (o.value === undefined ? [] : [o.value]);
      if (!(path[0] === 'maps' && path.length === 3 && path[2] === 'events')) open(p, path);
      if (!items.length) throw new AgentError('“values” is missing: a list of what to insert');
      touch(path);
      if (valueIn(p, path) === undefined) { existing(p, path.slice(0, -1)); putValue(p, path, []); }
      const list = valueIn(p, path);
      if (!Array.isArray(list)) throw new AgentError(`${o.path} isn’t a list`);
      const at = o.at === undefined ? list.length : int(o.at, 'at', 0, list.length);
      items.forEach((v, i) => { list.splice(at + i, 0, shaped(p, path, structuredClone(v))); });
      if (path[0] === 'maps' && path.length === 3) return items.map((_, i) => { const at2 = [...path, at + i]; touch(at2); return `${formatPath(p, at2)} added`; });
      return [`${formatPath(p, path)}: ${items.length} added at ${at}, now ${list.length}`];
    }
    case 'remove': {
      const path = parsePath(p, text(o.path, 'path')), at = formatPath(p, path);
      existing(p, path);
      if (path[0] === 'maps' && path.length === 2) { if (mapIds(p).length === 1) throw new AgentError('A game needs at least one map'); touch(path); delete p.maps[Number(path[1])]; return [`${at} removed`]; }
      open(p, path);
      if (path[0] === 'data' && path.length === 3 && DOCS[path[1] as DocName].shape === 'many' && isFixed(path[1] as ManyDoc, String(path[2]))) throw new AgentError(`The engine needs ${at}`);
      touch(path);
      putValue(p, path, undefined);
      return [`${at} removed`];
    }
    case 'create': {
      const doc = manyDoc(o.doc), id = named(doc, createEntry(p, doc, text(o.name ?? o.id, 'name')));
      if (o.value !== undefined) { if (!isBag(o.value)) throw new AgentError('“value” should be an object with the fields to set'); const { id: _, ...rest } = structuredClone(o.value); Object.assign((p.data[doc] as unknown as Record<string, Bag>)[id], rest); }
      touch(['data', doc, id]);
      return [`${doc}/${id} created`];
    }
    case 'copy': {
      const path = parsePath(p, text(o.path, 'path'));
      existing(p, path);
      if (path[0] === 'maps' && path.length === 2) { const from = plain(p.maps[Number(path[1])]), id = copyMap(p, from, o.name ?? `${from.meta.name} 2`); return [`maps/${id} copied from maps/${path[1]}`]; }
      if (path[0] === 'maps' && path[2] === 'events' && path.length === 4) {
        const from = p.maps[Number(path[1])], e = from.events[Number(path[3])], clip = readClip(copyEvent(p, from, e)), id = o.map === undefined ? Number(path[1]) : mapOf()[0], { meta } = p.maps[id];
        if (clip?.tenfold !== 'event') throw new AgentError('That event can’t be copied');
        const [x, y] = o.x === undefined || o.y === undefined ? freeCell(p.maps[id], e.x, e.y) : [int(o.x, 'x', 0, meta.width - 1), int(o.y, 'y', 0, meta.height - 1)], made: Path = ['maps', id, 'events', pasteEvent(p, id, x, y, clip)];
        if (o.name) p.maps[id].events[Number(made[3])].name = o.name;
        touch(made);
        return [`${formatPath(p, made)} copied to ${x},${y}`];
      }
      if (path[0] !== 'data' || path.length !== 3) throw new AgentError('copy takes an entry (enemies/slime), a map (maps/2) or an event (maps/2/events/#5)');
      const doc = manyDoc(path[1]), from = String(path[2]), had = (p.data[doc] as unknown as Record<string, Bag>)[from], id = named(doc, copyEntry(p, doc, from, o.name ?? o.id ?? String(had.name ?? had.title ?? from)));
      touch(['data', doc, id]);
      return [`${doc}/${id} copied from ${doc}/${from}`];
    }
    case 'rename': {
      const to = text(o.to, 'to'), what = text(o.path, 'path'), loose = /^([a-z]+):(.+)$/i.exec(what), path = loose ? null : parsePath(p, what);
      if (path && (path[0] !== 'data' || path.length !== 3)) throw new AgentError('rename takes an entry (enemies/slime) or kind:id (flag:DoorOpen, var:Coins, music:town, sfx:door, character:elder, face:, icon:, slot:)');
      if (path) existing(p, path);
      const [kind, from] = path ? [refOf(manyDoc(path[1])), String(path[2])] : [loose![1] as RefKind, loose![2]];
      if (path && isFixed(path[1] as ManyDoc, from)) throw new AgentError(`The engine needs ${what}`);
      if ((path || !['flag', 'var', 'self', 'plate'].includes(kind)) && !goodId(to)) throw new AgentError(`“${to}” isn’t a valid id: use letters, numbers, hyphens and underscores`);
      const n = renameId(p, kind, from, to);
      if (n === null) throw new AgentError(`${what} can’t be renamed to “${to}”: that id is taken or its kind has no ids to rename`);
      return [`${what} is now ${path ? `${path[1]}/${to}` : `${kind}:${to}`}; ${n} uses updated`];
    }
    case 'place': {
      const [id, m] = mapOf(), x = int(o.x, 'x', 0, m.meta.width - 1), y = int(o.y, 'y', 0, m.meta.height - 1);
      if (!o.template || !Object.hasOwn(EVENT_TEMPLATES, o.template)) throw new AgentError(`template should be one of: ${Object.keys(EVENT_TEMPLATES).join(', ')}`);
      const taken = m.events.find(e => e.x === x && e.y === y);
      if (taken) throw new AgentError(`Event #${taken.id} is already at ${x},${y}. Free tile nearby: ${freeCell(m, x, y).join(',')}`);
      const { index } = placeTemplate(p, id, x, y, o.template as TemplateId, p.manifest.language), e = m.events[index];
      if (o.name) e.name = o.name;
      touch(['maps', id, 'events', index]);
      return [`maps/${id}/events/#${e.id} placed:`, ...eventLines(plain(e))];
    }
    case 'paint': {
      const [id, m] = mapOf(), { width } = m.meta;
      if ([o.tile, o.solid, o.region].filter(v => v !== undefined).length !== 1) throw new AgentError('Say what to paint with one of tile: "tileset:12" ("" erases), solid: 0 (free) to 15 (blocked), or region: number');
      touch(['maps', id, 'tiled']);
      if (o.tile === undefined) {
        const key = o.solid !== undefined ? 'collision' : 'regions', v = int(o.solid ?? o.region, key === 'collision' ? 'solid' : 'region', 0, key === 'collision' ? 15 : 255), cells = cellsOf(m, o, i => m.meta[key][i]);
        for (const [x, y] of cells) m.meta[key][y * width + x] = v;
        return [`maps/${id}: ${cells.length} tiles with ${key === 'collision' ? 'solid' : 'region'} ${v}`];
      }
      const layer = layerIndex(m, o.layer ?? 0), { data } = m.tiled.layers[layer], [, set, n] = /^(.+):(\d+)$/.exec(o.tile) ?? [];
      let gid = 0;
      if (o.tile !== '') {
        const entry = set && Object.hasOwn(p.data.tilesets, set) ? p.data.tilesets[set] : undefined;
        if (!entry || Number(n) >= entry.count) throw new AgentError(`tile should be "<tileset>:<number>". Tilesets: ${Object.entries(p.data.tilesets).map(([k, t]) => `${k} (0..${t.count - 1})`).join(', ')}`);
        if (!m.tiled.tilesets.some(t => t.name === set)) useTileset(m, set, entry);
        gid = gidOf(m.tiled, set, Number(n));
      }
      const cells = cellsOf(m, o, i => data[i]);
      paint(m, p.data.tilesets, layer, cells.map(([x, y]): Cell => ({ x, y, gid })));
      return [`maps/${id}: ${cells.length} tiles painted`];
    }
    case 'map': {
      if (o.map === undefined) {
        const set = o.tileset ?? Object.keys(p.data.tilesets)[0] ?? '', name = text(o.name, 'name');
        if (o.tileset !== undefined && !Object.hasOwn(p.data.tilesets, o.tileset)) throw new AgentError(`Tilesets: ${Object.keys(p.data.tilesets).join(', ')}`);
        const id = createMap(p, { name, width: int(o.width, 'width', 1), height: int(o.height, 'height', 1), tileset: set, layers: o.layers?.length ? o.layers : START_LAYERS[p.manifest.language], ...(o.tile ? { fill: Number(/:(\d+)$/.exec(o.tile)?.[1] ?? NaN) || 0 } : {}), ...(o.folder ? { folder: o.folder } : {}) });
        return [`maps/${id} created, tileset ${set || 'none'}`];
      }
      const [id, m] = mapOf(), before = m.events.length;
      touch(['maps', id, 'tiled']); touch(['maps', id, 'meta']);
      resizeMap(p, id, int(o.width ?? m.meta.width, 'width', 1), int(o.height ?? m.meta.height, 'height', 1), int(o.dx ?? 0, 'dx', -500), int(o.dy ?? 0, 'dy', -500));
      const lost = before - p.maps[id].events.length;
      return [`maps/${id} is now ${p.maps[id].meta.width}x${p.maps[id].meta.height}${lost ? `; ${lost} events fell outside and were removed` : ''}`];
    }
    default: throw new AgentError(`Unknown op “${String((o as { op: unknown }).op)}”`);
  }
}

/** Los que no estaban antes. Se comparan sin sus posiciones: insertar algo corre las de los que siguen. */
export function fresh<T extends { path: Path; text: { en: string } }>(before: readonly T[], after: readonly T[]): T[] {
  const key = (x: T) => `${x.path.filter(k => typeof k === 'string').join('/')}|${x.text.en}`, had = new Map<string, number>();
  for (const x of before) had.set(key(x), (had.get(key(x)) ?? 0) + 1);
  return after.filter(x => { const n = had.get(key(x)) ?? 0; if (n) had.set(key(x), n - 1); return !n; });
}

/** `stale`: ¿el agente leyó esto y después lo cambió otro? */
export function applyOps(base: Project, assets: ReadonlySet<string>, ops: readonly Op[], o: { plugins: boolean; stale: (u: Unit) => boolean }): Edited {
  let notes: string[] = [], touched = new Map<string, Unit>();
  const recipe = (p: Project) => {
    notes = []; touched = new Map();
    ops.forEach((op, i) => {
      try {
        notes.push(...run(p, op, path => {
          const u = unitOf(p, path);
          if (!touched.has(u.key) && o.stale(u)) throw new AgentError(`${u.key} changed since you read it. Read it again before editing it`);
          touched.set(u.key, u);
        }));
      } catch (e) { throw e instanceof AgentError ? new AgentError(`Nothing was changed. Operation ${i} (${op.op}): ${e.message}`) : e; }
    });
  };
  const project = produce(base, p => { recipe(p as Project); });
  if (!o.plugins && js(project.manifest.plugins) !== js(base.manifest.plugins)) throw new AgentError('Nothing was changed. Turning plugins on or off isn’t allowed here: the person has to allow plugins in Settings, Editor');
  const wrong = checkShape(project as unknown as Parameters<typeof checkShape>[0]);
  if (wrong) throw new AgentError(`Nothing was changed. ${wrong.file} would have the wrong shape at “${wrong.at}”`);
  const parts: Path[] = [['manifest'], ...Object.keys(DOCS).map((d): Path => ['data', d]), ...mapIds(project).map((id): Path => ['maps', id])];
  const moved = parts.filter(x => valueIn(base, x) !== valueIn(project, x));
  const misfits = moved.flatMap(x => fresh(valueIn(base, x) === undefined ? [] : checkFields(base, x), checkFields(project, x))), problems = fresh(validate(base, assets), validate(project, assets)), errors = problems.filter(x => x.level === 'error');
  if (misfits.length || errors.length) {
    const lines = [...misfits.map(x => `${formatPath(project, x.path)}: ${x.text.en}`), ...errors.map(x => problemLine(project, x))];
    throw new AgentError(`Nothing was changed. The result would have ${lines.length} new ${lines.length === 1 ? 'error' : 'errors'}:\n${lines.slice(0, 15).join('\n')}${lines.length > 15 ? `\n… ${lines.length - 15} more` : ''}`);
  }
  return { project, recipe, notes, touched: [...touched.values()], warnings: problems.filter(x => x.level === 'warn').map(x => problemLine(project, x)) };
}
