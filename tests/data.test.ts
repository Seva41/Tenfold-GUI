// La base de datos sin pantalla: crear y copiar fichas, dónde se para cada uno en el combate y los gráficos de las fórmulas.
import fs from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import {
  addArt, BATTLE_SCREEN, copyEntry, createEntry, curveOf, Describe, DOCS, EFFECTS, foeScale, freeId, goodId, initFields, LESSONS, partySpots, renameId, setItemKind, skillCurve, sliceArt, standing, starterProject, troopSpots, validate, wearables,
  type ManyDoc, type Project,
} from '@tenfold-studio/core';
import { assetsOf, root, TEMPLATE, village } from './util';

const MANY = (Object.keys(DOCS) as ManyDoc[]).filter(d => DOCS[d].shape === 'many' && d !== 'tilesets');
const errors = (p: Project) => validate(p, assetsOf(TEMPLATE)).filter(x => x.level === 'error');

it('una ficha nueva de cualquier tipo sirve tal como nace, y su copia también', () => {
  for (const lang of ['es', 'en'] as const) for (const doc of MANY) {
    const p = starterProject(lang, 'Prueba'), id = createEntry(p, doc, 'Fuego Ñandú'), copy = copyEntry(p, doc, id, 'Otra');
    expect([id, copy], doc).toEqual(['fuego-nandu', 'otra']);
    expect(errors(p), doc).toEqual([]);
    const e = (p.data[doc] as unknown as Record<string, { id?: string }>)[copy];
    if ('id' in e) expect(e.id).toBe(copy);
  }
});
it('un id no choca con otro ni con lo que ya trae un objeto', () => {
  expect(freeId(['fuego', 'fuego-2'], 'Fuego', 'x')).toBe('fuego-3');
  expect(freeId([], '¡!', 'skill')).toBe('skill');
  expect(freeId([], 'constructor', 'x')).not.toBe('constructor');
  expect(['fuego', 'golpe_2', 'niño'].every(goodId)).toBe(true);
  expect(['', 'a b', '__proto__', 'constructor', 'a/b', '-a'].some(goodId)).toBe(false);
});
it('al cambiar el tipo de un objeto se va lo que ya no sirve', () => {
  const p = village(), i = p.data.items;
  setItemKind(i.potion, 'armor');
  expect(i.potion).not.toHaveProperty('effects');
  expect(wearables(p, 'armor')).toEqual(['potion']);
  setItemKind(i.sword, 'item');
  expect(i.sword).toMatchObject({ target: 'ally', effects: [] });
  expect(i.sword.bonus).toBeUndefined();
  expect(errors(p)).toEqual([]);
});
it('un equipo reservado para otro no se ofrece', () => {
  const p = village();
  expect(wearables(p, 'weapon', 'ana')).toEqual(['sword']);
  expect(wearables(p, 'weapon', 'leo')).toEqual([]);
});

it('las medidas de la pantalla de combate son las del motor', () => {
  const src = fs.readFileSync(path.join(root, 'node_modules/tenfold-engine/src/scenes/battle.ts'), 'utf8');
  const config = /DEFAULT_BATTLE_CONFIG[^=]*= (\{[\s\S]*?\n\});/.exec(src)![1];
  const engine = new Function(`return ${config}`)() as Record<string, unknown>;
  expect(engine).toMatchObject(JSON.parse(JSON.stringify(BATTLE_SCREEN)));
  // Dónde se para cada enemigo: los números de `foeSlots`.
  const slots = /protected foeSlots[\s\S]*?\n {2}\}/.exec(src)![0], p = village();
  const boss = JSON.parse(/if \(boss\) return at\((\[\[.*?\]\])\)/.exec(slots)![1]) as unknown;
  const common = new Function(`return ${/= (\[\[\][\s\S]*?\]\]\]);/.exec(slots)![1]}`)() as unknown[];
  expect(standing(p, 5, true)).toEqual(boss);
  for (let n = 1; n <= 5; n++) expect(standing(p, n, false)).toEqual(common[n]);
  for (const x of LESSONS.map(o => String(o.value)).filter(v => !v.startsWith('status_'))) expect(src).toContain(`'${x}'`);
});
it('cada grupo se para donde dice, y si no, donde dice el juego', () => {
  const p = village();
  expect(troopSpots(p, p.data.troops.slimes)).toEqual([[230, 440], [400, 500]]);
  p.data.battle.slots = { common: [[], [], [[1, 2], [3, 4]]] };
  p.data.troops.slimes.members[1] = { enemy: 'slime', x: 50, y: 60 };
  expect(troopSpots(p, p.data.troops.slimes)).toEqual([[1, 2], [50, 60]]);
  expect(foeScale(p, p.data.enemies.slime, 16)).toBe(5);
  expect(foeScale(p, p.data.enemies.slime_king, 16)).toBe(8);
  p.data.battle.config = { partyFeet: [[10, 20]] };
  expect(partySpots(p)[0]).toEqual([10, 20]);
  expect(partySpots(p)[1]).toEqual([908, 430]);
});
it('una hoja se corta en cuadros enteros', () => {
  const art = sliceArt('icons/a.png', 50, 32, 16, 16), p = village();
  expect(art).toHaveLength(6);
  expect(art[4]).toEqual({ image: 'icons/a.png', x: 16, y: 16, w: 16, h: 16 });
  expect(addArt(p, 'icons', 'a', art)).toEqual(['a-1', 'a-2', 'a-3', 'a-4', 'a-5', 'a-6']);
  expect(sliceArt('x', 50, 50, 0, 16)).toEqual([]);
});

it('las fórmulas se dibujan con lo que de verdad dan', () => {
  const p = village(), g = p.data.progression, exp = curveOf(p, ['data', 'progression', 'expToNext'], g.expToNext)!;
  expect(exp.points[0]).toEqual([1, 35]);
  expect(exp.points.at(-1)![0]).toBe(g.maxLevel - 1);
  expect(curveOf(p, ['data', 'progression', 'enemyStats', 'hp'], g.enemyStats.hp)!.points[4]).toEqual([5, 70]);
  // Ana en el nivel 1: 2 × 12 de ataque contra 5 de defensa.
  expect(curveOf(p, ['data', 'rules', 'damageBase'], 'power * max(1, atk * 2 - def)')!.points[0]).toEqual([1, 19]);
  expect(curveOf(p, ['data', 'progression', 'expToNext'], 'level *')).toBeNull();
  expect(curveOf(p, ['data', 'title', 'nameY'], 1)).toBeNull();
  g.maxLevel = 999;
  expect(curveOf(p, ['data', 'progression', 'enemyExp'], g.enemyExp)!.points.length).toBeLessThan(120);
});
it('lo que rinde una habilidad sale del combate del motor', () => {
  const p = village(), hit = skillCurve(p, 'attack', 'ana')!, twice = skillCurve(p, 'double_cut', 'ana')!, heal = skillCurve(p, 'heal', 'leo')!;
  expect(hit.points[0]).toEqual([1, 19]);
  expect(twice.points[0][1]).toBeGreaterThan(hit.points[0][1]);
  expect(heal.points.at(-1)![1]).toBeGreaterThan(heal.points[0][1]);
  p.data.skills.scan = { id: 'scan', name: 'Scan', desc: '', mp: 0, target: 'enemy', effects: [{ e: 'scan' }] };
  expect(skillCurve(p, 'scan', 'ana')).toBeNull();
});
it('cada efecto se cuenta en una línea sin huecos', () => {
  const p = village(), d = new Describe(p, 'es');
  expect(d.effect({ e: 'heal', flat: 40 })).toBe('Curar 40');
  expect(d.effect({ e: 'heal', power: 1.2, pct: 0.25 })).toBe('Curar ×1.2 de magia + 25 % de la vida');
  expect(d.effect({ e: 'dmg', stat: 'atk', power: 0.7, hits: 2 })).toBe('Daño ×0.7, 2 golpes');
  for (const [e, v] of Object.entries(EFFECTS)) expect(d.effect({ e, ...initFields(v.fields) } as never)).not.toMatch(/[{}]|undefined/);
});
it('cambiar el id de una ficha la sigue por todo el proyecto', () => {
  const p = village();
  expect(renameId(p, 'skill', 'fire', 'fuego')).toBe(1);
  expect(p.data.actors.leo.learn[0]).toEqual([1, 'fuego']);
  expect(p.data.skills.fuego.id).toBe('fuego');
  expect(errors(p)).toEqual([]);
});
