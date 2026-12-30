// Probar un combate desde la ficha de un enemigo.
import { defaultTrial, type Project } from '@tenfold-studio/core';
import { playTrial } from './store';

const ALONE = 'prueba--';
/** Pelea contra un solo enemigo, esté o no en un grupo. */
export const fightEnemy = (p: Project, enemy: string) => {
  const troop = Object.keys(p.data.troops).find(id => p.data.troops[id].members.some(m => m.enemy === enemy)), base = defaultTrial(p, troop ? [troop] : []), boss = p.data.enemies[enemy].boss ? p.data.enemies[enemy].level : null;
  const add = (q: Project): Project => ({ ...q, data: { ...q.data, troops: { ...q.data.troops, [ALONE]: { ...(troop ? q.data.troops[troop] : {}), name: q.data.enemies[enemy].name, members: [{ enemy }] } } } });
  return playTrial({ ...base, troops: [ALONE], party: base.party.map(m => ({ ...m, level: Math.max(1, boss ?? m.level) })) }, add);
};
