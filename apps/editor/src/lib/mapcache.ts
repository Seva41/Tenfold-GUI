// Los tiles de un mapa ya dibujados, para no repetirlos en cada cuadro: el suelo en un lienzo y lo que va encima de los
// personajes en otro. Al pintar solo se rehacen las casillas que cambiaron; al mover la vista o cambiar una capa, todo.
import { isAbove, type TiledLayer, type TiledMap } from '@tenfold-studio/core';
import { drawLayer, type Sheet } from './draw';

export interface CacheView { width: number; height: number; /** Píxeles de pantalla por píxel del mapa, y dónde cae su esquina. */ scale: number; x: number; y: number; tile: number; /** Columnas y filas que se ven. */ box: readonly [number, number, number, number] }
type Layer = { y: TiledLayer; alpha: number };
/** Más casillas cambiadas que estas y sale mejor dibujar todo. */
const MANY = 4000;

export class MapCache {
  readonly under = document.createElement('canvas');
  readonly over = document.createElement('canvas');
  private key = '';
  private sheets: readonly Sheet[] = [];
  private last: Layer[] = [];

  /** Deja los dos lienzos al día. `faded`: cuánto se ve cada capa. */
  draw(tiled: TiledMap, sheets: readonly Sheet[], view: CacheView, faded: (layer: number) => number) {
    const layers = tiled.layers.map((y, i) => ({ y, alpha: faded(i) })).filter(q => q.y.type === 'tilelayer' && q.y.visible), old = this.last, key = JSON.stringify([view, layers.map(q => [q.y.id, q.y.name, q.y.width, q.y.opacity, isAbove(q.y), q.alpha])]);
    const same = key === this.key && sheets.length === this.sheets.length && sheets.every((s, i) => { const o = this.sheets[i]; return s.img === o.img && s.cut === o.cut && s.first === o.first && s.count === o.count; });
    if (same && layers.every((q, i) => q.y.data === old[i].y.data)) return;
    this.key = key; this.sheets = sheets; this.last = layers;
    const changed = same ? this.changed(layers, old, view) : null;
    for (const [canvas, above] of [[this.under, false], [this.over, true]] as const) {
      const ctx = canvas.getContext('2d')!, mine = layers.filter(q => isAbove(q.y) === above), paint = (box: CacheView['box']) => { for (const q of mine) { ctx.globalAlpha = q.alpha; drawLayer(ctx, q.y, view.tile, sheets, box); } ctx.globalAlpha = 1; };
      if (!changed) {
        // Cambiar la medida ya lo borra.
        canvas.width = view.width; canvas.height = view.height;
        ctx.imageSmoothingEnabled = false;
        ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
        paint(view.box);
      } else for (const [x, y] of changed) { ctx.clearRect(x * view.tile, y * view.tile, view.tile, view.tile); paint([x, y, x + 1, y + 1]); }
    }
  }

  /** Las casillas a la vista que cambiaron. `null`: hay que dibujar todo. */
  private changed(now: readonly Layer[], old: readonly Layer[], { scale, tile, box: [x0, y0, x1, y1] }: CacheView): [number, number][] | null {
    // Una casilla que no ocupa píxeles enteros comparte su borde con la de al lado: borrarla sola dejaría una línea.
    if (!Number.isInteger(scale * tile)) return null;
    const out: [number, number][] = [], pairs = now.map((q, i) => [q.y.data, old[i].y.data, q.y.width] as const).filter(([a, b]) => a !== b);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (pairs.some(([a, b, w]) => a[y * w + x] !== b[y * w + x])) { if (out.length === MANY) return null; out.push([x, y]); }
    return out;
  }
}
