import { createPixels } from 'tenfold-engine/render/pixels';
import { describe, expect, it } from 'vitest';
import { createEntry, CUES, cutawayArt, cutawaySpan, CUTAWAY_KITS, leadOf, moveExpr, newCue, newShape, SHAPES, starterProject, validate, type CutawayCue, type CutawayEntry, type ShapeKind } from '@tenfold-studio/core';

const scene = () => { const p = starterProject('es', 'Prueba'), id = createEntry(p, 'cutaways', 'Escena'); return { p, e: p.data.cutaways[id] }; };
/** Cuántos píxeles se ven en algún momento. */
function seen(e: CutawayEntry): number {
  const art = cutawayArt(e), b = createPixels(320, 200);
  let most = 0;
  for (let t = 0; t < cutawaySpan(e); t += 0.1) for (const draw of [art.floor, art.air]) { draw(b, t); let n = 0; for (let i = 3; i < b.data.length; i += 4) if (b.data[i]) n++; most = Math.max(most, n); }
  return most;
}

describe('cinemáticas', () => {
  it('una nueva mira donde empieza la partida', () => {
    const { p, e } = scene(), { map, x, y } = p.manifest.start;
    expect([e.map, e.view]).toEqual([map, [(x + 0.5) * 16, (y + 0.5) * 16]]);
    expect(validate(p)).toEqual([]);
  });
  it('cada dibujo recién puesto se ve en la escena', () => {
    for (const k of Object.keys(SHAPES) as ShapeKind[]) { const { p, e } = scene(); e.shapes.push(newShape(k, 0, e.view, e.end)); expect([k, validate(p)]).toEqual([k, []]); expect(seen(e), k).toBeGreaterThan(3); }
  });
  it('cada efecto armado y cada suceso son válidos', () => {
    for (const [id, kit] of Object.entries(CUTAWAY_KITS)) { const { p, e } = scene(), made = kit.make(0.5, e.view[0], e.view[1]); e.shapes.push(...made.shapes); e.cues.push(...made.cues as CutawayCue[]); expect([id, validate(p)]).toEqual([id, []]); expect(seen(e), id).toBeGreaterThan(20); }
    for (const k of Object.keys(CUES) as CutawayCue['do'][]) { const c = newCue(k, 1.234, [3, 4]); expect([c.do, c.at]).toEqual([k, 1.23]); if ('who' in CUES[k].fields) expect((c as { who: number[] }).who).toEqual([3, 4]); }
  });
  it('mover un dibujo cambia el número con que empieza su fórmula', () => {
    expect([moveExpr(10, 5), moveExpr('10', 5), moveExpr('328 + cos(k) * 4', 100), moveExpr('-3 - u', 7), moveExpr('cos(k)', 7), moveExpr('3 * u', 7)]).toEqual([5, 5, '100 + cos(k) * 4', '7 - u', null, null]);
    expect([leadOf(4), leadOf('328 + u'), leadOf('12'), leadOf('u')]).toEqual([4, 328, 12, null]);
  });
});
