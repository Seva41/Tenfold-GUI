// El simulador de balance: tiene que pelear igual que el juego.
import { expect, it } from 'vitest';
import { Arena, atLevel, autoItems, emptyResult, homeOfTroop, levelsAround, runTrial, starterProject, verdict, type Trial } from '@tenfold-studio/core';
import { village } from './util';

const trial = (o: Partial<Trial> = {}): Trial => ({ troops: ['slimes'], party: [{ id: 'ana', level: 1 }, { id: 'leo', level: 1 }], items: { potion: 3 }, map: 1, ...o });

it('la misma semilla da siempre el mismo resultado', async () => {
  const [a, b, c] = await Promise.all([runTrial(village(), trial(), 40, 7), runTrial(village(), trial(), 40, 7), runTrial(village(), trial(), 40, 9000)]);
  expect(a).toEqual(b);
  expect(a).not.toEqual(c);
  expect(a.fights).toBe(40);
  expect(Object.values(a.rounds).reduce((x, y) => x + y, 0)).toBe(40);
});
it('subir de nivel ayuda, y un enemigo imposible no se gana', async () => {
  const p = village(), low = await runTrial(p, trial({ troops: ['king'], items: {} }), 60), high = await runTrial(p, atLevel(trial({ troops: ['king'], items: {} }), 12), 60);
  expect(high.wins).toBeGreaterThanOrEqual(low.wins);
  expect(high.wins).toBe(60);
  p.data.enemies.slime_king.mult = { hp: 500, atk: 500 };
  const wall = await runTrial(p, trial({ troops: ['king'] }), 10);
  expect(wall.wins).toBe(0);
  expect(verdict(wall).en).toBe('Nearly impossible');
  expect(wall.members.ana.fell).toBe(10);
});
it('cuenta lo que hizo cada uno y los objetos que gastó', async () => {
  const p = village();
  p.data.enemies.slime.mult = { atk: 1.6, hp: 2 };
  const r = await runTrial(p, trial(), 40), { ana, leo } = r.members;
  expect(ana.damage).toBeGreaterThan(0);
  expect(leo.actions.fire.uses).toBeGreaterThan(0);
  expect(Object.values(ana.actions).reduce((n, a) => n + a.damage, 0)).toBeLessThanOrEqual(ana.damage);
  expect(r.items.potion).toBeGreaterThan(0);
  expect(autoItems(p)).toMatchObject({ heal: ['potion'], revive: [] });
});
it('el equipo puesto cuenta, y lo que alguien no puede llevar no', async () => {
  const p = village(), plain = await runTrial(p, trial(), 30), armed = await runTrial(p, trial({ party: [{ id: 'ana', level: 1, equipment: { weapon: 'sword' } }, { id: 'leo', level: 1, equipment: { weapon: 'sword' } }] }), 30);
  const rounds = (r: typeof plain) => Object.entries(r.rounds).reduce((n, [k, v]) => n + Number(k) * v, 0);
  expect(rounds(armed)).toBeLessThan(rounds(plain));
  const leo = await runTrial(p, trial({ party: [{ id: 'leo', level: 1 }] }), 20), same = await runTrial(p, trial({ party: [{ id: 'leo', level: 1, equipment: { weapon: 'sword' } }] }), 20);
  expect(same).toEqual(leo);
});
it('varios grupos se pelean seguidos y se sabe hasta dónde se llega', async () => {
  const r = await runTrial(village(), atLevel(trial({ troops: ['slime', 'slimes', 'king'], items: {} }), 3), 30);
  expect(r.reached[0]).toBeGreaterThanOrEqual(r.reached[1]);
  expect(r.reached[2]).toBe(r.wins);
});
it('un combate que nadie puede ganar termina', async () => {
  const p = starterProject('es', 'x');
  p.data.enemies.slime.actions = []; p.data.rules = { maxRounds: 5, damageBase: 0 }; p.data.skills.nada = { ...p.data.skills.attack, id: 'nada', effects: [] };
  p.data.enemies.slime.actions = [{ skill: 'nada', weight: 1 }]; p.data.enemies.slime.mult = { hp: 100 };
  const r = await runTrial(p, { troops: ['slime'], party: [{ id: 'hero', level: 1 }], items: {}, map: 1 }, 3);
  expect(r).toMatchObject({ wins: 0, stalled: 3, rounds: { 5: 3 } });
});
it('una prueba sin equipo o sin enemigos no se gana ni se cae', async () => {
  expect((await runTrial(village(), trial({ party: [] }), 2)).wins).toBe(0);
  const p = village(), t = trial({ troops: [] }), out = emptyResult(t);
  await new Arena(p).fight(t, 1, out);
  expect(out).toMatchObject({ fights: 1, wins: 0 });
});
it('elige los niveles y el mapa que conviene mirar', () => {
  expect(levelsAround(1, 20)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(levelsAround(19, 20).at(-1)).toBe(20);
  expect(levelsAround(2, 3)).toEqual([1, 2, 3]);
  const p = village();
  expect(p.maps[homeOfTroop(p, 'king')]).toBeTruthy();
});
