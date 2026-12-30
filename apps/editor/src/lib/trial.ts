// Con qué se prueba un combate si nadie lo dice: el equipo del comienzo, al nivel que toca, en el mapa donde sale el grupo.
import { homeOfTroop, zoneLevel, type Project, type Trial } from '@tenfold-studio/core';
import { playTrial } from './store';

/** El nivel que pide un grupo: el de sus jefes, o el de los enemigos de su mapa. */
export function levelFor(p: Project, troops: readonly string[], map: number): number {
  const bosses = troops.flatMap(id => p.data.troops[id]?.members ?? []).map(m => p.data.enemies[m.enemy]).filter(e => !!e?.boss).map(e => e.level);
  return Math.min(p.data.progression.maxLevel, Math.max(1, ...bosses, bosses.length ? 1 : Math.round(zoneLevel(p, map, 1))));
}
export function defaultTrial(p: Project, troops: string[]): Trial {
  const map = homeOfTroop(p, troops[0] ?? ''), level = levelFor(p, troops, map), start = p.manifest.start.party.filter(id => p.data.actors[id]), party = start.length ? start : Object.keys(p.data.actors).slice(0, 1);
  return { troops, map, items: { ...p.manifest.start.items }, party: party.map(id => ({ id, level })) };
}
const ALONE = 'prueba--';
/** Pelea contra un solo enemigo, esté o no en un grupo. */
export const fightEnemy = (p: Project, enemy: string) => {
  const troop = Object.keys(p.data.troops).find(id => p.data.troops[id].members.some(m => m.enemy === enemy)), base = defaultTrial(p, troop ? [troop] : []), boss = p.data.enemies[enemy].boss ? p.data.enemies[enemy].level : null;
  const add = (q: Project): Project => ({ ...q, data: { ...q.data, troops: { ...q.data.troops, [ALONE]: { ...(troop ? q.data.troops[troop] : {}), name: q.data.enemies[enemy].name, members: [{ enemy }] } } } });
  return playTrial({ ...base, troops: [ALONE], party: base.party.map(m => ({ ...m, level: Math.max(1, boss ?? m.level) })) }, add);
};
