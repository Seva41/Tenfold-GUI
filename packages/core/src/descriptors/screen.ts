import { l, type Option } from '../fields';

/** Las medidas de fábrica de la pantalla de combate (scenes/battle.ts necesita Phaser; `tests/data.test.ts` revisa que sigan iguales). */
export const BATTLE_W = 1152, BATTLE_H = 648;
export const BATTLE_SCREEN = {
  font: '"Trebuchet MS", Verdana, sans-serif',
  colors: { panel: 0x0b1222, panel2: 0x141f38, line: 0x3a4d78, accent: 0xffd25e, hp: 0x5ee38a, hpMid: 0xffc94a, hpLow: 0xff5a5a, mp: 0x5cc8ff, shield: 0xd2dcf0, broken: 0xff8a3a, charge: 0xff4a4a, select: 0x2a3f6e },
  rankHeight: { common: 84, mini: 150, boss: 220, final: 250 },
  partyFeet: [[846, 384], [908, 430], [970, 476], [1032, 522]] as [number, number][],
  cardY: 546, cardH: 94, cardW: 196, cardSlots: 4, plateW: 96, heroScale: 4,
} as const;

const opt = (value: string, es: string, en: string): Option => ({ value, label: l(es, en) });
/** Los efectos que el motor elige solo según lo que hace cada habilidad (scenes/battle.ts, `fxFor`). */
export const FX_NAMES = [
  opt('slash', 'Tajo', 'Slash'), opt('bigslash', 'Tajo fuerte', 'Heavy slash'), opt('multi', 'Varios golpes', 'Several hits'), opt('claw', 'Golpe de un enemigo', 'Enemy hit'), opt('fire', 'Fuego', 'Fire'), opt('explosion', 'Explosión', 'Explosion'),
  opt('ice', 'Hielo', 'Ice'), opt('bolt', 'Rayo', 'Bolt'), opt('dark', 'Oscuridad', 'Dark'), opt('heal', 'Curación', 'Healing'), opt('burst', 'Revivir', 'Revive'), opt('spark', 'Mejora', 'Buff'), opt('smoke', 'Humo', 'Smoke'), opt('circle', 'Revelar', 'Reveal'),
] as const;
