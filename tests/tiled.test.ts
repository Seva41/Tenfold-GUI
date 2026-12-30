// Mapas de Tiled: cada forma en que guarda las casillas tiene que dar lo mismo.
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { addImported, importTiled, isAbove, parseXml, readTiled, starterProject, TiledError, validate, type TiledSource } from '@tenfold-studio/core';
import { readFiles, TEMPLATE } from './util';

const FLIP = 0x80000001, CELLS = [1, 2, 3, FLIP, 0, 5];
const src = (files: Record<string, string> = {}): TiledSource => ({ tileset: s => readTiled(files[s]), image: s => `tiles/${s.split('/').pop()!}`, inflate: (b, how) => new Uint8Array(how === 'zlib' ? zlib.inflateSync(b) : zlib.gunzipSync(b)) });
const bytes = () => { const b = Buffer.alloc(24); CELLS.forEach((v, i) => b.writeUInt32LE(v >>> 0, i * 4)); return b; };
const SET = '<tileset name="Bosque" tilewidth="16" tileheight="16" tilecount="8" columns="4"><image source="../img/bosque.png" width="64" height="32"/><tile id="1"><properties><property name="solid" type="bool" value="true"/></properties></tile></tileset>';
const tmx = (data: string, set = SET.replace('<tileset', '<tileset firstgid="1"')) => `<?xml version="1.0"?>\n<!-- x --><map orientation="orthogonal" width="3" height="2" tilewidth="16" tileheight="16" infinite="0">${set}<layer id="1" name="Suelo &amp; m&#225;s" width="3" height="2">${data}</layer><group name="G"><layer name="Encima" width="3" height="2" opacity="0.5"><data encoding="csv">0,0,0,0,0,0</data></layer></group><objectgroup name="Cosas"/></map>`;
const cells = (text: string, files?: Record<string, string>) => importTiled(readTiled(text), 'x', src(files));

describe('leer', () => {
  it('todas las formas de guardar las casillas', () => {
    const b64 = (b: Buffer) => b.toString('base64');
    for (const d of [`<data encoding="csv">\n1,2,3,\n${FLIP},0,5</data>`, `<data encoding="base64">\n  ${b64(bytes())}\n</data>`, `<data encoding="base64" compression="zlib">${b64(zlib.deflateSync(bytes()))}</data>`, `<data encoding="base64" compression="gzip">${b64(zlib.gzipSync(bytes()))}</data>`, `<data>${CELLS.map(v => `<tile gid="${v}"/>`).join('')}</data>`])
      expect(cells(tmx(d)).tiled.layers[0].data, d).toEqual(CELLS);
    const json = JSON.stringify({ orientation: 'orthogonal', width: 3, height: 2, tilewidth: 16, tileheight: 16, layers: [{ type: 'tilelayer', name: 'a', data: b64(bytes()), encoding: 'base64' }], tilesets: [{ firstgid: 1, source: 'b.tsx' }] });
    const m = cells(json, { 'b.tsx': SET });
    expect([m.tiled.layers[0].data, m.sets[0].entry]).toEqual([CELLS, { name: 'Bosque', image: 'tiles/bosque.png', tile: 16, columns: 4, count: 8, props: { 1: { solid: 15 } } }]);
  });
  it('nombres, grupos, capas encima y lo que no se trae', () => {
    const m = cells(tmx('<data encoding="csv">1,2,3,0,0,0</data>'));
    expect(m.tiled.layers.map(y => [y.name, y.opacity, isAbove(y)])).toEqual([['Suelo & más', 1, false], ['G/Encima', 0.5, true]]);
    expect(m.notes).toHaveLength(1);
  });
  it('un mapa infinito se recorta a lo pintado', () => {
    const m = importTiled({ orientation: 'orthogonal', infinite: true, width: 0, height: 0, tilewidth: 16, tileheight: 16, tilesets: [], layers: [{ type: 'tilelayer', name: 'a', chunks: [{ x: -2, y: 0, width: 2, height: 2, data: [1, 2, 3, 4] }, { x: 0, y: 0, width: 2, height: 2, data: [5, 6, 7, 8] }] }] }, 'x', src());
    expect([m.tiled.width, m.tiled.height, m.tiled.layers[0].data]).toEqual([4, 2, [1, 2, 5, 6, 3, 4, 7, 8]]);
  });
  it('lo que no se puede traer se explica', () => {
    for (const t of ['hola', '{', '<map', '<a></b>', '<tileset/>', tmx('<data encoding="csv">1,2</data>'), tmx('<data encoding="base64" compression="zstd">AAAA</data>'), tmx('<data encoding="csv">1,2,3,4,5,6</data>').replace('orthogonal', 'isometric')]) expect(() => cells(t), t.slice(0, 60)).toThrow(TiledError);
    expect(parseXml('<a b="1 &lt; 2"><c/></a>')).toMatchObject({ tag: 'a', attrs: { b: '1 < 2' }, kids: [{ tag: 'c' }] });
  });
});

describe('sumar al proyecto', () => {
  it('un mapa del propio formato entra con sus datos, sus eventos y sus puertas', () => {
    const files = readFiles(TEMPLATE), p = starterProject('es', 'x');
    const maps = [1, 2].map(n => importTiled(readTiled(files[`maps/map${n}.json`]), `map${n}`, src(), { meta: JSON.parse(files[`maps/map${n}.meta.json`]), events: JSON.parse(files[`maps/map${n}.events.json`]) }));
    const sets = Object.keys(p.data.tilesets).length, ids = addImported(p, maps);
    // El 1 está ocupado; el 2 conserva su número aunque se agregue después.
    expect(new Set(ids).size).toBe(2);
    expect(Object.keys(p.data.tilesets).length).toBe(sets);
    const targets = (id: number) => JSON.stringify(p.maps[id].events).match(/"t":"transfer","map":(\d+)/g)?.map(s => Number(s.split(':').pop()));
    expect(targets(ids[1])).toEqual([ids[0]]);
    expect(targets(ids[0])).toContain(ids[1]);
    expect(p.maps[ids[0]].meta.collision).toEqual(JSON.parse(files['maps/map1.meta.json']).collision);
    expect(validate(p).filter(x => ['size', 'layers', 'event-id'].includes(x.code))).toEqual([]);
  });
  it('sin datos, la colisión sale de los tiles', () => {
    const p = starterProject('es', 'x'), [id] = addImported(p, [cells(tmx('<data encoding="csv">1,2,3,2,0,5</data>'))]);
    expect(p.maps[id].meta.collision).toEqual([0, 15, 0, 15, 0, 0]);
    expect(p.maps[id].tiled.tilesets[0].name).toBe('bosque');
  });
});
