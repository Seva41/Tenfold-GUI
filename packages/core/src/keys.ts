// Las teclas de un juego, con los nombres que usa Phaser (`Phaser.Input.Keyboard.KeyCodes`) y sin importarlo. El número es el
// `keyCode` del navegador: así la tecla que se aprieta es la misma en cualquier teclado. Las pruebas comparan la tabla y las
// de fábrica con las del motor instalado.
import { l, type L } from './fields';

const letters = Object.fromEntries(Array.from({ length: 26 }, (_, i) => { const c = String.fromCharCode(65 + i); return [c, 65 + i]; }));
const digits = Object.fromEntries(['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'].flatMap((n, i) => [[n, 48 + i], [`NUMPAD_${n}`, 96 + i]]));
const functions = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`F${i + 1}`, 112 + i]));
export const KEY_CODES: Readonly<Record<string, number>> = {
  UP: 38, DOWN: 40, LEFT: 37, RIGHT: 39, ENTER: 13, SPACE: 32, ESC: 27, SHIFT: 16, CTRL: 17, ALT: 18, TAB: 9, BACKSPACE: 8, INSERT: 45, DELETE: 46, HOME: 36, END: 35, PAGE_UP: 33, PAGE_DOWN: 34,
  ...letters, ...digits, ...functions, SEMICOLON: 186, PLUS: 187, COMMA: 188, MINUS: 189, PERIOD: 190, FORWARD_SLASH: 191, BACKTICK: 192, OPEN_BRACKET: 219, BACK_SLASH: 220, CLOSED_BRACKET: 221, QUOTES: 222,
};
/** F9 abre la depuración y F5, F11 y F12 son de la ventana: no se pueden elegir. */
const TAKEN: ReadonlySet<string> = new Set(['F5', 'F9', 'F11', 'F12']);
export const keyName = (code: number): string | null => Object.keys(KEY_CODES).find(k => KEY_CODES[k] === code && !TAKEN.has(k)) ?? null;

const NAMES: Readonly<Record<string, L>> = {
  UP: l('↑', '↑'), DOWN: l('↓', '↓'), LEFT: l('←', '←'), RIGHT: l('→', '→'), ENTER: l('Enter', 'Enter'), SPACE: l('Espacio', 'Space'), ESC: l('Esc', 'Esc'), SHIFT: l('Mayús', 'Shift'), CTRL: l('Ctrl', 'Ctrl'), ALT: l('Alt', 'Alt'), TAB: l('Tab', 'Tab'), BACKSPACE: l('Retroceso', 'Backspace'),
  INSERT: l('Insert', 'Insert'), DELETE: l('Supr', 'Delete'), HOME: l('Inicio', 'Home'), END: l('Fin', 'End'), PAGE_UP: l('Re Pág', 'Page Up'), PAGE_DOWN: l('Av Pág', 'Page Down'),
  SEMICOLON: l(';', ';'), PLUS: l('+', '+'), COMMA: l(',', ','), MINUS: l('-', '-'), PERIOD: l('.', '.'), FORWARD_SLASH: l('/', '/'), BACKTICK: l('`', '`'), OPEN_BRACKET: l('[', '['), BACK_SLASH: l('\\', '\\'), CLOSED_BRACKET: l(']', ']'), QUOTES: l('’', '’'),
};
export function keyLabel(name: string): L {
  const n = name.replace(/^NUMPAD_/, ''), i = KEY_CODES[n] - 48, digit = i >= 0 && i <= 9 ? String(i) : n;
  return NAMES[name] ?? (n === name ? l(digit, digit) : l(`Num ${digit}`, `Num ${digit}`));
}

export const ACTIONS = {
  up: { label: l('Arriba', 'Up'), keys: ['UP', 'W'] }, down: { label: l('Abajo', 'Down'), keys: ['DOWN', 'S'] }, left: { label: l('Izquierda', 'Left'), keys: ['LEFT', 'A'] }, right: { label: l('Derecha', 'Right'), keys: ['RIGHT', 'D'] },
  ok: { label: l('Aceptar y hablar', 'Confirm and talk'), keys: ['Z', 'ENTER', 'SPACE'] }, cancel: { label: l('Cancelar y abrir el menú', 'Cancel and open the menu'), keys: ['X', 'ESC'] }, run: { label: l('Correr', 'Run'), keys: ['SHIFT'] },
} as const satisfies Record<string, { label: L; keys: readonly string[] }>;
export type ActionId = keyof typeof ACTIONS;
export const keysOf = (keys: Readonly<Record<string, readonly string[]>>, a: ActionId): readonly string[] => (keys[a]?.length ? keys[a] : ACTIONS[a].keys);
