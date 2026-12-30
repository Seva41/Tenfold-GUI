// Lo que el reproductor arma con los datos: el catálogo del combate, las curvas, los textos y la partida guardada.
import { expect, it } from 'vitest';
import { engineTexts, foeLabel, starterProject, validate, type Project } from '@tenfold-studio/core';
import { buildCatalog, textPatch } from '@tenfold-studio/core/runtime';
import { autoAction } from 'tenfold-engine/battle/auto';
import { Battle, makeEnemy, runBattle, seeded, setBattleCatalog } from 'tenfold-engine/battle/battle';
import { Save } from '@tenfold-studio/core/save';
import { assetsOf, TEMPLATE, village } from './util';

async function fight(p: Project, enemies: string[], seed: number) {
  setBattleCatalog(buildCatalog(p));
  const save = Save.fresh(p), b = new Battle({ party: save.combatants(id => save.nameOf(id)), enemies: enemies.map((id, i) => makeEnemy(id, 1, i, foeLabel(enemies, i))), rng: seeded(seed), items: {}, canEscape: false, zoneLevel: 1 }), log: string[] = [];
  const result = await runBattle(b, { choose: async c => autoAction(c, b), show: async ev => { log.push(...ev.map(e => e.t)); } });
  return { result, log: log.join(' '), names: b.enemies.map(e => e.name) };
}

it('un proyecto nuevo no tiene problemas y su primer combate se puede ganar', async () => {
  for (const lang of ['es', 'en'] as const) {
    const p = starterProject(lang, 'Prueba');
    expect(validate(p, assetsOf(TEMPLATE))).toEqual([]);
    expect((await fight(p, ['slime'], 3)).result).toBe('win');
  }
});
it('la misma semilla da el mismo combate, y los enemigos repetidos llevan letra', async () => {
  const [a, b] = [await fight(village(), ['slime', 'slime'], 7), await fight(village(), ['slime', 'slime'], 7)];
  expect(a).toEqual(b);
  expect(a.names).toEqual(['Slime A', 'Slime B']);
});
it('un texto del motor se puede cambiar, también los que llevan huecos', () => {
  const p = village(), [path] = Object.entries(engineTexts('en')).find(([, t]) => t.includes('{0}'))!;
  p.data.texts.ui = { yes: 'Yep', [path]: '<{0}>', 'no.existe': 'x', '__proto__.mal': 'x' };
  const patch = textPatch(p) as Record<string, unknown>, made = path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], patch) as (v: string) => string;
  expect(patch.yes).toBe('Yep');
  expect(made('Ana')).toBe('<Ana>');
  expect(({} as Record<string, unknown>).mal).toBeUndefined();
});
it('el sello del motor no está entre los textos que se cambian', () => { expect(Object.keys(engineTexts('es')).filter(k => k.startsWith('splash'))).toEqual([]); });
it('una partida vuelve igual, y una dañada no rompe el juego', () => {
  const p = village(), s = Save.fresh(p);
  s.flags.Bridge = true; s.addItem('potion', 2); s.x = 7; s.names.ana = 'Eva';
  const back = Save.fromJSON(p, JSON.parse(JSON.stringify(s.toJSON())));
  expect(back.toJSON()).toEqual(s.toJSON());
  expect(back.nameOf('ana')).toBe('Eva');
  for (const bad of [null, 7, [], { map: 99, x: 'a', party: ['nadie'], actors: { __proto__: 1 } }, { party: [], items: { potion: -3 } }]) {
    const r = Save.fromJSON(p, bad as never);
    expect(p.maps[r.map]).toBeTruthy();
    expect(r.party.length).toBeGreaterThan(0);
  }
});
