// Que nada se pierda ni se cuele: canciones que comparten nombre, copias de recuperación, archivos dañados y mapas de otros.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { freeze, produce } from 'immer';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { aliasPattern, changes, foeLabel, gamePage, laterVersion, ownFile, parse, renameId, resizeMap, serialize, shiftExpr, songHash, SONG_TEMPLATES, stringify, usedAssets, validate, type CutawayEntry, type Files, type Project } from '@tenfold-studio/core';
import { importTiledFiles } from '../apps/editor/electron/imports';
import { importPlugin, pluginFiles } from '../apps/editor/electron/plugins';
import { ProjectFolder, writeAtomic } from '../apps/editor/electron/project-fs';
import { Recovery } from '../apps/editor/electron/recovery';
import { skipped } from '../apps/editor/electron/walk-files';
import { cellSize } from '../apps/editor/src/lib/draw';
import { Shelf } from '../apps/editor/src/lib/shelf';
import { readFiles, TEMPLATE, village } from './util';

const files = readFiles(TEMPLATE);
let tmp = '';
beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tenfold-')); });
afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }); });
/** Los archivos de la aldea con uno cambiado. */
const edited = (file: string, edit: (doc: any) => unknown): Files => { const doc = JSON.parse(files[file]) as unknown; const next = edit(doc); return { ...files, [file]: JSON.stringify(next === undefined ? doc : next) }; };

describe('canciones', () => {
  const song = () => structuredClone(SONG_TEMPLATES[0].song), read = (f: ProjectFolder, rel: string) => fs.readFileSync(path.join(f.root, 'assets', rel), 'utf8'), bytes = (s: string) => new TextEncoder().encode(s);
  /** Lo que hace el editor al guardar. */
  const render = (f: ProjectFolder, p: Project, id: string, text: string) => { p.data.audio.music[id].url = f.writeSong(id, bytes(text), ownFile(p.data.audio, id)); p.data.audio.songs[id].made = songHash(p.data.audio.songs[id]); };
  const add = (p: Project, id: string) => { p.data.audio.songs[id] = song(); p.data.audio.music[id] = { url: `music/${id}.ogg`, gain: 1 }; };

  it('una canción nueva no pisa un audio importado con su nombre', () => {
    const f = new ProjectFolder(tmp), p = village();
    expect(f.addAsset('music', 'tema.ogg', bytes('importado'))).toBe('music/tema.ogg');
    add(p, 'tema'); render(f, p, 'tema', 'canción');
    expect(read(f, 'music/tema.ogg')).toBe('importado');
    expect(p.data.audio.music.tema.url).toBe('music/tema-2.ogg');
  });
  it('ni la de otra a la que le cambiaron el nombre, y al cambiar se reemplaza a sí misma', () => {
    const f = new ProjectFolder(tmp), p = village();
    add(p, 'tema'); render(f, p, 'tema', 'uno');
    renameId(p, 'music', 'tema', 'vieja');
    add(p, 'tema');
    expect(ownFile(p.data.audio, 'vieja')).toBeNull();
    render(f, p, 'tema', 'dos');
    expect([read(f, p.data.audio.music.vieja.url), read(f, p.data.audio.music.tema.url)]).toEqual(['uno', 'dos']);
    render(f, p, 'vieja', 'tres');
    expect([p.data.audio.music.vieja.url, read(f, 'music/tema.ogg'), read(f, 'music/tema-2.ogg')]).toEqual(['music/tema.ogg', 'tres', 'dos']);
  });
  it('el archivo propio no puede quedar fuera de la carpeta de música', () => {
    const f = new ProjectFolder(tmp);
    expect(f.writeSong('a', bytes('x'), '../fuera.ogg')).toBe('music/a.ogg');
    expect(f.writeSong('a', bytes('y'), 'tiles/hoja.png')).toBe('music/a-2.ogg');
    expect(() => f.writeSong('../a', bytes('x'))).toThrow();
    expect(f.addAsset('music', 'con.ogg', bytes('x'))).toBe('music/con_.ogg');
  });
});

describe('recuperación', () => {
  it('abrir, trabajar, guardar o volver a leer no toca la copia que falta decidir', () => {
    new Recovery(tmp, '/juego').write({ a: 'sin guardar' });
    const now = new Recovery(tmp, '/juego'), old = now.pending()!;
    expect(old.files).toEqual({ a: 'sin guardar' });
    now.write({ a: 'nuevo' }); now.clear();
    const again = new Recovery(tmp, '/juego');
    expect(again.pending()).toEqual(old);
    expect(again.drop(old.id)).toBeNull();
    expect(fs.readdirSync(tmp)).toEqual([]);
  });
  it('si quedaron varias se ofrecen de a una, y no se mezclan con las de otro proyecto', () => {
    const put = (r: Recovery, at: number, a: string) => { r.write({ a }); const f = fs.readdirSync(tmp).map(n => path.join(tmp, n)).find(n => fs.readFileSync(n, 'utf8').includes(`"${a}"`))!; fs.writeFileSync(f, JSON.stringify({ at, files: { a } })); };
    put(new Recovery(tmp, '/juego'), 1, 'uno'); put(new Recovery(tmp, '/juego'), 2, 'dos'); put(new Recovery(tmp, '/otro'), 3, 'otro');
    const r = new Recovery(tmp, '/juego'), first = r.pending()!;
    expect(first.files.a).toBe('dos');
    const next = r.drop(first.id)!;
    expect(next.files.a).toBe('uno');
    expect(r.drop('../otra.json')?.id).toBe(next.id);
    expect(r.drop(next.id)).toBeNull();
    expect(new Recovery(tmp, '/otro').pending()?.files.a).toBe('otro');
  });
});

describe('archivos dañados', () => {
  it('un proyecto con algo que no puede ir ahí no se abre, y dice qué es', () => {
    const cases: [string, (d: any) => unknown, string][] = [
      ['maps/map1.meta.json', d => { delete d.width; }, 'width'], ['maps/map1.meta.json', d => { d.width = 0; }, 'width'], ['maps/map1.meta.json', d => { d.height = 1e9; }, 'width'], ['maps/map1.meta.json', d => { delete d.collision; }, 'collision'],
      ['maps/map1.json', d => { delete d.layers; }, 'layers'], ['maps/map1.json', () => null, ''], ['maps/map1.events.json', () => ({}), ''], ['maps/map1.events.json', d => { d[0].pages = null; }, '[0].pages'],
      ['data/troops.json', d => { delete d.king.members; }, 'king.members'], ['data/enemies.json', d => { d.nada = null; }, 'nada'], ['tenfold.json', d => { d.plugins = 'uno'; }, 'plugins'], ['tenfold.json', d => { d.start.party = null; }, 'start.party'],
      ['data/audio.json', d => { d.sfxAliases = [['a']]; }, 'sfxAliases[0]'],
    ];
    for (const [file, edit, at] of cases) expect(() => parse(edited(file, edit)), `${file} ${at}`).toThrow(expect.objectContaining({ code: 'shape', file, detail: at }));
  });
  it('unas medidas que no calzan se pueden abrir, y las casillas se guardan todas', () => {
    const p = parse(edited('maps/map1.meta.json', d => { d.width -= 1; }));
    expect(validate(p).some(q => q.code === 'size')).toBe(true);
    expect(JSON.parse(serialize(p)['maps/map1.meta.json']).collision).toEqual(p.maps[1].meta.collision);
    for (const width of [0, -1, NaN, 2.5, undefined as unknown as number]) expect(JSON.parse(stringify({ data: [1, 2, 3, 4, 5] }, { keys: ['data'], width }))).toEqual({ data: [1, 2, 3, 4, 5] });
  });
  it('un archivo se escribe entero o no se escribe, sin dejar restos', () => {
    writeAtomic(path.join(tmp, 'a/b.json'), 'uno'); writeAtomic(path.join(tmp, 'a/b.json'), 'dos');
    expect(fs.readFileSync(path.join(tmp, 'a/b.json'), 'utf8')).toBe('dos');
    fs.mkdirSync(path.join(tmp, 'a/c'));
    expect(() => { writeAtomic(path.join(tmp, 'a/c'), 'x'); }).toThrow();
    expect(fs.readdirSync(path.join(tmp, 'a')).sort()).toEqual(['b.json', 'c']);
  });
});

describe('guardar rápido', () => {
  it('lo recordado nunca es viejo: ni con immer ni cambiando el proyecto en el lugar', () => {
    const p = village();
    expect(changes(files, p).write).toEqual({});
    p.data.items.potion.price = 99;
    expect(Object.keys(changes(files, p).write)).toEqual(['data/items.json']);
    const a = freeze(village(), true), b = produce(a, d => { d.maps[1].meta.collision[0] = 7; });
    expect(changes(files, a).write).toEqual({});
    expect(Object.keys(changes(files, b).write)).toEqual(['maps/map1.meta.json']);
    expect(serialize(b)).toEqual(serialize(structuredClone(b)));
    // El mismo proyecto contra otra carpeta.
    expect(Object.keys(changes({ ...files, 'data/items.json': '{}' }, a).write)).toEqual(['data/items.json']);
    expect(changes(files, a).write).toEqual({});
  });
  it('la revisión recuerda cada mapa, y ve igual lo que depende de otro', () => {
    const a = freeze(village(), true), seen = (p: Project) => JSON.stringify(validate(p)), fresh = (p: Project) => seen(structuredClone(p));
    expect(seen(a)).toBe(fresh(a));
    const steps: ((d: Project) => void)[] = [d => { delete d.maps[2]; }, d => { d.maps[1].meta.collision.fill(15); }, d => { delete d.data.troops.king; delete d.data.items.potion; }, d => { d.maps[1].events[0].id = d.maps[1].events[1].id; }, d => { d.maps[7] = d.maps[1]; }];
    let p = a;
    for (const step of steps) { p = produce(p, step); expect(seen(p)).toBe(fresh(p)); expect(validate(p).length).toBeGreaterThan(0); }
  });
  it('lo que cabe en una línea va en una línea, ni una letra más', () => {
    const line = (n: number) => stringify({ a: ['x'.repeat(n)] }).split('\n').length;
    // `{ "a": ["…"] }` son 13 letras además del texto.
    expect([line(107), line(108)]).toEqual([2, 4]);
    expect(stringify({ a: {}, b: [], c: undefined, d: [undefined, { e: undefined }] })).toBe('{ "a": {}, "b": [], "d": [null, {}] }\n');
  });
});

describe('mapas de otros', () => {
  const map = (source: string) => `<map orientation="orthogonal" width="1" height="1" tilewidth="16" tileheight="16"><tileset firstgid="1" name="s" tilewidth="16" tileheight="16" tilecount="1" columns="1"><image source="${source}" width="16" height="16"/></tileset><layer name="a" width="1" height="1"><data encoding="csv">1</data></layer></map>`;
  it('un archivo de otra carpeta se pregunta y uno de otro equipo no se pide nunca', () => {
    const home = path.join(tmp, 'mapas'), f = new ProjectFolder(fs.mkdtempSync(path.join(tmp, 'juego'))), asked: string[] = [];
    fs.mkdirSync(home); fs.writeFileSync(path.join(tmp, 'privado.png'), 'secreto');
    const bring = (source: string, ok: boolean) => { const file = path.join(home, 'm.tmx'); fs.writeFileSync(file, map(source)); return importTiledFiles(f, [file], p => { asked.push(path.basename(p)); return ok; }); };
    for (const s of ['../privado.png', path.join(tmp, 'privado.png')]) expect(() => bring(s, false)).toThrow(/outside its folder/);
    expect(asked).toEqual(['privado.png', 'privado.png']);
    expect(f.assets()).toEqual([]);
    for (const s of ['//equipo/x/a.png', '\\\\equipo\\x\\a.png', 'http://sitio/a.png']) expect(() => bring(s, true)).toThrow(/another computer/);
    expect(asked.length).toBe(2);
    if (process.platform !== 'win32') { fs.symlinkSync(path.join(tmp, 'privado.png'), path.join(home, 'enlace.png')); expect(() => bring('enlace.png', false)).toThrow(/outside its folder/); }
    expect(bring('../privado.png', true)[0].sets[0].entry.image).toBe('tiles/privado.png');
  });
});

describe('memoria y disco', () => {
  it('lo leído se guarda hasta un tope, sin soltar lo que se está usando ni guardar versiones viejas', async () => {
    let now = 0; const asked: string[] = [], s = new Shelf<number>({ load: url => { asked.push(url); return url === 'roto' ? Promise.reject(new Error('x')) : Promise.resolve(10); }, weigh: n => n, max: 30, idle: 100, clock: () => now });
    for (const u of ['a', 'b', 'c']) await s.get(u, 1);
    expect(await s.get('a', 1)).toBe(10); expect(asked).toEqual(['a', 'b', 'c']);
    // Se pasa del tope, pero todo se acaba de usar.
    await s.get('d', 1); expect([s.size, s.weight]).toEqual([4, 40]);
    now = 200; expect(s.peek('b')).toBe(10);
    await s.get('e', 1); expect(['a', 'b', 'c', 'd', 'e'].map(u => s.peek(u))).toEqual([undefined, 10, undefined, 10, 10]);
    expect(await s.get('roto', 1)).toBeNull(); expect(s.peek('roto')).toBeNull();
    // Otra versión de `assets/`: las anteriores salen, también una que llega tarde.
    const late = s.get('tarde', 1), fresh = s.get('a', 2); await Promise.all([late, fresh]);
    expect([s.size, s.weight, s.peek('tarde')]).toEqual([1, 10, undefined]);
    s.clear(); expect(s.size).toBe(0);
  });
  it('el dibujo de un mapa cabe siempre en un lienzo', () => {
    expect([cellSize(24, 16, 16), cellSize(100, 100, 48), cellSize(100, 100, 16, 768)]).toEqual([16, 40, 8]);
    for (const [w, h] of [[2000, 2000], [4_000_000, 1], [1, 60_000], [1, 1], [500, 500]]) for (const tile of [8, 16, 48]) { const n = cellSize(w, h, tile), W = Math.ceil(w * n), H = Math.ceil(h * n); expect(n).toBeGreaterThan(0); expect(n).toBeLessThanOrEqual(tile); expect(W * H).toBeLessThanOrEqual(4096 * 4096 + W + H); expect(Math.max(W, H)).toBeLessThanOrEqual(16_384); }
  });
  it('las dependencias instaladas de un plugin no se recorren ni se importan', () => {
    const root = path.join(tmp, 'juego'), put = (rel: string) => { const f = path.join(tmp, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, '{}'); };
    for (const f of ['plugin.json', 'main.ts', 'lib/a.ts', 'node_modules/x/plugin.json', 'node_modules/x/index.js', 'lib/node_modules/y/b.js', '.git/config.json']) { put(`juego/plugins/uno/${f}`); put(`Dos/${f}`); }
    const f = new ProjectFolder(root), read: string[] = [], real = fs.readdirSync;
    fs.readdirSync = ((d: string, o: object) => { read.push(d); return real(d, o as never); }) as never;
    try { expect(Object.keys(pluginFiles(f, 'uno')).sort()).toEqual(['lib/a.ts', 'main.ts', 'plugin.json']); f.changedOutside(); } finally { fs.readdirSync = real; }
    expect(read.length).toBeGreaterThan(0); expect(read.filter(d => skipped(path.relative(root, d)))).toEqual([]);
    expect(importPlugin(f, path.join(tmp, 'Dos'))).toBe('dos');
    expect(Object.keys(pluginFiles(f, 'dos')).sort()).toEqual(['lib/a.ts', 'main.ts', 'plugin.json']);
    expect(['plugins/uno/node_modules/x', 'plugins\\uno\\node_modules', 'plugins/uno/main.ts', 'node_modules2/a'].map(skipped)).toEqual([true, true, false, false]);
  });
});

describe('detalles', () => {
  it('una expresión mal escrita es un problema, y el juego no la usa', () => {
    const p = village();
    p.data.audio.sfxAliases = [['(', 'ok'], ['', 'ok'], ['^door', 'ok']];
    expect(validate(p).filter(q => q.code === 'alias').map(q => q.path.at(-1))).toEqual([0]);
    expect(['(', '', '^door'].map(re => !!aliasPattern(re))).toEqual([false, false, true]);
  });
  it('agrandar un mapa corre sus cinemáticas, también las fórmulas', () => {
    const p = village(), m = p.maps[1].tiled, tile = p.data.graphics.tile;
    const scene = (map: number): CutawayEntry => ({ name: 'x', map, view: [100, 50], end: 1, shapes: [{ kind: 'line', layer: 'air', from: 0, to: 1, colors: [], values: { x: 10, y: '20 + sin(t)', x2: 'cos(t) * 5' } }], cues: [{ at: 0, do: 'hop', who: [3, 4] }, { at: 0, do: 'flash', ms: 1 }] });
    p.data.cutaways = { a: scene(1), b: scene(2) };
    resizeMap(p, 1, m.width + 2, m.height + 1, 2, 1);
    const { a, b } = p.data.cutaways;
    expect(b).toEqual(scene(2));
    expect([a.view, a.cues[0]]).toEqual([[100 + 2 * tile, 50 + tile], { at: 0, do: 'hop', who: [5, 5] }]);
    expect(a.shapes[0].values).toEqual({ x: 10 + 2 * tile, y: `${20 + tile} + sin(t)`, x2: `(cos(t) * 5) + ${2 * tile}`, y2: 10 + tile });
    expect([shiftExpr('1 > t ? 2 : 3', 8), shiftExpr('5 - t', -8), shiftExpr('', 8)]).toEqual(['(1 > t ? 2 : 3) + 8', '-3 - t', 8]);
  });
  it('hay letras para cualquier cantidad de enemigos iguales', () => {
    const many = new Array<string>(30).fill('slime');
    expect([0, 7, 8, 25, 26, 27].map(i => foeLabel(many, i))).toEqual([' A', ' H', ' I', ' Z', ' AA', ' AB']);
  });
  it('la página exportada no lleva un idioma inventado, y solo va lo que el juego nombra', () => {
    expect(gamePage('<html lang="en"><title>x</title>', { name: 'J', language: '"><script>' as 'es' })).toContain('<html lang="en">');
    expect(parse(edited('tenfold.json', d => { d.language = 'xx'; })).manifest.language).toBe('en');
    expect(usedAssets(['a.png', 'borrador.psd', 'b/c.ogg'], { x: ['a.png'], y: { z: 'b/c.ogg' } })).toEqual(['a.png', 'b/c.ogg']);
  });
  it('sabe qué versión es posterior', () => { expect([laterVersion('0.10.0', '0.9.2'), laterVersion('0.1.0', '0.1.0'), laterVersion('1.0', '1.0.1'), laterVersion('1.0.1-beta', '1.0.0')]).toEqual([true, false, false, true]); });
});
