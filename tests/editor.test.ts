// El disco: nada se lee ni se escribe fuera de la carpeta del proyecto, y no se pisa lo que cambió otro.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { changes, parse } from '@tenfold-studio/core';
import { importFiles, importTiledFiles } from '../apps/editor/electron/imports';
import { createFolder, ProjectFolder, readJson } from '../apps/editor/electron/project-fs';
import { TEMPLATE } from './util';

let tmp = '', dir = '';
beforeEach(() => { tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tenfold-'))); dir = path.join(tmp, 'juego'); fs.cpSync(TEMPLATE, dir, { recursive: true }); });
afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

describe('la carpeta de un proyecto', () => {
  it('abrir y guardar sin cambios no escribe nada', () => {
    const files = new ProjectFolder(dir).read();
    expect(changes(files, parse(files))).toEqual({ write: {}, remove: [] });
  });
  it('una ruta no sale de la carpeta', () => {
    fs.writeFileSync(path.join(tmp, 'secreto.png'), 'x');
    fs.symlinkSync(tmp, path.join(dir, 'assets/afuera'));
    fs.symlinkSync(path.join(tmp, 'no-existe'), path.join(dir, 'assets/roto'));
    const f = new ProjectFolder(dir);
    for (const p of ['../secreto.png', '/etc/hosts', 'assets/../../secreto.png', 'assets/afuera/secreto.png', 'assets/afuera/nuevo.png', 'assets/roto', 'assets\\..\\x', 'assets//x', '', 'a\0b']) expect(f.resolve(p), p).toBeNull();
    expect(f.resolve('assets/tiles/starter.png')).toBe(path.join(dir, 'assets/tiles/starter.png'));
    expect(f.resolve('maps/nuevo/map9.json')).toBe(path.join(dir, 'maps/nuevo/map9.json'));
  });
  it('solo escribe archivos de un proyecto, y todos o ninguno', () => {
    const f = new ProjectFolder(dir);
    f.read();
    for (const p of ['../x.json', 'otro.txt', 'assets/tiles/starter.png', 'data/../../x.json', '.git/config']) expect(() => f.save({ write: { 'tenfold.json': '{}', [p]: '{}' }, remove: [] }), p).toThrow();
    expect(fs.readFileSync(path.join(dir, 'tenfold.json'), 'utf8')).not.toBe('{}');
  });
  it('no pisa lo que cambió otro, salvo que se pida', () => {
    const f = new ProjectFolder(dir), file = path.join(dir, 'data/items.json');
    f.read();
    fs.writeFileSync(file, '{"de":"otro"}');
    expect(f.changedOutside()).toEqual(['data/items.json']);
    expect(f.save({ write: { 'data/items.json': '{}' }, remove: [] })).toEqual({ ok: false, conflicts: ['data/items.json'] });
    expect(fs.readFileSync(file, 'utf8')).toBe('{"de":"otro"}');
    expect(f.save({ write: { 'data/items.json': '{}' }, remove: [], force: true }).ok).toBe(true);
    expect(f.changedOutside()).toEqual([]);
  });
  it('borra un mapa quitado y crea carpetas sin pisar otras', () => {
    const f = new ProjectFolder(dir);
    f.read();
    f.save({ write: {}, remove: ['maps/map2.json', 'maps/map2.meta.json', 'maps/map2.events.json'] });
    expect(fs.readdirSync(path.join(dir, 'maps'))).toEqual(['map1.events.json', 'map1.json', 'map1.meta.json']);
    expect(path.basename(createFolder(tmp, 'juego'))).toBe('juego-2');
    fs.writeFileSync(path.join(tmp, 'roto.json'), '{');
    expect(readJson(path.join(tmp, 'roto.json'), [])).toEqual([]);
  });
  it('copia archivos a assets sin pisar otros ni repetir el mismo', () => {
    const f = new ProjectFolder(dir), put = (name: string, text: string) => { const p = path.join(tmp, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
    const a = put('a/hoja ñ.PNG', 'uno'), b = put('b/hoja ñ.PNG', 'dos'), bad = put('a/malo.exe', 'x');
    expect(importFiles(f, [a, b, a, bad], 'image', 'tiles')).toEqual(['tiles/hoja ñ.png', 'tiles/hoja ñ-2.png', 'tiles/hoja ñ.png']);
    expect(f.addAsset('tiles', '../../..//.x?*.png', new Uint8Array([1]))).toBe('tiles/x-.png');
    expect(f.assets()).toContain('tiles/hoja ñ-2.png');
  });
  it('trae un mapa de Tiled con el tileset y la imagen que nombra', () => {
    const f = new ProjectFolder(dir), out = path.join(tmp, 'tiled');
    fs.mkdirSync(path.join(out, 'sets/img'), { recursive: true });
    fs.writeFileSync(path.join(out, 'sets/img/suelo.png'), 'png');
    fs.writeFileSync(path.join(out, 'sets/suelo.tsx'), '<tileset name="Suelo" tilewidth="16" tileheight="16" tilecount="4" columns="2"><image source="img/suelo.png" width="32" height="32"/></tileset>');
    fs.writeFileSync(path.join(out, 'cueva.tmx'), '<map orientation="orthogonal" width="2" height="1" tilewidth="16" tileheight="16"><tileset firstgid="1" source="sets\\suelo.tsx"/><layer name="a" width="2" height="1"><data encoding="csv">1,4</data></layer></map>');
    fs.writeFileSync(path.join(out, 'cueva.meta.json'), JSON.stringify({ name: 'La cueva', collision: [15, 0], level: 4, raro: 1 }));
    const [m] = importTiledFiles(f, [path.join(out, 'cueva.tmx'), path.join(out, 'cueva.meta.json')]);
    expect([m.name, m.sets[0].entry.image, m.meta]).toEqual(['La cueva', 'tiles/suelo.png', { name: 'La cueva', level: 4, collision: [15, 0] }]);
    expect(f.assets()).toContain('tiles/suelo.png');
    fs.rmSync(path.join(out, 'sets/img/suelo.png'));
    expect(() => importTiledFiles(f, [path.join(out, 'cueva.tmx')])).toThrow(/suelo\.png/);
  });
});
