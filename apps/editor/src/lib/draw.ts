// Dibuja mapas y personajes en un canvas a partir de los datos del proyecto, sin Phaser: para las miniaturas y las listas.
import type { ImageArt, Project, TiledLayer } from '@tenfold-gui/core';

export const assetUrl = (path: string, at: number) => `/assets-of-project/${path.split('/').map(encodeURIComponent).join('/')}?${at}`;

const images = new Map<string, Promise<HTMLImageElement | null>>();
/** Una imagen del proyecto (una vez por versión de `assets/`). `null` si falta o está rota. */
export function loadImage(path: string, at: number): Promise<HTMLImageElement | null> {
  const url = assetUrl(path, at);
  let p = images.get(url);
  if (!p) {
    if (images.size > 400) images.clear();
    p = new Promise(done => { const img = new Image(); img.onload = () => { done(img); }; img.onerror = () => { done(null); }; img.src = url; });
    images.set(url, p);
  }
  return p;
}

/** Los bits con que Tiled guarda una casilla volteada. */
const FLIP_H = 0x80000000, FLIP_V = 0x40000000, FLIP_D = 0x20000000;
const FRAMES = 3, DIRS = ['down', 'left', 'right', 'up'];

type Ctx = CanvasRenderingContext2D;
function drawLayer(ctx: Ctx, layer: TiledLayer, tile: number, sets: { first: number; cols: number; size: number; img: HTMLImageElement | null }[]) {
  ctx.globalAlpha = layer.opacity;
  layer.data.forEach((raw, i) => {
    const gid = (raw & 0x1fffffff) >>> 0;
    if (!gid) return;
    const set = sets.findLast(s => s.first <= gid);
    if (!set?.img) return;
    const n = gid - set.first, x = (i % layer.width) * tile, y = Math.floor(i / layer.width) * tile, h = (raw & FLIP_H) !== 0, v = (raw & FLIP_V) !== 0, d = (raw & FLIP_D) !== 0;
    ctx.save();
    ctx.translate(x + tile / 2, y + tile / 2);
    if (h || v) ctx.scale(h ? -1 : 1, v ? -1 : 1);
    if (d) ctx.transform(0, 1, 1, 0, 0, 0);
    ctx.drawImage(set.img, (n % set.cols) * set.size, Math.floor(n / set.cols) * set.size, set.size, set.size, -tile / 2, -tile / 2, tile, tile);
    ctx.restore();
  });
  ctx.globalAlpha = 1;
}
const above = (l: TiledLayer) => !!l.properties?.some(p => p.name === 'above' && p.value === true);

/** La parte de su hoja que ocupa un personaje quieto. */
export function characterArt(p: Project, key: string, dir = 'down'): ImageArt | null {
  const g = p.data.graphics, c = g.characters[key];
  if (!c) return null;
  const per = g.layout.framesPerDir ?? FRAMES, order = g.layout.dirOrder ?? DIRS, { w, h } = g.frame;
  return { image: c.image, x: ((c.block ?? 0) * per * order.length + Math.max(0, (order as readonly string[]).indexOf(dir)) * per) * w, y: c.row * h, w, h };
}

/** El mapa entero a tamaño real, con los personajes de sus eventos. */
export async function drawMap(p: Project, id: number, at: number): Promise<HTMLCanvasElement | null> {
  const m = p.maps[id];
  if (!m) return null;
  const tile = p.data.graphics.tile, { width, height } = m.tiled, canvas = document.createElement('canvas');
  canvas.width = width * tile; canvas.height = height * tile;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  const sets = await Promise.all(m.tiled.tilesets.map(async t => { const d = p.data.tilesets[t.name]; return { first: t.firstgid, cols: d?.columns ?? t.columns, size: d?.tile ?? t.tilewidth, img: d ? await loadImage(d.image, at) : null }; }));
  const layers = m.tiled.layers.filter(l => l.type === 'tilelayer' && l.visible);
  for (const l of layers) if (!above(l)) drawLayer(ctx, l, tile, sets);
  for (const e of [...m.events].sort((a, b) => a.y - b.y)) {
    const g = e.pages[0]?.graphic;
    if (g?.kind !== 'char') continue;
    const art = characterArt(p, g.key, g.dir), img = art && await loadImage(art.image, at);
    if (art && img) ctx.drawImage(img, art.x!, art.y!, art.w!, art.h!, e.x * tile + (tile - art.w!) / 2, (e.y + 1) * tile - art.h!, art.w!, art.h!);
  }
  for (const l of layers) if (above(l)) drawLayer(ctx, l, tile, sets);
  return canvas;
}
