// Cambios a un mapa: pintar, rellenar, autotiles, capas, medidas y tilesets. Todo son funciones sobre los datos (sirven sobre
// un borrador de immer) y sin dibujo, para poder probarlas solas.
//
// Una casilla hereda de sus tiles si bloquea, su región, etc. (`TilesetEntry.props`). Lo que alguien marcó a mano se respeta:
// al pintar solo cambia lo que todavía era igual a lo heredado.
import { N, E, S, W, NE, SE, SW, NW, pickBlob, type BlobTile } from 'tenfold-engine/dev/autotile';
import { ambientCells, AMBIENTS, moveAmbient, setAmbient, type AmbientKind } from './ambient';
import { shiftCutaway } from './cutkit';
import { newMap, tilesetRef } from './defaults';
import { mapIds, type MapDoc, type Project, type ProjectData, type TiledLayer, type TiledMap, type TileProps, type TilesetEntry } from './project';
import { ABOVE } from './starter';
import { walkProject } from './walk';

type Sets = Readonly<ProjectData['tilesets']>;

// ---------- Tiles ----------

/** Quita los bits de volteo que Tiled guarda en el número del tile. */
export const cleanGid = (raw: number): number => (raw & 0x1fffffff) >>> 0;
export interface TileRef { set: string; tile: number }
/** De qué tileset es un tile del mapa, y su número ahí. */
export function tileOf(m: Pick<TiledMap, 'tilesets'>, raw: number): TileRef | null {
  const gid = cleanGid(raw);
  if (!gid) return null;
  for (let i = m.tilesets.length - 1; i >= 0; i--) { const t = m.tilesets[i]; if (t.firstgid <= gid) return gid < t.firstgid + t.tilecount ? { set: t.name, tile: gid - t.firstgid } : null; }
  return null;
}
export const gidOf = (m: Pick<TiledMap, 'tilesets'>, set: string, tile: number): number => { const t = m.tilesets.find(x => x.name === set); return t && tile >= 0 && tile < t.tilecount ? t.firstgid + tile : 0; };
/** Dónde está un tile en la imagen de su hoja (px). */
export const tileXY = (t: Pick<TilesetEntry, 'tile' | 'columns' | 'margin' | 'spacing'>, tile: number): [number, number] => {
  const step = t.tile + (t.spacing ?? 0), m = t.margin ?? 0;
  return [m + (tile % t.columns) * step, m + Math.floor(tile / t.columns) * step];
};
/** Cuántos tiles caben en una imagen. */
export function sliceSheet(w: number, h: number, tile: number, margin = 0, spacing = 0): { columns: number; count: number } {
  const fit = (n: number) => Math.max(0, Math.floor((n - 2 * margin + spacing) / (tile + spacing)));
  const columns = Math.max(1, fit(w));
  return { columns, count: columns * Math.max(1, fit(h)) };
}

// ---------- Lo que una casilla hereda ----------

const LAYS = ['solid', 'counter', 'region', 'brush'] as const;
type Lays = Record<(typeof LAYS)[number], number>;
/** Lo que dicen los tiles de una casilla: de cada cosa manda el de más arriba que opine. */
export function inherited(sets: Sets, m: TiledMap, i: number): Lays {
  const out: Lays = { solid: 0, counter: 0, region: 0, brush: 0 }, left = new Set<(typeof LAYS)[number]>(LAYS);
  for (let k = m.layers.length - 1; k >= 0 && left.size; k--) {
    const at = m.layers[k].type === 'tilelayer' ? tileOf(m, m.layers[k].data[i]) : null, props = at && sets[at.set]?.props[at.tile];
    if (props) for (const l of left) { const v = props[l]; if (v !== undefined) { out[l] = Number(v); left.delete(l); } }
  }
  return out;
}
const store = { solid: 'collision', counter: 'counter', region: 'regions', brush: 'brush' } as const;
/** Pasa una casilla de lo que heredaba a lo que hereda ahora, sin tocar lo marcado a mano. */
function settle(map: MapDoc, i: number, before: Lays, after: Lays) {
  for (const l of LAYS) {
    if (before[l] === after[l]) continue;
    const { meta } = map, key = store[l];
    meta[key] ??= new Array<number>(meta.width * meta.height).fill(0);
    if (meta[key][i] === before[l]) meta[key][i] = after[l];
  }
}

/** El ambiente que dicen los tiles de una casilla (ondas en el agua, hojas en una copa). */
export function inheritedAmbient(sets: Sets, m: TiledMap, i: number): AmbientKind | '' {
  for (let k = m.layers.length - 1; k >= 0; k--) {
    const at = m.layers[k].type === 'tilelayer' ? tileOf(m, m.layers[k].data[i]) : null, kind = at && sets[at.set]?.props[at.tile]?.ambient;
    if (kind !== undefined && kind !== null) return kind in AMBIENTS ? kind as AmbientKind : '';
  }
  return '';
}
/** Pasa el ambiente de unas casillas de lo que heredaban a lo que heredan ahora, sin tocar lo pintado a mano. */
function settleAmbient(map: MapDoc, before: ReadonlyMap<number, AmbientKind | ''>, now: (i: number) => AmbientKind | '') {
  const moved = [...before].map(([i, was]) => [i, was, now(i)] as const).filter(([, was, is]) => was !== is);
  if (!moved.length) return;
  const cells = ambientCells(map.meta.ambient);
  setAmbient(map, moved.filter(([i, was]) => (cells.get(i) ?? '') === was).map(([i, , is]) => [i, is] as const));
}

// ---------- Capas ----------

export const isAbove = (y: Pick<TiledLayer, 'properties'>): boolean => !!y.properties?.some(p => p.name === ABOVE.name && p.value === true);
export function setAbove(y: TiledLayer, on: boolean) {
  const rest = (y.properties ?? []).filter(p => p.name !== ABOVE.name);
  if (on) y.properties = [...rest, { ...ABOVE }]; else if (rest.length) y.properties = rest; else delete y.properties;
}
/** Phaser busca las capas por su nombre: no puede haber dos iguales. */
export function layerName(m: TiledMap, name: string, except?: number): string {
  const taken = new Set(m.layers.filter((_, i) => i !== except).map(l => l.name)), base = name.trim() || '1';
  for (let n = 1; ; n++) { const s = n === 1 ? base : `${base} ${n}`; if (!taken.has(s)) return s; }
}
/** Agrega una capa encima de `after`. Devuelve su lugar. */
export function addLayer(map: MapDoc, name: string, after = map.tiled.layers.length - 1): number {
  const m = map.tiled, y: TiledLayer = { id: m.nextlayerid++, name: layerName(m, name), type: 'tilelayer', width: m.width, height: m.height, x: 0, y: 0, opacity: 1, visible: true, data: new Array<number>(m.width * m.height).fill(0) };
  if (m.layers[after] && isAbove(m.layers[after])) setAbove(y, true);
  m.layers.splice(after + 1, 0, y);
  return after + 1;
}
export function moveLayer(map: MapDoc, sets: Sets, from: number, to: number) {
  const { layers } = map.tiled;
  if (to < 0 || to >= layers.length || from === to) return;
  resettle(map, sets, () => { const [y] = layers.splice(from, 1); layers.splice(to, 0, y); });
}
export function removeLayer(map: MapDoc, sets: Sets, at: number) { if (map.tiled.layers.length > 1) resettle(map, sets, () => { map.tiled.layers.splice(at, 1); }); }
/** Hace un cambio que puede alterar lo que heredan todas las casillas. */
function resettle(map: MapDoc, sets: Sets, run: () => void) {
  const n = map.meta.width * map.meta.height, before = Array.from({ length: n }, (_, i) => inherited(sets, map.tiled, i)), air = new Map(before.map((_, i) => [i, inheritedAmbient(sets, map.tiled, i)]));
  run();
  before.forEach((b, i) => { settle(map, i, b, inherited(sets, map.tiled, i)); });
  settleAmbient(map, air, i => inheritedAmbient(sets, map.tiled, i));
}

// ---------- Pintar ----------

export interface Cell { x: number; y: number; gid: number }
/** Los tiles marcados «encima» van solos a la primera capa que se dibuja sobre los personajes. */
function layerFor(map: MapDoc, sets: Sets, layer: number, gid: number): number {
  const at = tileOf(map.tiled, gid);
  if (!at || !sets[at.set]?.props[at.tile]?.above || isAbove(map.tiled.layers[layer])) return layer;
  const up = map.tiled.layers.findIndex(y => y.type === 'tilelayer' && isAbove(y));
  return up < 0 ? layer : up;
}
export function paint(map: MapDoc, sets: Sets, layer: number, cells: readonly Cell[]) {
  const { tiled } = map, air = new Map<number, AmbientKind | ''>();
  for (const { x, y, gid } of cells) {
    if (x < 0 || y < 0 || x >= tiled.width || y >= tiled.height) continue;
    const data = tiled.layers[layerFor(map, sets, layer, gid)]?.data, i = y * tiled.width + x;
    if (!data || data[i] === gid) continue;
    const before = inherited(sets, tiled, i);
    if (!air.has(i)) air.set(i, inheritedAmbient(sets, tiled, i));
    data[i] = gid;
    settle(map, i, before, inherited(sets, tiled, i));
  }
  settleAmbient(map, air, i => inheritedAmbient(sets, tiled, i));
}

/** Un pincel de uno o más tiles, de izquierda a derecha y de arriba abajo. */
export interface Stamp { w: number; h: number; gids: readonly number[] }
/** El pincel repetido desde (ox, oy) en las casillas dadas, para que un dibujo de varios tiles calce al arrastrar. */
export const stampCells = (s: Stamp, cells: readonly (readonly [number, number])[], ox: number, oy: number): Cell[] => cells.map(([x, y]) => {
  const mod = (n: number, m: number) => ((n % m) + m) % m;
  return { x, y, gid: s.gids[mod(y - oy, s.h) * s.w + mod(x - ox, s.w)] };
});
export function rectOf(ax: number, ay: number, bx: number, by: number): [number, number][] {
  const out: [number, number][] = [];
  for (let y = Math.min(ay, by); y <= Math.max(ay, by); y++) for (let x = Math.min(ax, bx); x <= Math.max(ax, bx); x++) out.push([x, y]);
  return out;
}
/** Las casillas entre dos puntos: el mouse salta varias cuando va rápido. */
export function lineOf(ax: number, ay: number, bx: number, by: number): [number, number][] {
  const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
  return n ? Array.from({ length: n + 1 }, (_, i) => [Math.round(ax + (bx - ax) * i / n), Math.round(ay + (by - ay) * i / n)]) : [[ax, ay]];
}
/** Las casillas unidas a (x, y) que valen lo mismo según `value`. */
export function floodOf(w: number, h: number, x: number, y: number, value: (i: number) => unknown): [number, number][] {
  if (x < 0 || y < 0 || x >= w || y >= h) return [];
  const want = value(y * w + x), seen = new Uint8Array(w * h), out: [number, number][] = [[x, y]];
  seen[y * w + x] = 1;
  for (let q = 0; q < out.length; q++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = out[q][0] + dx, ny = out[q][1] + dy, i = ny * w + nx;
    if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen[i] || value(i) !== want) continue;
    seen[i] = 1; out.push([nx, ny]);
  }
  return out;
}

// ---------- Autotiles ----------

/** Un pincel de 47 piezas listo para usar: su plantilla ya se leyó de la imagen. */
export interface Blob { set: string; index: number; col: number; row: number; columns: number; template: readonly BlobTile[] }
export const BLOB_COLS = 10, BLOB_ROWS = 5;
const AROUND = [[N, 0, -1], [E, 1, 0], [S, 0, 1], [W, -1, 0], [NE, 1, -1], [SE, 1, 1], [SW, -1, 1], [NW, -1, -1]] as const;

/** A qué pincel pertenece un tile, y qué pieza es. */
function pieceAt(m: TiledMap, blobs: readonly Blob[], raw: number): { blob: Blob; sig: number } | null {
  const at = blobs.length ? tileOf(m, raw) : null;
  if (!at) return null;
  for (const blob of blobs) {
    if (blob.set !== at.set) continue;
    const dc = at.tile % blob.columns - blob.col, dr = Math.floor(at.tile / blob.columns) - blob.row, t = blob.template.find(x => x.dc === dc && x.dr === dr);
    if (t) return { blob, sig: t.sig };
  }
  return null;
}
/** Con qué se compara una casilla al rellenar: todas las piezas de un mismo pincel son el mismo terreno. */
export const terrainAt = (m: TiledMap, blobs: readonly Blob[], raw: number): string | number => { const p = pieceAt(m, blobs, raw); return p ? `${p.blob.set}/${p.blob.index}` : raw; };

/**
 * Las casillas que quedan al pintar con un autotile (o con tiles comunes, o al borrar): las pintadas y las vecinas de otro
 * autotile, con la pieza que corresponde. Fuera del mapa cuenta como más de lo mismo.
 */
export function fitBlobs(m: TiledMap, blobs: readonly Blob[], layer: number, painted: readonly (readonly [number, number])[], what: Blob | readonly Cell[]): Cell[] {
  const w = m.width, h = m.height, { data } = m.layers[layer], inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h;
  const next = new Map<number, Blob | number>();
  if ('template' in what) for (const [x, y] of painted) { if (inside(x, y)) next.set(y * w + x, what); }
  else for (const c of what) if (inside(c.x, c.y)) next.set(c.y * w + c.x, c.gid);
  const blobAt = (i: number): Blob | null => { const v = next.get(i); return v === undefined || typeof v === 'number' ? pieceAt(m, blobs, v ?? data[i])?.blob ?? null : v; };
  const out: Cell[] = [], done = new Set<number>();
  const fit = (x: number, y: number) => {
    const i = y * w + x;
    if (!inside(x, y) || done.has(i)) return;
    done.add(i);
    const v = next.get(i), blob = blobAt(i);
    if (typeof v === 'number') { out.push({ x, y, gid: v }); return; }
    if (!blob) return;
    const mask = AROUND.reduce((a, [bit, dx, dy]) => (!inside(x + dx, y + dy) || blobAt((y + dy) * w + x + dx) === blob ? a | bit : a), 0), piece = pickBlob(blob.template as BlobTile[], mask);
    // La pieza que ya estaba se queda si sirve igual: puede ser una variante puesta a mano.
    if (v === undefined && pieceAt(m, blobs, data[i])?.sig === piece.sig) return;
    out.push({ x, y, gid: gidOf(m, blob.set, (blob.row + piece.dr) * blob.columns + blob.col + piece.dc) });
  };
  for (const i of next.keys()) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) fit(i % w + dx, Math.floor(i / w) + dy);
  return out;
}

// ---------- Mapas ----------

export const nextMapId = (p: Pick<Project, 'maps'>): number => Math.max(0, ...Object.keys(p.maps).map(Number)) + 1;
export interface NewMap { name: string; width: number; height: number; tileset: string; layers: readonly string[]; /** Tile con que empieza la primera capa. */ fill?: number; folder?: string }
export function createMap(p: Project, o: NewMap): number {
  const id = nextMapId(p), use = p.data.tilesets[o.tileset] ? [o.tileset] : [], map = newMap(id, o.name, o.width, o.height, p.data.tilesets, use, [...o.layers]);
  if (map.tiled.layers.length > 1) setAbove(map.tiled.layers.at(-1)!, true);
  if (o.folder) map.meta.folder = o.folder;
  p.maps[id] = map;
  if (use.length && o.fill !== undefined) paint(map, p.data.tilesets, 0, rectOf(0, 0, o.width - 1, o.height - 1).map(([x, y]) => ({ x, y, gid: gidOf(map.tiled, o.tileset, o.fill!) })));
  return id;
}
/** Copia un mapa. Recibe el original sin borrador para poder clonarlo. */
export function copyMap(p: Project, from: MapDoc, name: string): number {
  const id = nextMapId(p), map = structuredClone(from);
  map.meta = { ...map.meta, id, name };
  delete map.meta.order;
  p.maps[id] = map;
  // Las puertas a sí mismo llevan a la copia.
  new Map([[from.meta.id, id]]).forEach((to, old) => { retarget(p, id, new Map([[old, to]])); });
  return id;
}
/** Cambia los destinos de las transferencias que salen de un mapa. */
export function retarget(p: Project, map: number, ids: ReadonlyMap<number, number>) {
  walkProject({ ...p, maps: { [map]: p.maps[map] } }, ({ field, value, path, set }) => { const to = path[0] === 'maps' && field.kind === 'ref' && field.ref === 'map' ? ids.get(Number(value)) : undefined; if (to !== undefined) set(to); });
}
/** Sube o baja un mapa en la lista. */
export function shiftMap(p: Project, id: number, by: number) {
  const ids = mapIds(p), i = ids.indexOf(id), folder = p.maps[id].meta.folder, sign = Math.sign(by);
  let j = i + sign;
  while (ids[j] !== undefined && p.maps[ids[j]].meta.folder !== folder) j += sign;
  if (ids[j] === undefined) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  ids.forEach((m, k) => { p.maps[m].meta.order = k; });
}

/** Los eventos que quedarían fuera con esas medidas. */
export const lostEvents = (map: MapDoc, width: number, height: number, dx: number, dy: number) => map.events.filter(e => e.x + dx < 0 || e.y + dy < 0 || e.x + dx >= width || e.y + dy >= height);
/** Cambia las medidas de un mapa corriendo lo que tiene (dx, dy) casillas. Los lugares que apuntan a él se corren igual. */
export function resizeMap(p: Project, id: number, width: number, height: number, dx = 0, dy = 0) {
  const map = p.maps[id], { tiled, meta } = map, w0 = tiled.width, h0 = tiled.height;
  const move = (a: readonly number[]) => {
    const out = new Array<number>(width * height).fill(0);
    for (let y = 0; y < h0; y++) for (let x = 0; x < w0; x++) if (x + dx >= 0 && y + dy >= 0 && x + dx < width && y + dy < height) out[(y + dy) * width + x + dx] = a[y * w0 + x];
    return out;
  };
  for (const y of tiled.layers) { if (y.type !== 'tilelayer') continue; y.data = move([...y.data]); y.width = width; y.height = height; }
  meta.collision = move([...meta.collision]); meta.counter = move([...meta.counter]); meta.regions = move([...meta.regions]);
  if (meta.brush) meta.brush = move([...meta.brush]);
  moveAmbient(map, i => { const x = i % w0 + dx, y = Math.floor(i / w0) + dy; return x >= 0 && y >= 0 && x < width && y < height ? y * width + x : -1; });
  tiled.width = meta.width = width; tiled.height = meta.height = height;
  const lost = new Set(lostEvents(map, width, height, dx, dy).map(e => e.id));
  map.events = map.events.filter(e => !lost.has(e.id));
  for (const e of map.events) { e.x += dx; e.y += dy; }
  const clamp = (n: unknown, max: number) => Math.min(max - 1, Math.max(0, Number(n)));
  walkProject(p, ({ field, value, owner }) => {
    if (field.kind !== 'ref' || field.ref !== 'map' || Number(value) !== id || typeof owner.x !== 'number' || typeof owner.y !== 'number') return;
    owner.x = clamp(owner.x + dx, width); owner.y = clamp(owner.y + dy, height);
  });
  if (dx || dy) for (const c of Object.values(p.data.cutaways)) if (Number(c.map) === id) shiftCutaway(c, dx, dy, p.data.graphics.tile);
}

// ---------- Tilesets ----------

/** Deja un tileset disponible en un mapa. Devuelve su primer número. */
export function useTileset(map: MapDoc, set: string, entry: TilesetEntry): number {
  const refs = map.tiled.tilesets, have = refs.find(t => t.name === set);
  if (have) return have.firstgid;
  const first = Math.max(1, ...refs.map(t => t.firstgid + t.tilecount));
  refs.push(tilesetRef(set, entry, first));
  return first;
}
/** Vuelve a numerar los tiles de un mapa: `to` dice qué tile queda en lugar de cada uno (`null`: ninguno). */
function renumber(map: MapDoc, refs: TiledMap['tilesets'], to: (t: TileRef) => TileRef | null) {
  const old = { tilesets: map.tiled.tilesets.map(t => ({ ...t })) }, next = { tilesets: refs };
  const swap = (raw: number) => { const at = tileOf(old, raw), t = at && to(at), gid = t ? gidOf(next, t.set, t.tile) : 0; return gid ? (gid | (raw & 0xe0000000)) >>> 0 : 0; };
  for (const y of map.tiled.layers) if (y.type === 'tilelayer') y.data = [...y.data].map(v => (v ? swap(v) : 0));
  for (const e of map.events) for (const q of e.pages) if (q.graphic.kind === 'tile') { const gid = swap(q.graphic.gid); q.graphic = gid ? { kind: 'tile', gid } : { kind: 'none' }; }
  map.tiled.tilesets = refs;
}
const refsFrom = (list: readonly [string, TilesetEntry][]) => { let first = 1; return list.map(([id, t]) => { const r = tilesetRef(id, t, first); first += t.count; return r; }); };
/** Quita un tileset de un mapa, con lo que estaba pintado con él. */
export function dropTileset(p: Project, map: MapDoc, set: string) {
  renumber(map, refsFrom(map.tiled.tilesets.filter(t => t.name !== set && p.data.tilesets[t.name]).map(t => [t.name, p.data.tilesets[t.name]])), t => (t.set === set ? null : t));
}
/** Cambia la imagen o los cortes de un tileset y acomoda los mapas que lo usan: cada tile sigue en su columna y fila. */
export function recutTileset(p: Project, set: string, cut: Pick<TilesetEntry, 'image' | 'tile' | 'columns' | 'count' | 'margin' | 'spacing'>) {
  const t = p.data.tilesets[set], old = t.columns;
  const move = (tile: number) => { const c = tile % old, n = Math.floor(tile / old) * cut.columns + c; return c < cut.columns && n < cut.count ? n : null; };
  t.props = Object.fromEntries(Object.entries(t.props).flatMap(([k, v]) => { const n = move(Number(k)); return n === null ? [] : [[String(n), v]]; }));
  Object.assign(t, cut);
  if (!cut.margin) delete t.margin;
  if (!cut.spacing) delete t.spacing;
  for (const id of mapIds(p)) {
    const map = p.maps[id];
    if (!map.tiled.tilesets.some(r => r.name === set)) continue;
    renumber(map, refsFrom(map.tiled.tilesets.filter(r => p.data.tilesets[r.name]).map(r => [r.name, p.data.tilesets[r.name]])), q => { if (q.set !== set) return q; const n = move(q.tile); return n === null ? null : { set, tile: n }; });
  }
}
/**
 * Cambia lo que heredan las casillas pintadas con unos tiles, en todos los mapas. `now` es el proyecto sin borrador: recorrer
 * todas las casillas por ahí es mucho más rápido.
 */
export function setTileProps(p: Project, now: Project, set: string, tiles: readonly number[], patch: Partial<TileProps>) {
  const entry = now.data.tilesets[set], props = { ...entry.props };
  for (const n of tiles) {
    const next = Object.fromEntries(Object.entries({ ...props[n], ...patch }).filter(([, v]) => v !== undefined));
    if (Object.keys(next).length) props[n] = next; else delete props[n];
  }
  p.data.tilesets[set].props = props;
  const after: Sets = { ...now.data.tilesets, [set]: { ...entry, props } };
  for (const id of mapIds(now)) {
    const { tiled } = now.maps[id], gids = new Set(tiles.map(n => gidOf(tiled, set, n)).filter(Boolean)), cells = new Set<number>();
    if (gids.size) for (const y of tiled.layers) if (y.type === 'tilelayer') y.data.forEach((v, i) => { if (v && gids.has(cleanGid(v))) cells.add(i); });
    for (const i of cells) settle(p.maps[id], i, inherited(now.data.tilesets, tiled, i), inherited(after, tiled, i));
    if ('ambient' in patch) settleAmbient(p.maps[id], new Map([...cells].map(i => [i, inheritedAmbient(now.data.tilesets, tiled, i)])), i => inheritedAmbient(after, tiled, i));
  }
}
