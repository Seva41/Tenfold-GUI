// Las teclas del juego: las de fábrica con los cambios del proyecto (`options.keys`), en el mapa y en los menús. El mando
// llega como Enter, Escape y flechas, así que esas valen siempre aunque el proyecto elija otras.
import Phaser from 'phaser';
import { DEFAULT_ACTIONS, type DefaultAction } from 'tenfold-engine/input/actions';
import { MENU_KEYS, type MenuKey } from 'tenfold-engine/ui/keys';
import { session } from './session';

const K = Phaser.Input.Keyboard.KeyCodes as unknown as Record<string, number>;
const PAD: Partial<Record<DefaultAction, string>> = { up: 'UP', down: 'DOWN', left: 'LEFT', right: 'RIGHT', ok: 'ENTER', cancel: 'ESC' };
/** Las teclas que eligió el proyecto para una acción, o null si usa las de fábrica. */
function chosen(action: DefaultAction): string[] | null {
  const names = (session().project.data.options.keys[action] ?? []).filter(n => K[n] !== undefined), pad = PAD[action];
  return names.length ? [...new Set([...names, ...(pad ? [pad] : [])])] : null;
}

/** Teclas del mapa, más F9 para la depuración. */
export function mapActions(): Record<DefaultAction | 'debug', number[]> {
  const out: Record<string, number[]> = { ...DEFAULT_ACTIONS, debug: [K.F9] };
  for (const a of Object.keys(DEFAULT_ACTIONS) as DefaultAction[]) { const names = chosen(a); if (names) out[a] = names.map(n => K[n]); }
  return out as Record<DefaultAction | 'debug', number[]>;
}

const NAMED: Record<string, string> = {
  UP: 'ArrowUp', DOWN: 'ArrowDown', LEFT: 'ArrowLeft', RIGHT: 'ArrowRight', ENTER: 'Enter', ESC: 'Escape', SPACE: ' ', TAB: 'Tab', BACKSPACE: 'Backspace', DELETE: 'Delete', INSERT: 'Insert', HOME: 'Home', END: 'End', PAGE_UP: 'PageUp', PAGE_DOWN: 'PageDown',
  SHIFT: 'Shift', CTRL: 'Control', ALT: 'Alt', COMMA: ',', PERIOD: '.', MINUS: '-', PLUS: '+', SEMICOLON: ';', FORWARD_SLASH: '/', BACK_SLASH: '\\', OPEN_BRACKET: '[', CLOSED_BRACKET: ']', QUOTES: "'", BACKTICK: '`',
  ZERO: '0', ONE: '1', TWO: '2', THREE: '3', FOUR: '4', FIVE: '5', SIX: '6', SEVEN: '7', EIGHT: '8', NINE: '9',
};
const eventKeys = (name: string): string[] => {
  if (NAMED[name]) return [NAMED[name]];
  if (/^[A-Z]$/.test(name)) return [name, name.toLowerCase()];
  if (/^F\d+$/.test(name)) return [name];
  const n = /^NUMPAD_(\w+)$/.exec(name)?.[1];
  return n ? [NAMED[n] ?? n] : [];
};
/** Teclas de los menús (por `KeyboardEvent.key`): las acciones que el proyecto cambió dejan de responder a las de fábrica. */
export function menuKeys(): Readonly<Record<string, MenuKey>> {
  const own = (['ok', 'cancel', 'up', 'down', 'left', 'right'] as const).map(a => [a, chosen(a)] as const).filter((x): x is readonly [MenuKey, string[]] => !!x[1]);
  if (!own.length) return MENU_KEYS;
  const changed = new Set(own.map(([a]) => a)), out: Record<string, MenuKey> = Object.fromEntries(Object.entries(MENU_KEYS).filter(([, a]) => !changed.has(a)));
  for (const [a, names] of own) for (const k of names.flatMap(eventKeys)) out[k] = a;
  return out;
}
