// Pintar y cambiar mapas: qué hereda cada casilla, autotiles, medidas y tilesets.
import { enablePatches, produce, setAutoFreeze } from 'immer';
import { signature, reduce, readTemplate, type Pixels } from 'tenfold-engine/dev/autotile';
import { describe, expect, it } from 'vitest';
import {
  addLayer, copyMap, createMap, dropTileset, fitBlobs, floodOf, gidOf, inherited, isAbove, layerName, lineOf, lostEvents, mapIds, moveLayer, paint, recutTileset, rectOf, resizeMap, setTileProps, shiftMap,
  sliceSheet, stampCells, starterProject, START_TILES as T, terrainAt, tileOf, tileXY, useTileset, validate, type Blob, type Project,
} from '@tenfold-studio/core';

enablePatches(); setAutoFreeze(true);
const fresh = () => starterProject('es', 'Prueba');
const g = (n: number) => 1 + n;

describe('pintar', () => {
  it('la casilla hereda de sus tiles y respeta lo marcado a mano', () => {
    const p = fresh(), m = p.maps[1], sets = p.data.tilesets, at = (x: number, y: number) => y * m.meta.width + x;
    paint(m, sets, 1, [{ x: 5, y: 5, gid: g(T.table) }]);
    expect([m.meta.collision[at(5, 5)], m.meta.counter[at(5, 5)]]).toEqual([15, 1]);
    paint(m, sets, 1, [{ x: 5, y: 5, gid: 0 }]);
    expect([m.meta.collision[at(5, 5)], m.meta.counter[at(5, 5)]]).toEqual([0, 0]);
    m.meta.collision[at(6, 5)] = 4;
    paint(m, sets, 0, [{ x: 6, y: 5, gid: g(T.water) }]);
    expect(m.meta.collision[at(6, 5)]).toBe(4);
    paint(m, sets, 0, [{ x: 7, y: 5, gid: g(T.grass2) }]);
    expect(m.meta.regions[at(7, 5)]).toBe(1);
    paint(m, sets, 0, [{ x: -1, y: 5, gid: 3 }, { x: 99, y: 5, gid: 3 }]);
    expect(m.tiled.layers[0].data).toHaveLength(24 * 16);
  });
  it('un puente deja pasar sobre el agua y lo marcado «encima» va a su capa', () => {
    const p = fresh(), m = p.maps[1], sets = p.data.tilesets;
    sets.starter.props[T.path] = { solid: 0 }; sets.starter.props[T.flowers] = { above: true };
    paint(m, sets, 0, [{ x: 5, y: 5, gid: g(T.water) }]); paint(m, sets, 1, [{ x: 5, y: 5, gid: g(T.path) }]);
    expect(m.meta.collision[5 * 24 + 5]).toBe(0);
    paint(m, sets, 0, [{ x: 7, y: 4, gid: g(T.flowers) }]);
    expect(m.tiled.layers.map(l => l.data[4 * 24 + 7])).toEqual([g(T.grass), 0, g(T.flowers)]);
  });
  it('rectángulos, líneas, relleno y pinceles de varios tiles', () => {
    expect(rectOf(2, 2, 1, 1)).toEqual([[1, 1], [2, 1], [1, 2], [2, 2]]);
    expect(lineOf(0, 0, 3, 1)).toHaveLength(4);
    const data = [1, 1, 2, 1, 2, 2, 1, 1, 2];
    expect(floodOf(3, 3, 0, 0, i => data[i])).toHaveLength(5);
    expect(floodOf(3, 3, 5, 5, i => data[i])).toEqual([]);
    expect(stampCells({ w: 2, h: 1, gids: [7, 8] }, [[3, 0], [2, 0], [4, 5]], 3, 0).map(c => c.gid)).toEqual([7, 8, 8]);
  });
  it('sirve sobre un borrador de immer', () => {
    const p = fresh(), q = produce(p, d => { paint(d.maps[1], d.data.tilesets, 0, [{ x: 5, y: 5, gid: g(T.water) }]); });
    expect(q.maps[1].meta.collision[5 * 24 + 5]).toBe(15);
    expect(p.maps[1].meta.collision[5 * 24 + 5]).toBe(0);
  });
});

/** Una hoja con las 47 piezas (y repetidas hasta 50): blanco es terreno, transparente es fondo. */
function sheet(): { png: Pixels; sigs: number[] } {
  const sigs = [...new Set(Array.from({ length: 256 }, (_, i) => reduce(i)))], width = 160, height = 80, data = new Uint8ClampedArray(width * height * 4);
  for (let k = 0; k < 50; k++) {
    const sig = sigs[k] ?? 255, ox = k % 10 * 16, oy = Math.floor(k / 10) * 16;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const l = x < 2, r = x > 13, t = y < 2, b = y > 13;
      const inside = l && t ? sig & 128 : r && t ? sig & 16 : r && b ? sig & 32 : l && b ? sig & 64 : t ? sig & 1 : b ? sig & 4 : l ? sig & 8 : r ? sig & 2 : 1;
      data.set(inside ? [255, 255, 255, 255] : [0, 0, 0, 255], ((oy + y) * width + ox + x) * 4);
    }
  }
  return { png: { width, height, data }, sigs };
}
describe('autotiles', () => {
  const p = fresh(), { png } = sheet(), background: [number, number, number] = [0, 0, 0];
  p.data.tilesets.blob = { name: 'Tierra', image: 'x.png', tile: 16, columns: 10, count: 50, props: {}, autotiles: [{ name: 'Tierra', col: 0, row: 0, background }] };
  const map = p.maps[1], first = useTileset(map, 'blob', p.data.tilesets.blob), blob: Blob = { set: 'blob', index: 0, col: 0, row: 0, columns: 10, template: readTemplate(png, 0, 0, background) };
  const sigAt = (x: number, y: number) => { const n = map.tiled.layers[1].data[y * 24 + x] - first; return n < 0 ? -1 : reduce(signature(png, n % 10, Math.floor(n / 10), background)); };
  it('la plantilla tiene las 47 piezas', () => { expect(new Set(blob.template.map(t => t.sig)).size).toBe(47); });
  it('cada pieza calza con sus vecinas al pintar y al borrar', () => {
    const cells = rectOf(5, 5, 7, 7);
    paint(map, p.data.tilesets, 1, fitBlobs(map.tiled, [blob], 1, cells, blob));
    expect([sigAt(6, 6), sigAt(5, 5), sigAt(6, 5)]).toEqual([255, 2 | 4 | 32, 2 | 4 | 8 | 32 | 64]);
    paint(map, p.data.tilesets, 1, fitBlobs(map.tiled, [blob], 1, [[8, 6]], blob));
    expect([sigAt(8, 6), sigAt(7, 6)]).toEqual([8, reduce(255 & ~16 & ~32)]);
    const erase = [{ x: 6, y: 6, gid: 0 }];
    paint(map, p.data.tilesets, 1, fitBlobs(map.tiled, [blob], 1, [], erase));
    expect([sigAt(6, 6), sigAt(5, 6)]).toEqual([-1, 1 | 4]);
    expect(terrainAt(map.tiled, [blob], map.tiled.layers[1].data[5 * 24 + 5])).toBe(terrainAt(map.tiled, [blob], map.tiled.layers[1].data[5 * 24 + 6]));
  });
  it('el borde del mapa cuenta como más de lo mismo', () => {
    paint(map, p.data.tilesets, 1, fitBlobs(map.tiled, [blob], 1, [[0, 0]], blob));
    expect(sigAt(0, 0)).toBe(1 | 8 | 128);
  });
});

describe('mapas', () => {
  it('crear, copiar y ordenar', () => {
    const p = fresh(), id = createMap(p, { name: 'Cueva', width: 10, height: 8, tileset: 'starter', layers: ['A', 'B', 'C'], fill: T.rock });
    expect([id, p.maps[id].meta.collision.every(v => v === 15), isAbove(p.maps[id].tiled.layers[2])]).toEqual([2, true, true]);
    p.maps[2].events.push({ id: 1, name: 'x', x: 1, y: 1, pages: [{ conds: [], graphic: { kind: 'none' }, trigger: 'touch', priority: 'below', through: false, move: 'fixed', cmds: [{ t: 'if', cond: { k: 'gold', op: '>', v: 1 }, then: [{ t: 'transfer', map: 2, x: 1, y: 1 }] }, { t: 'transfer', map: 1, x: 1, y: 1 }] }] });
    const twin = copyMap(p, p.maps[2], 'Copia');
    const cmds = p.maps[twin].events[0].pages[0].cmds as any[];
    expect([twin, cmds[0].then[0].map, cmds[1].map, (p.maps[2].events[0].pages[0].cmds as any[])[0].then[0].map]).toEqual([3, 3, 1, 2]);
    shiftMap(p, 3, -1);
    expect(mapIds(p)).toEqual([1, 3, 2]);
    shiftMap(p, 1, -1);
    expect(mapIds(p)).toEqual([1, 3, 2]);
  });
  it('cambiar las medidas corre lo pintado, los eventos y las llegadas', () => {
    const p = fresh(), m = p.maps[1];
    m.events.push({ id: 1, name: 'a', x: 1, y: 1, pages: [] }, { id: 2, name: 'b', x: 23, y: 15, pages: [] });
    p.data.common.c = { name: 'c', cmds: [{ t: 'transfer', map: 1, x: 3, y: 4 }] };
    expect(lostEvents(m, 20, 18, 2, 1).map(e => e.name)).toEqual(['b']);
    const tile = m.tiled.layers[0].data[0];
    resizeMap(p, 1, 20, 18, 2, 1);
    expect([m.tiled.layers[0].data[1 * 20 + 2], m.tiled.layers[0].data.length, m.meta.collision[1 * 20 + 2]]).toEqual([tile, 360, 15]);
    expect(m.events.map(e => [e.x, e.y])).toEqual([[3, 2]]);
    expect([p.manifest.start.x, p.manifest.start.y, (p.data.common.c.cmds[0] as any).x]).toEqual([14, 9, 5]);
    expect(validate(p).filter(x => x.code === 'size')).toEqual([]);
  });
  it('las capas no repiten nombre y al cambiar de orden cambia lo heredado', () => {
    const p = fresh(), m = p.maps[1], sets = p.data.tilesets;
    expect(layerName(m.tiled, 'Suelo')).toBe('Suelo 2');
    sets.starter.props[T.path] = { solid: 0 };
    paint(m, sets, 0, [{ x: 5, y: 5, gid: g(T.path) }]);
    const top = addLayer(m, 'Suelo', 0);
    expect([top, m.tiled.layers[1].name, m.tiled.layers.length]).toEqual([1, 'Suelo 2', 4]);
    paint(m, sets, 1, [{ x: 5, y: 5, gid: g(T.water) }]);
    expect(m.meta.collision[5 * 24 + 5]).toBe(15);
    moveLayer(m, sets, 1, 0);
    expect(m.meta.collision[5 * 24 + 5]).toBe(0);
  });
});

describe('tilesets', () => {
  it('cortar una hoja con margen y espacio', () => {
    expect(sliceSheet(224, 16, 16)).toEqual({ columns: 14, count: 14 });
    expect(sliceSheet(1 + 17 * 10, 1 + 17 * 3, 16, 1, 1)).toEqual({ columns: 10, count: 30 });
    expect(tileXY({ tile: 16, columns: 10, margin: 1, spacing: 1 }, 12)).toEqual([35, 18]);
  });
  it('cambiar un tile cambia las casillas que lo usan, menos las marcadas a mano', () => {
    const p = fresh(), q = produce(p, d => { d.maps[1].meta.collision[3 * 24 + 3] = 2; });
    const n = q.maps[1].tiled.layers[0].data[3 * 24 + 3] - 1, same = q.maps[1].tiled.layers[0].data.findIndex((v, i) => v === n + 1 && i !== 3 * 24 + 3);
    const r = produce(q, d => { setTileProps(d, q, 'starter', [n], { solid: 15, region: undefined }); });
    expect([r.maps[1].meta.collision[same], r.maps[1].meta.collision[3 * 24 + 3]]).toEqual([15, 2]);
    const s = produce(r, d => { setTileProps(d, r, 'starter', [n], { solid: undefined }); });
    expect([s.maps[1].meta.collision[same], s.data.tilesets.starter.props[n]]).toEqual([0, undefined]);
  });
  it('otra cantidad de columnas deja cada dibujo en su lugar', () => {
    const p = fresh(), m = p.maps[1];
    p.data.tilesets.two = { name: 'Dos', image: 'b.png', tile: 16, columns: 4, count: 8, props: { 5: { solid: 15 } } };
    useTileset(m, 'two', p.data.tilesets.two);
    paint(m, p.data.tilesets, 1, [{ x: 4, y: 4, gid: gidOf(m.tiled, 'two', 5) }, { x: 5, y: 4, gid: gidOf(m.tiled, 'two', 3) }]);
    const cell = (x: number) => tileOf(m.tiled, m.tiled.layers[1].data[4 * 24 + x]);
    recutTileset(p, 'two', { image: 'b.png', tile: 16, columns: 6, count: 12 });
    expect([cell(4), cell(5), p.data.tilesets.two.props]).toEqual([{ set: 'two', tile: 7 }, { set: 'two', tile: 3 }, { 7: { solid: 15 } }]);
    recutTileset(p, 'starter', { image: 'tiles/starter.png', tile: 16, columns: 28, count: 28 });
    expect(cell(4)).toEqual({ set: 'two', tile: 7 });
    dropTileset(p, m, 'starter');
    expect([cell(4), m.tiled.layers[0].data.every(v => v === 0), m.tiled.tilesets.length]).toEqual([{ set: 'two', tile: 7 }, true, 1]);
  });
  it('un tile volteado sigue volteado', () => {
    const p: Project = fresh(), m = p.maps[1], flip = (g(T.tree) | 0x80000000) >>> 0;
    paint(m, p.data.tilesets, 1, [{ x: 4, y: 4, gid: flip }]);
    expect(inherited(p.data.tilesets, m.tiled, 4 * 24 + 4).solid).toBe(15);
    recutTileset(p, 'starter', { image: 'tiles/starter.png', tile: 16, columns: 15, count: 15 });
    expect(m.tiled.layers[1].data[4 * 24 + 4]).toBe(flip);
  });
});
