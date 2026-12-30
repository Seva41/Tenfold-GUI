// Dibuja mapas y personajes en un canvas a partir de los datos del proyecto, sin Phaser: para el editor de mapas, las
// miniaturas y las listas.
import { BLOB_COLS, BLOB_ROWS, cleanGid, isAbove, tileXY, type Blob as Autotile, type GameEvent, type ImageArt, type Project, type TiledLayer, type TiledMap, type TilesetEntry } from '@tenfold-studio/core';
import { readTemplate } from 'tenfold-engine/dev/autotile';
import type { Graphic } from 'tenfold-engine/events/dsl';
import { Shelf } from './shelf';

export const assetUrl = (path: string, at: number) => `/assets-of-project/${path.split('/').map(encodeURIComponent).join('/')}?${at}`;

const images = new Shelf<HTMLImageElement>({
  load: url => new Promise(done => { const img = new Image(); img.onload = () => { done(img); }; img.onerror = () => { done(null); }; img.src = url; }),
  weigh: img => img.width * img.height * 4, max: 256e6, idle: 30_000,
});
/** Una imagen del proyecto (una vez por versión de `assets/`). `null` si falta o está rota. */
export const loadImage = (path: string, at: number): Promise<HTMLImageElement | null> => images.get(assetUrl(path, at), at);
/** La imagen si ya está; si no, la pide y avisa cuando llega. */
export function imageNow(path: string, at: number, ready: () => void): HTMLImageElement | null {
  const got = images.peek(assetUrl(path, at));
  if (got === undefined) void loadImage(path, at).then(ready);
  return got ?? null;
}

/** Los bits con que Tiled guarda una casilla volteada. */
const FLIP_H = 0x80000000, FLIP_V = 0x40000000, FLIP_D = 0x20000000;
const FRAMES = 3, DIRS = ['down', 'left', 'right', 'up'];

type Ctx = CanvasRenderingContext2D;
/** Un tileset de un mapa con su imagen a mano. */
export interface Sheet { first: number; count: number; cut: Pick<TilesetEntry, 'tile' | 'columns' | 'margin' | 'spacing'>; img: HTMLImageElement | null }
export const sheetsOf = (p: Project, tiled: Pick<TiledMap, 'tilesets'>, image: (path: string) => HTMLImageElement | null): Sheet[] => tiled.tilesets.map(t => {
  const d = p.data.tilesets[t.name];
  return { first: t.firstgid, count: t.tilecount, cut: d ?? { tile: t.tilewidth, columns: t.columns, margin: t.margin, spacing: t.spacing }, img: d ? image(d.image) : null };
});
/** Dibuja un tile (con su número en el mapa) en (x, y), de `size` de lado. */
export function drawTile(ctx: Ctx, sheets: readonly Sheet[], raw: number, x: number, y: number, size: number) {
  const gid = cleanGid(raw), s = gid ? sheets.findLast(q => q.first <= gid) : undefined;
  if (!s?.img || gid >= s.first + s.count) return;
  const [sx, sy] = tileXY(s.cut, gid - s.first), n = s.cut.tile, h = (raw & FLIP_H) !== 0, v = (raw & FLIP_V) !== 0, d = (raw & FLIP_D) !== 0;
  if (!h && !v && !d) { ctx.drawImage(s.img, sx, sy, n, n, x, y, size, size); return; }
  ctx.save();
  ctx.translate(x + size / 2, y + size / 2);
  if (h || v) ctx.scale(h ? -1 : 1, v ? -1 : 1);
  if (d) ctx.transform(0, 1, 1, 0, 0, 0);
  ctx.drawImage(s.img, sx, sy, n, n, -size / 2, -size / 2, size, size);
  ctx.restore();
}
/** Las casillas de una capa que caen en `box` (columna y fila, sin incluir las últimas). */
export function drawLayer(ctx: Ctx, layer: TiledLayer, tile: number, sheets: readonly Sheet[], box: readonly [number, number, number, number] = [0, 0, layer.width, layer.height]) {
  const alpha = ctx.globalAlpha;
  ctx.globalAlpha = alpha * layer.opacity;
  for (let y = box[1]; y < box[3]; y++) for (let x = box[0]; x < box[2]; x++) { const raw = layer.data[y * layer.width + x]; if (raw) drawTile(ctx, sheets, raw, x * tile, y * tile, tile); }
  ctx.globalAlpha = alpha;
}

/** La parte de su hoja que ocupa un personaje quieto. */
export function characterArt(p: Project, key: string, dir = 'down'): ImageArt | null {
  const g = p.data.graphics, c = g.characters[key];
  if (!c) return null;
  const per = g.layout.framesPerDir ?? FRAMES, order = g.layout.dirOrder ?? DIRS, { w, h } = g.frame;
  return { image: c.image, x: ((c.block ?? 0) * per * order.length + Math.max(0, (order as readonly string[]).indexOf(dir)) * per) * w, y: c.row * h, w, h };
}
/** El dibujo de un evento, con los pies en su casilla. Devuelve si tiene alguno. */
export function drawGraphic(ctx: Ctx, p: Project, g: Graphic | undefined, x: number, y: number, tile: number, sheets: readonly Sheet[], image: (path: string) => HTMLImageElement | null): boolean {
  if (g?.kind === 'tile') { drawTile(ctx, sheets, g.gid, x * tile, y * tile, tile); return true; }
  const art = g?.kind === 'char' ? characterArt(p, g.key, g.dir) : null, img = art && image(art.image);
  if (!art) return false;
  if (img) ctx.drawImage(img, art.x!, art.y!, art.w!, art.h!, x * tile + (tile - art.w!) / 2, (y + 1) * tile - art.h!, art.w!, art.h!);
  return true;
}
export const byRow = (events: readonly GameEvent[]) => [...events].sort((a, b) => a.y - b.y);

/** Columnas y filas, sin incluir las últimas. */
export type Box = readonly [x0: number, y0: number, x1: number, y1: number];
/** Lo que se dibuja de un mapa: el suelo, los eventos o lo que va encima. `hide`: eventos que no se dibujan. `box`: solo esas casillas. `side`: cuántos píxeles basta que tenga su lado más largo. */
export interface DrawPart { only?: 'ground' | 'events' | 'above'; hide?: ReadonlySet<number>; box?: Box; side?: number }
/** Un lienzo más grande que esto gasta demasiada memoria (64 MB), y con un lado más largo el navegador lo deja en blanco. */
const MAX_AREA = 4096 * 4096, MAX_SIDE = 16_384;
/** Cuántos píxeles ocupa cada casilla para que el dibujo quepa. Enteros mientras se pueda: con fracciones se ven las uniones. */
export function cellSize(cols: number, rows: number, tile: number, side = Infinity): number {
  const long = Math.max(cols, rows, 1), fit = Math.min(tile, Math.sqrt(MAX_AREA / Math.max(1, cols * rows)), MAX_SIDE / long), n = Math.min(fit, Math.ceil(side / long));
  return n >= 1 ? Math.floor(n) : n;
}
/** El mapa, o una parte, con los personajes de sus eventos. A tamaño real si cabe; si no, más chico: `cellSize` dice cuánto. */
export async function drawMap(p: Project, id: number, at: number, { only, hide, box, side }: DrawPart = {}): Promise<HTMLCanvasElement | null> {
  const m = p.maps[id];
  if (!m) return null;
  const tile = p.data.graphics.tile, { width, height } = m.tiled, area = box ?? [0, 0, width, height] as const, cols = area[2] - area[0], rows = area[3] - area[1], size = cellSize(cols, rows, tile, side), scale = size / tile, canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(cols * size)); canvas.height = Math.max(1, Math.ceil(rows * size));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  // A tamaño real los píxeles van tal cual; achicado, saltarse píxeles deja manchas.
  ctx.imageSmoothingEnabled = scale < 1; ctx.imageSmoothingQuality = 'high';
  ctx.setTransform(scale, 0, 0, scale, -area[0] * size, -area[1] * size);
  const g = p.data.graphics.characters, wanted = [...m.tiled.tilesets.map(t => p.data.tilesets[t.name]?.image), ...m.events.map(e => { const q = e.pages[0]?.graphic; return q?.kind === 'char' ? g[q.key]?.image : undefined; })];
  const got = new Map(await Promise.all([...new Set(wanted.filter(w => !!w) as string[])].map(async w => [w, await loadImage(w, at)] as const))), image = (path: string) => got.get(path) ?? null;
  const sheets = sheetsOf(p, m.tiled, image), layers = m.tiled.layers.filter(l => l.type === 'tilelayer' && l.visible);
  if (!only || only === 'ground') for (const l of layers) if (!isAbove(l)) drawLayer(ctx, l, tile, sheets, area);
  if (!only || only === 'events') for (const e of byRow(m.events)) if (!hide?.has(e.id)) drawGraphic(ctx, p, e.pages[0]?.graphic, e.x, e.y, tile, sheets, image);
  if (!only || only === 'above') for (const l of layers) if (isAbove(l)) drawLayer(ctx, l, tile, sheets, area);
  return canvas;
}

// ---------- Autotiles ----------

const blobs = new Map<string, Autotile>();
/** Suelta las imágenes de un proyecto que se cerró. */
export function forgetImages() { images.clear(); blobs.clear(); }
/** Lee de la imagen las piezas de un autotile. El motor las mide en casillas de 16: otros tamaños se llevan a esa medida. */
export function readBlob(id: string, t: TilesetEntry, index: number, img: HTMLImageElement, url: string): Autotile {
  const a = t.autotiles![index], key = [id, index, url, t.tile, t.columns, t.margin, t.spacing, a.col, a.row, a.background].join('|');
  let b = blobs.get(key);
  if (!b) {
    const c = document.createElement('canvas'), rows = Math.ceil(t.count / t.columns);
    c.width = BLOB_COLS * 16; c.height = BLOB_ROWS * 16;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.imageSmoothingEnabled = false;
    for (let r = 0; r < BLOB_ROWS; r++) for (let q = 0; q < BLOB_COLS; q++) if (a.col + q < t.columns && a.row + r < rows) ctx.drawImage(img, ...tileXY(t, (a.row + r) * t.columns + a.col + q), t.tile, t.tile, q * 16, r * 16, 16, 16);
    b = { set: id, index, col: a.col, row: a.row, columns: t.columns, template: readTemplate(ctx.getImageData(0, 0, c.width, c.height), 0, 0, a.background ?? null) };
    // Cada imagen o margen que cambia deja una medida que no se vuelve a usar: salen las más viejas.
    if (blobs.size >= 128) blobs.delete(blobs.keys().next().value!);
    blobs.set(key, b);
  }
  return b;
}
/** Los autotiles de estos tilesets que ya se pueden usar. */
export const blobsOf = (p: Project, sets: readonly string[], at: number, image: (path: string) => HTMLImageElement | null): Autotile[] => sets.flatMap(id => {
  const t = p.data.tilesets[id], img = t?.autotiles?.length ? image(t.image) : null;
  return img ? t.autotiles!.map((_, i) => readBlob(id, t, i, img, assetUrl(t.image, at))).filter(b => b.template.length > 0) : [];
});
