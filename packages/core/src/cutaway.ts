// Dibuja una cinemática escrita como datos: cada dibujo del proyecto llama al de `render/pixels` con sus fórmulas ya
// calculadas para ese segundo. Sin Phaser: el mismo código sirve para el juego, la vista previa y las pruebas.
import { blob, glint, line, pool, puff, rect, rock, shockwave, stamp, wipe, type Pixels, type RGB, type Tones } from 'tenfold-engine/render/pixels';
import type { CutawayArt } from 'tenfold-engine/scenes/cutaway';
import { SHAPE_VARS, SHAPES } from './descriptors/system';
import { compileExpr, type Expr } from './formula';
import type { CutawayEntry, CutawayShape } from './project';

type Values = Record<string, number>;
/** Copias de un dibujo: las que deja poner el editor. Más, en un archivo hecho a mano, dejaría la pantalla pegada. */
const MAX_COUNT = 400;
const dark = (c: RGB): RGB => [c[0] * 0.45, c[1] * 0.45, c[2] * 0.5];
const WHITE: RGB = [255, 255, 255];
/** Tres tonos, aunque el dibujo tenga menos colores. */
function tones(c: readonly RGB[]): Tones { const a = c[0] ?? WHITE, b = c[1] ?? a; return [a, b, c[2] ?? b]; }

function draw(b: Pixels, s: CutawayShape, v: Values, k: number, t: number) {
  const c = s.colors as readonly RGB[], first = c[0] ?? WHITE;
  switch (s.kind) {
    case 'puff': puff(b, v.x, v.y, v.r, tones(c), v.alpha, t, k); break;
    case 'rock': rock(b, v.x, v.y, v.r, tones(c), c[3] ?? dark(c[2] ?? first), k, v.rot); break;
    case 'shockwave': shockwave(b, v.x, v.y, v.r, v.w, tones(c), v.alpha); break;
    case 'pool': pool(b, v.x, v.y, v.r, first, v.alpha); break;
    case 'glint': glint(b, v.x, v.y, v.r, first, c[1] ?? WHITE); break;
    case 'blob': blob(b, v.x, v.y, v.r, first, v.alpha); break;
    case 'rect': rect(b, Math.round(v.x), Math.round(v.y), v.w, v.h, first, v.alpha); break;
    case 'line': line(b, v.x, v.y, v.x2, v.y2, first, v.alpha); break;
    case 'stamp': if (s.stamp?.rows.length && s.stamp.rows[0]) stamp(b, s.stamp, v.x, v.y, v.rot, v.scale || 1); break;
  }
}

/** Los dibujos de una capa, listos para pintar el segundo `t`. */
function layer(e: CutawayEntry, which: CutawayShape['layer']) {
  const shapes = e.shapes.filter(s => s.layer === which && SHAPES[s.kind]).map(s => ({
    s, of: Object.entries(SHAPES[s.kind].fields).map(([k, field]) => [k, compileExpr(s.values[k] ?? (field.kind === 'formula' ? field.init as Expr : 0), SHAPE_VARS)] as const),
  }));
  return (b: Pixels, t: number) => {
    wipe(b);
    // Las posiciones van en píxeles del mapa; la imagen está centrada en `view`.
    const dx = b.w / 2 - e.view[0], dy = b.h / 2 - e.view[1];
    for (const { s, of } of shapes) {
      if (t < s.from || t >= s.to) continue;
      const u = t - s.from, p = u / Math.max(1e-6, s.to - s.from), n = Math.min(MAX_COUNT, s.count ?? 1);
      for (let k = 0; k < n; k++) {
        const v: Values = {};
        for (const [name, f] of of) v[name] = f({ t, u, p, k, n });
        v.x += dx; v.y += dy;
        if (v.x2 !== undefined) { v.x2 += dx; v.y2 += dy; }
        draw(b, s, v, k, t);
      }
    }
  };
}

export function cutawayArt(e: CutawayEntry): CutawayArt {
  const gloom = e.gloom === undefined ? undefined : compileExpr(e.gloom, ['t']);
  return { map: e.map, view: e.view, end: e.end, size: e.size, blocks: e.blocks, breakAt: e.breakAt, ...(gloom ? { gloom: (t: number) => Math.max(0, Math.min(1, gloom({ t }))) } : {}), floor: layer(e, 'floor'), air: layer(e, 'air') };
}
