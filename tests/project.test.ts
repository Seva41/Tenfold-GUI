import { describe, expect, it } from 'vitest';
import { changes, eachRef, idsOf, migrate, parse, ProjectError, renameId, serialize, starterProject, startTileset, stringify, usesOf, validate, type AnyCmd } from '@tenfold-studio/core';
import { assetsOf, readFiles, TEMPLATE, village } from './util';

const files = readFiles(TEMPLATE);

describe('archivos', () => {
  it('abrir y guardar deja la carpeta idéntica byte a byte', () => {
    expect(serialize(parse(files))).toEqual(files);
    expect(changes(files, parse(files))).toEqual({ write: {}, remove: [] });
  });
  it('la aldea lleva los tiles de partida de hoy (si no, `npx tsx tools/make-templates.ts`)', () => { expect(parse(files).data.tilesets.village).toEqual(startTileset('Village')); });
  it('un archivo escrito a mano con otro formato no se toca si dice lo mismo', () => {
    const own = { ...files, 'data/items.json': JSON.stringify(JSON.parse(files['data/items.json'])) };
    expect(changes(own, parse(own)).write).toEqual({});
  });
  it('escribe solo lo que cambió y borra los archivos de un mapa eliminado', () => {
    const p = village();
    p.data.items.potion.price = 25;
    delete p.maps[2];
    const c = changes(files, p);
    expect(Object.keys(c.write)).toEqual(['data/items.json']);
    expect(c.remove.sort()).toEqual(['maps/map2.events.json', 'maps/map2.json', 'maps/map2.meta.json']);
  });
  it('un documento que falta queda de fábrica y uno roto dice cuál es', () => {
    const { 'data/interface.json': _, ...rest } = files;
    expect(parse(rest).data.interface.menu.length).toBeGreaterThan(3);
    expect(() => parse({ ...files, 'data/items.json': '{' })).toThrow(ProjectError);
    expect(() => parse({ ...files, 'data/items.json': '{' })).toThrow(/data\/items\.json/);
    expect(() => parse({ ...files, 'tenfold.json': '{"formatVersion": 999}' })).toThrow(/newer/);
  });
  it('las listas cortas van en una línea y las casillas, una fila por línea', () => {
    expect(stringify({ a: [1, 2], b: undefined })).toBe('{ "a": [1, 2] }\n');
    expect(stringify({ data: [1, 2, 3, 4], pad: 'x'.repeat(120) }, { keys: ['data'], width: 2 })).toContain('"data": [\n    1,2,\n    3,4\n  ]');
  });
  it('un proyecto nuevo se guarda, se lee igual y no tiene problemas', () => {
    for (const lang of ['es', 'en'] as const) {
      const p = starterProject(lang, 'Mi Aventura Ñandú');
      expect(p.manifest.id).toBe('mi-aventura-nandu');
      expect(parse(serialize(p))).toEqual(p);
      expect(validate(p, assetsOf(TEMPLATE))).toEqual([]);
    }
  });
  it('un proyecto del formato 1 pierde el ajuste de la presentación del motor, y nada más', () => {
    const old = { ...files, 'tenfold.json': files['tenfold.json'].replace('"formatVersion": 2', '"formatVersion": 1'), 'data/title.json': JSON.stringify({ ...JSON.parse(files['data/title.json']), engine: { style: 'none', ms: 0 } }), 'data/texts.json': JSON.stringify({ ui: { 'splash.madeWith': 'x', yes: 'Yep' } }) }, p = parse(old), now = village();
    expect(old['tenfold.json']).not.toBe(files['tenfold.json']);
    now.data.texts.ui = { yes: 'Yep' };
    expect(p).toEqual(now);
    expect(JSON.parse(serialize(p)['tenfold.json']).formatVersion).toBe(2);
    // Un archivo con otra cosa adentro no rompe la migración: el error lo da la revisión de la forma.
    expect(() => parse({ ...old, 'data/title.json': '[]' })).toThrow(ProjectError);
  });
  it('las migraciones corren en orden hasta la versión pedida', () => {
    const raw = { manifest: { formatVersion: 1 } as Record<string, unknown>, data: {}, maps: {} }, log: number[] = [];
    migrate(raw, { 1: () => log.push(1), 2: () => log.push(2) }, 3);
    expect(log).toEqual([1, 2]);
    expect(raw.manifest.formatVersion).toBe(3);
  });
});

describe('referencias', () => {
  it('encuentra los usos dentro de comandos anidados, fichas y mapas', () => {
    const p = village();
    expect(usesOf(p, 'troop', 'king')).toEqual([['maps', 1, 'events', 7, 'pages', 0, 'cmds', 1, 'troop']]);
    expect(usesOf(p, 'item', 'potion').length).toBe(2);
    expect(usesOf(p, 'skill', 'double_cut')).toEqual([['data', 'actors', 'ana', 'learn', 0, 1]]);
    expect(idsOf(p, 'flag')).toEqual(['Advice', 'Bridge', 'KingDefeated', 'RockGone']);
  });
  it('cambiar un id cambia todos sus usos, sin mover la ficha de su lugar', () => {
    const p = village(), order = Object.keys(p.data.items).indexOf('potion');
    expect(renameId(p, 'item', 'potion', 'elixir')).toBe(2);
    expect(Object.keys(p.data.items).indexOf('elixir')).toBe(order);
    expect(p.data.items.elixir.id).toBe('elixir');
    expect(p.data.enemies.slime.drop!.item).toBe('elixir');
    expect(renameId(p, 'actor', 'ana', 'eva')).toBeGreaterThan(1);
    expect(p.manifest.start.party).toEqual(['eva']);
    expect(renameId(p, 'character', 'slime', 'blob')).toBe(1);
    expect(validate(p, assetsOf(TEMPLATE))).toEqual([]);
  });
  it('una placa y su interruptor cambian juntos', () => {
    const p = village();
    renameId(p, 'flag', 'Bridge', 'Puente');
    expect(p.maps[1].events.find(e => e.name === 'Plate')!.pages[0].plate).toBe('Puente');
  });
  it('no pisa un id que ya existe', () => { expect(renameId(village(), 'item', 'potion', 'sword')).toBeNull(); });
  it('cada uso se puede cambiar', () => {
    const p = village();
    let n = 0;
    eachRef(p, u => { n++; expect(u.id).not.toBe(''); });
    expect(n).toBeGreaterThan(60);
  });
});

describe('revisión', () => {
  const codes = (p = village()) => validate(p, assetsOf(TEMPLATE)).map(q => q.code);
  it('la aldea no tiene problemas', () => { expect(validate(village(), assetsOf(TEMPLATE))).toEqual([]); });
  it('avisa de referencias rotas, con la casilla', () => {
    const p = village();
    delete p.data.troops.king;
    const [q] = validate(p);
    expect(q).toMatchObject({ level: 'error', code: 'ref', at: { map: 1, x: 20, y: 13 } });
    expect(q.text.es).toBe('No existe el grupo «king»');
    expect(q.text.en).toBe('The troop “king” doesn’t exist');
  });
  it('avisa de fórmulas, archivos, comandos y del inicio', () => {
    const p = village();
    p.data.progression.expToNext = '20 + nivel';
    p.data.title.image = 'ui/none.png';
    p.maps[1].events[0].pages[0].cmds.push({ t: 'raro:cosa' } as AnyCmd as never);
    Object.assign(p.manifest.start, { x: 0, y: 0 });
    expect(new Set(codes(p))).toEqual(new Set(['formula', 'file', 'command', 'start']));
    expect(validate(p).find(q => q.code === 'formula')!.text.es).toBe('Fórmula: no existe la variable «nivel»');
  });
  it('avisa de un borde abierto, salvo que esté cerrado hacia afuera', () => {
    const p = village();
    p.maps[1].meta.collision[13 * 24 + 20] = 0;
    expect(codes(p)).toEqual(['lint']);
  });
  it('avisa de un evento inalcanzable', () => {
    const p = village();
    p.maps[1].events.push({ ...structuredClone(p.maps[1].events[8]), id: 99, x: 0, y: 0 });
    expect(codes(p)).toEqual(['lint']);
  });
  it('un comando de un plugin se conoce por su plugin.json', () => {
    const p = village();
    p.maps[1].events[0].pages[0].cmds.push({ t: 'clima:llover', fuerza: 2, quien: 'nadie' });
    expect(codes(p)).toEqual(['command']);
    p.plugins.clima = { id: 'clima', name: 'Clima', version: '1', main: 'main.ts', commands: { llover: { label: 'Llover', fields: { fuerza: { kind: 'number', label: 'Fuerza' }, quien: { kind: 'ref', ref: 'actor', label: 'Quién' } } } } };
    expect(codes(p)).toEqual(['ref', 'plugin-off']);
    p.manifest.plugins = ['clima'];
    expect(codes(p)).toEqual(['ref']);
  });
});
