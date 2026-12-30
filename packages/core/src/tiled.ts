// Traer mapas hechos en Tiled: los dos formatos de archivo (.tmx y .json), con sus tilesets adentro o aparte, todas las formas
// en que Tiled guarda las casillas y, si están al lado, los datos (.meta.json) y eventos (.events.json) del motor. Sin disco:
// quien llama lee los archivos.
import type { MapMeta } from 'tenfold-engine/events/dsl';
import { l, type L } from './fields';
import { readEvent } from './eventedit';
import { cleanGid, retarget, setAbove, nextMapId, inherited, sliceSheet } from './mapedit';
import { tilesetRef } from './defaults';
import type { GameEvent, MetaDoc, Project, TiledLayer, TiledMap, TileProps, TilesetEntry } from './project';
import { slug } from './starter';

type Bag = Record<string, unknown>;
const isBag = (v: unknown): v is Bag => !!v && typeof v === 'object' && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown, or = 0): number => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : or);

export class TiledError extends Error { constructor(readonly text: L) { super(text.en); } }
const fail = (es: string, en: string): never => { throw new TiledError(l(es, en)); };

// ---------- XML ----------

interface Node { tag: string; attrs: Record<string, string>; kids: Node[]; text: string }
const ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const unescape = (s: string) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e: string) => { if (e[0] !== '#') return ENTITIES[e] ?? m; const n = e[1].toLowerCase() === 'x' ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1)); return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''; });
/** Lo justo de XML para leer lo que escribe Tiled. */
export function parseXml(src: string): Node {
  const root: Node = { tag: '', attrs: {}, kids: [], text: '' }, stack = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<![^>]*>|<\/([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  for (const m of src.matchAll(re)) {
    const top = stack.at(-1)!;
    if (m[1]) { if (stack.length < 2 || top.tag !== m[1]) fail('El archivo de Tiled está mal formado', 'The Tiled file is malformed'); stack.pop(); }
    else if (m[2]) {
      const node: Node = { tag: m[2], attrs: {}, kids: [], text: '' };
      for (const a of m[3].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) node.attrs[a[1]] = unescape(a[2] ?? a[3]);
      top.kids.push(node);
      if (!m[4]) stack.push(node);
    } else if (m[5]) top.text += unescape(m[5]);
  }
  if (stack.length !== 1 || !root.kids.length) fail('El archivo de Tiled está mal formado', 'The Tiled file is malformed');
  return root.kids[0];
}
const kids = (n: Node, tag: string) => n.kids.filter(k => k.tag === tag);
const props = (n: Node) => kids(n, 'properties').flatMap(k => kids(k, 'property')).map(k => ({ name: k.attrs.name, type: k.attrs.type ?? 'string', value: k.attrs.type === 'bool' ? k.attrs.value === 'true' : ['int', 'float'].includes(k.attrs.type) ? Number(k.attrs.value) : k.attrs.value ?? k.text }));

/** Un `.tsx` como el `.json` de un tileset. */
function xmlSet(n: Node): Bag {
  const image = kids(n, 'image')[0]?.attrs;
  return { ...n.attrs, ...(image ? { image: image.source, imagewidth: image.width, imageheight: image.height } : {}), tiles: kids(n, 'tile').map(k => ({ id: Number(k.attrs.id), properties: props(k) })) };
}
function xmlLayer(n: Node): Bag {
  const base = { ...n.attrs, visible: n.attrs.visible !== '0', properties: props(n) };
  if (n.tag === 'group') return { ...base, type: 'group', layers: n.kids.filter(k => LAYER_TAGS.has(k.tag)).map(xmlLayer) };
  if (n.tag !== 'layer') return { ...base, type: n.tag };
  const data = kids(n, 'data')[0], { encoding, compression } = data?.attrs ?? {}, read = (d: Node) => (encoding ? d.text.trim() : kids(d, 'tile').map(k => Number(k.attrs.gid ?? 0))), chunks = data ? kids(data, 'chunk') : [];
  return { ...base, type: 'tilelayer', encoding, compression, ...(chunks.length ? { chunks: chunks.map(k => ({ ...k.attrs, data: read(k) })) } : { data: data ? read(data) : [] }) };
}
const LAYER_TAGS = new Set(['layer', 'group', 'objectgroup', 'imagelayer']);
/** Lee un mapa o un tileset de Tiled, en cualquiera de sus dos formatos. */
export function readTiled(text: string): Bag {
  if (!text.trimStart().startsWith('<')) {
    try { const v: unknown = JSON.parse(text); if (isBag(v)) return v; } catch { /* se dice abajo */ }
    return fail('El archivo no es de Tiled', 'It isn’t a Tiled file');
  }
  const n = parseXml(text);
  if (n.tag === 'tileset') return xmlSet(n);
  if (n.tag !== 'map') return fail('El archivo no es de Tiled', 'It isn’t a Tiled file');
  return { ...n.attrs, infinite: n.attrs.infinite === '1', tilesets: kids(n, 'tileset').map(xmlSet), layers: n.kids.filter(k => LAYER_TAGS.has(k.tag)).map(xmlLayer) };
}

// ---------- Del archivo a un mapa del proyecto ----------

/** Lo que `importTiled` necesita de quien lee los archivos. */
export interface TiledSource {
  /** Un tileset aparte, por la ruta que dice el mapa. */
  tileset(source: string): Bag;
  /** Copia la imagen de un tileset a `assets/` y devuelve su ruta ahí. `from`: el tileset aparte que la nombra, si lo hay. */
  image(source: string, from?: string): string;
  inflate(bytes: Uint8Array, how: 'zlib' | 'gzip'): Uint8Array;
}
export interface ImportedMap { name: string; id?: number; /** Sin tilesets: van aparte, en `sets`, hasta sumarlo a un proyecto. */ tiled: TiledMap; sets: { firstgid: number; name: string; entry: TilesetEntry }[]; meta: Partial<MetaDoc>; events: GameEvent[]; notes: L[] }

function decode(raw: unknown, how: Bag, src: TiledSource): number[] {
  if (Array.isArray(raw)) return raw.map(Number);
  const text = String(raw ?? '').trim();
  if (how.encoding !== 'base64') return text ? text.split(',').map(Number) : [];
  let bytes: Uint8Array = Uint8Array.from(atob(text.replace(/\s/g, '')), c => c.charCodeAt(0));
  if (how.compression === 'zlib' || how.compression === 'gzip') bytes = src.inflate(bytes, how.compression);
  else if (how.compression) fail(`La compresión «${String(how.compression)}» no es compatible. En Tiled, elige CSV en las propiedades del mapa`, `“${String(how.compression)}” compression isn’t supported. In Tiled, choose CSV in the map properties`);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Array.from({ length: Math.floor(bytes.length / 4) }, (_, i) => view.getUint32(i * 4, true));
}

/** Las propiedades de un tile de Tiled que significan algo aquí. */
function tileProps(t: Bag): TileProps {
  const bag = Object.fromEntries(list(t.properties).filter(isBag).map(p => [String(p.name).toLowerCase(), p.value])), on = (...k: string[]) => k.some(x => bag[x] === true || bag[x] === 'true'), out: TileProps = {};
  if (on('solid', 'collides', 'collision', 'blocked')) out.solid = 15; else if (num(bag.solid) > 0) out.solid = num(bag.solid) & 15;
  if (on('counter')) out.counter = true;
  if (on('brush')) out.brush = true;
  if (on('above')) out.above = true;
  if (num(bag.region) > 0) out.region = num(bag.region);
  return out;
}

const MAX_CELLS = 1_000_000;
export function importTiled(raw: Bag, name: string, src: TiledSource, extra: { meta?: unknown; events?: unknown } = {}): ImportedMap {
  if (raw.orientation !== 'orthogonal') fail('Solo se pueden importar mapas ortogonales', 'Only orthogonal maps can be imported');
  const tile = num(raw.tilewidth), notes: L[] = [];
  if (!tile || tile !== num(raw.tileheight)) fail('Las casillas del mapa tienen que ser cuadradas', 'The map’s tiles must be square');

  const sets = list(raw.tilesets).filter(isBag).map(t => {
    const source = typeof t.source === 'string' ? t.source : undefined, s = source ? src.tileset(source) : t;
    if (typeof s.image !== 'string') return fail(`El tileset «${String(s.name ?? source)}» es una colección de imágenes. Junta los tiles en una sola imagen`, `The tileset “${String(s.name ?? source)}” is a collection of images. Put the tiles in a single image`);
    const size = num(s.tilewidth), margin = num(s.margin), spacing = num(s.spacing), cut = sliceSheet(num(s.imagewidth), num(s.imageheight), size || 1, margin, spacing);
    if (!size || size !== num(s.tileheight)) fail(`Los tiles de «${String(s.name)}» tienen que ser cuadrados`, `The tiles of “${String(s.name)}” must be square`);
    const entry: TilesetEntry = { name: String(s.name ?? 'Tileset'), image: src.image(s.image, source), tile: size, columns: num(s.columns) || cut.columns, count: num(s.tilecount) || cut.count, ...(margin ? { margin } : {}), ...(spacing ? { spacing } : {}), props: {} };
    for (const q of list(s.tiles).filter(isBag)) { const v = tileProps(q); if (Object.keys(v).length) entry.props[String(num(q.id))] = v; }
    return { firstgid: num(t.firstgid, 1), name: entry.name, entry };
  }).sort((a, b) => a.firstgid - b.firstgid);

  const flat = (layers: unknown[], prefix = '', shown = true, opacity = 1): Bag[] => layers.filter(isBag).flatMap(y => {
    const visible = shown && y.visible !== false, o = opacity * num(y.opacity, 1), title = prefix + String(y.name ?? '');
    if (y.type === 'group') return flat(list(y.layers), `${title}/`, visible, o);
    if (y.type === 'tilelayer') return [{ ...y, name: title, visible, opacity: o }];
    notes.push(y.type === 'objectgroup' ? l(`La capa de objetos «${title}» no se importó. Puedes crear eventos en su lugar`, `The object layer “${title}” wasn’t imported. You can create events instead`) : l(`La capa de imagen «${title}» no se importó`, `The image layer “${title}” wasn’t imported`));
    return [];
  });
  const layers = flat(list(raw.layers)), chunks = layers.flatMap(y => list(y.chunks).filter(isBag));
  // Un mapa infinito se recorta a lo que tiene pintado.
  const x0 = chunks.length ? Math.min(...chunks.map(c => num(c.x))) : 0, y0 = chunks.length ? Math.min(...chunks.map(c => num(c.y))) : 0;
  const width = chunks.length ? Math.max(...chunks.map(c => num(c.x) + num(c.width))) - x0 : num(raw.width), height = chunks.length ? Math.max(...chunks.map(c => num(c.y) + num(c.height))) - y0 : num(raw.height);
  if (!(width > 0 && height > 0 && width * height <= MAX_CELLS)) fail('Las medidas del mapa no son válidas', 'The map’s size isn’t valid');
  const taken = new Set<string>();
  const out = layers.map((y, i): TiledLayer => {
    let data = new Array<number>(width * height).fill(0);
    if (chunks.length) for (const c of list(y.chunks).filter(isBag)) decode(c.data, y, src).forEach((v, k) => { data[(num(c.y) - y0 + Math.floor(k / num(c.width))) * width + num(c.x) - x0 + k % num(c.width)] = v; });
    else { data = decode(y.data, y, src); if (data.length !== width * height) fail(`La capa «${String(y.name)}» está incompleta`, `The layer “${String(y.name)}” is incomplete`); }
    let title = String(y.name) || `${i + 1}`;
    for (let n = 2, base = title; taken.has(title); n++) title = `${base} ${n}`;
    taken.add(title);
    const layer: TiledLayer = { id: i + 1, name: title, type: 'tilelayer', width, height, x: 0, y: 0, opacity: num(y.opacity, 1), visible: y.visible !== false, data };
    const own = list(y.properties).filter(isBag);
    if (own.length) layer.properties = own.map(p => ({ name: String(p.name), type: String(p.type ?? 'string'), value: p.value }));
    // Si la capa no lo dice, el nombre suele decirlo.
    if (!own.some(p => p.name === 'above') && /above|over|encima|sobre|superior|roof|techo/i.test(title)) setAbove(layer, true);
    return layer;
  });
  if (!out.length) fail('El mapa no tiene capas de tiles', 'The map has no tile layers');

  const meta = readMeta(extra.meta, width * height, notes), events: GameEvent[] = [], seen = new Set<number>();
  for (const e of list(extra.events)) {
    const v = readEvent(e);
    if (!v || v.x >= width || v.y >= height) { notes.push(l('No se pudo leer un evento y no se importó', 'One event couldn’t be read and wasn’t imported')); continue; }
    if (!v.id || seen.has(v.id)) v.id = Math.max(0, ...seen) + 1;
    seen.add(v.id);
    events.push(v);
  }
  const id = meta.id ?? (num(/^map(\d+)$/.exec(name)?.[1]) || undefined);
  return { name: meta.name || name, id, sets, meta, events, notes, tiled: { type: 'map', version: '1.10', orientation: 'orthogonal', renderorder: 'right-down', infinite: false, width, height, tilewidth: tile, tileheight: tile, nextlayerid: out.length + 1, nextobjectid: 1, layers: out, tilesets: [] } };
}

/** De un `.meta.json` se toma lo que el motor conoce, con el tipo que corresponde. */
function readMeta(v: unknown, cells: number, notes: L[]): Partial<MetaDoc> {
  if (!isBag(v)) return {};
  const out: Bag = {}, take = (type: string, ...keys: (keyof MapMeta | 'battleback' | 'folder')[]) => { for (const k of keys) if (typeof v[k] === type) out[k] = v[k]; };
  take('string', 'name', 'bgm', 'bgs', 'battleback', 'folder'); take('number', 'id', 'encounterStep', 'level'); take('boolean', 'disableDash');
  if (Array.isArray(v.encounters)) out.encounters = v.encounters.filter(isBag).filter(e => typeof e.troop === 'string').map(e => ({ troop: e.troop, weight: num(e.weight, 1), regions: list(e.regions).map(Number) }));
  for (const k of ['collision', 'counter', 'regions', 'brush']) {
    if (v[k] === undefined) continue;
    if (list(v[k]).length === cells) out[k] = list(v[k]).map(Number); else notes.push(l(`«${k}» no coincide con el tamaño del mapa y no se importó`, `“${k}” doesn’t match the map’s size and wasn’t imported`));
  }
  if (isBag(v.ambient)) out.ambient = v.ambient;
  return out as Partial<MetaDoc>;
}

/** Suma al proyecto los mapas traídos. Un tileset con la misma imagen se reutiliza. Devuelve sus números. */
export function addImported(p: Project, maps: readonly ImportedMap[]): number[] {
  const renamed = new Map<number, number>(), added: number[] = [];
  for (const m of maps) {
    const ids = m.sets.map(({ entry }) => {
      const same = Object.keys(p.data.tilesets).find(k => { const t = p.data.tilesets[k]; return t.image === entry.image && t.tile === entry.tile && t.columns === entry.columns && t.count === entry.count; });
      if (same) return same;
      const base = slug(entry.name, 'tileset');
      let id = base;
      for (let n = 2; p.data.tilesets[id]; n++) id = `${base}-${n}`;
      p.data.tilesets[id] = structuredClone(entry);
      return id;
    });
    // El mismo tileset puede venir dos veces: queda una sola.
    let next = 1;
    const refs = [...new Set(ids)].map(id => { const r = tilesetRef(id, p.data.tilesets[id], next); next += r.tilecount; return r; });
    const swap = (raw: number) => { const gid = cleanGid(raw), i = m.sets.findLastIndex(s => s.firstgid <= gid), ref = i < 0 ? undefined : refs.find(r => r.name === ids[i]), n = i < 0 ? -1 : gid - m.sets[i].firstgid; return gid && ref && n < ref.tilecount ? (ref.firstgid + n | (raw & 0xe0000000)) >>> 0 : 0; };
    const tiled: TiledMap = { ...structuredClone(m.tiled), tilesets: refs }, cells = tiled.width * tiled.height, id = m.id && !p.maps[m.id] ? m.id : nextMapId(p), events = structuredClone(m.events);
    for (const y of tiled.layers) y.data = y.data.map(swap);
    for (const e of events) for (const q of e.pages) if (q.graphic.kind === 'tile') { const gid = swap(q.graphic.gid); q.graphic = gid ? { kind: 'tile', gid } : { kind: 'none' }; }
    const lays = Array.from({ length: cells }, (_, i) => inherited(p.data.tilesets, tiled, i));
    p.maps[id] = {
      tiled, events,
      meta: { bgm: '', bgs: '', disableDash: false, encounterStep: 30, encounters: [], collision: lays.map(x => x.solid), counter: lays.map(x => x.counter), regions: lays.map(x => x.region), ...m.meta, id, name: m.name, width: tiled.width, height: tiled.height },
    };
    if (m.id && m.id !== id) renamed.set(m.id, id);
    added.push(id);
  }
  // Las puertas entre los mapas que llegaron juntos siguen unidas.
  if (renamed.size) for (const id of added) retarget(p, id, renamed);
  return added;
}
