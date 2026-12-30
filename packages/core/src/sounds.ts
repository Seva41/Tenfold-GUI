// Los sonidos que el motor pide por su nombre: los de los menús y los del combate. Un juego elige un efecto para cada uno en
// `audio.ui`; el que queda sin elegir suena con el efecto del mismo nombre o, si tampoco existe, con uno hecho en el momento.
// `tests/phase4.test.ts` revisa que no falte ninguno de los que nombra el motor instalado.
import { l, type L } from './fields';

export const MENU_SOUNDS = {
  cursor: l('Mover el cursor', 'Move the cursor'), ok: l('Aceptar', 'Confirm'), cancel: l('Cancelar', 'Cancel'), error: l('Acción no permitida', 'Action not allowed'), done: l('Hecho', 'Done'), advance: l('Pasar el diálogo', 'Advance dialogue'),
} as const satisfies Record<string, L>;
export const WORLD_SOUNDS = { door: l('Puerta', 'Door'), switch: l('Interruptor', 'Switch') } as const satisfies Record<string, L>;
export const BATTLE_SOUNDS = {
  hit: l('Golpe', 'Hit'), crit: l('Golpe crítico', 'Critical hit'), heal: l('Curación', 'Healing'), ko: l('Alguien cae', 'Someone falls'), break: l('Ruptura', 'Break'), guard: l('Defender', 'Guard'), charge: l('Cargar un ataque', 'Charging an attack'), whoosh: l('Moverse', 'Movement'), boom: l('Explosión', 'Explosion'),
  summon: l('Llegan refuerzos', 'Reinforcements arrive'), phase: l('El jefe cambia de fase', 'The boss changes phase'), boss: l('Aparece un jefe', 'A boss appears'), level: l('Subir de nivel', 'Level up'), victory: l('Victoria', 'Victory'), defeat: l('Derrota', 'Defeat'), flee: l('Huir', 'Flee'),
} as const satisfies Record<string, L>;
export const SOUND_NAMES: Readonly<Record<string, L>> = { ...MENU_SOUNDS, ...WORLD_SOUNDS, ...BATTLE_SOUNDS };

/** El patrón de un nombre alternativo. `null` si está vacío (calzaría con todo) o mal escrito: no se usa, y el juego sigue. */
export function aliasPattern(re: string): RegExp | null { try { return re ? new RegExp(re, 'i') : null; } catch { return null; } }
