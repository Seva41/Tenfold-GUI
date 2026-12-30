// Lo que un juego exportado necesita saber de su proyecto: cómo se llaman sus archivos, su versión en números y su
// identificador en cada sistema. Sin disco, para poder probarlo solo.
import type { Manifest } from './project';

export const EXPORT_TARGETS = ['web', 'windows', 'mac-arm64', 'mac-intel'] as const;
export type ExportTarget = (typeof EXPORT_TARGETS)[number];

/** Nombres que Windows se guarda para sí, con o sin extensión. */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;
/** El nombre del juego como nombre de archivo en macOS y en Windows. */
export function fileName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const s = name.normalize('NFC').replace(/\s*[:/\\|]\s*/g, ' - ').replace(/[<>"?*\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e]/g, '').replace(/\s+/g, ' ').slice(0, 60).replace(/^[ .-]+|[ .-]+$/g, '');
  return !s ? 'Game' : RESERVED.test(s) ? `${s} game` : s;
}
/** Los sistemas piden tres números: `0.8` → `0.8.0`, `v2 beta` → `2.0.0`. */
export function numericVersion(version: string): string {
  const n = (version.match(/\d+/g) ?? []).slice(0, 3).map(x => Math.min(65535, Number(x)));
  while (n.length < 3) n.push(0);
  return n.some(Boolean) ? n.join('.') : '1.0.0';
}
/** Si `a` es una versión posterior a `b` (`0.10.0` es posterior a `0.9.2`). */
export function laterVersion(a: string, b: string): boolean {
  const [x, y] = [a, b].map(v => v.split(/[-+]/)[0].split('.').map(n => Number(n) || 0));
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}
/** Identificador de la app en macOS. Sale del id del proyecto, que no cambia aunque cambie el nombre. */
export const bundleId = (id: string): string => `games.tenfold.${id.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'game'}`;
/** La carpeta de datos del juego, donde quedan las partidas: por id, para que cambiar el nombre no las pierda. */
export const dataFolder = (id: string): string => bundleId(id).slice('games.tenfold.'.length);

/** La ventana al restaurarla: el tamaño del juego, por enteros, hasta que sea cómoda. */
export function windowSize({ width, height }: Pick<Manifest['screen'], 'width' | 'height'>): { width: number; height: number } {
  const k = Math.max(1, Math.ceil(960 / width));
  return { width: width * k, height: height * k };
}

const escape = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const langOf = (m: { language: unknown }): keyof typeof DESKTOP_TEXT => (m.language === 'es' ? 'es' : 'en');
/** Los avisos de la app de escritorio en el idioma del juego. */
export const desktopText = (m: Pick<Manifest, 'language'>) => DESKTOP_TEXT[langOf(m)];
/** La página del reproductor con el nombre, el idioma y el ícono del juego. */
export const gamePage = (html: string, m: Pick<Manifest, 'name' | 'language'>): string => html
  .replace(/<html[^>]*>/, () => `<html lang="${langOf(m)}">`)
  .replace(/<title>[^<]*<\/title>/, () => `<title>${escape(m.name)}</title>\n    <link rel="icon" href="./icon.png" />`);

/** Los archivos de `assets/` que un juego nombra en algún lado: por su ruta entera. */
export function usedAssets(assets: readonly string[], project: unknown): string[] {
  const named = new Set<string>(), look = (v: unknown) => { if (typeof v === 'string') named.add(v); else if (v && typeof v === 'object') for (const x of Object.values(v)) look(x); };
  look(project);
  return assets.filter(a => named.has(a));
}

/** Los avisos del sistema de la app de escritorio, en sus dos idiomas. */
export const DESKTOP_TEXT = {
  es: { leave: 'Salir sin guardar', cancel: 'Cancelar', crashed: 'El juego se cerró de improviso', crashedDetail: 'Tus partidas guardadas están a salvo. Se perdió lo que avanzaste desde la última.', reopen: 'Abrir de nuevo', quit: 'Salir', frozen: 'El juego no responde', frozenDetail: 'Si sales ahora, se perderá lo que avanzaste desde la última partida guardada.', wait: 'Esperar' },
  en: { leave: 'Quit without saving', cancel: 'Cancel', crashed: 'The game closed unexpectedly', crashedDetail: 'Your saved games are safe. Progress since the last save was lost.', reopen: 'Open again', quit: 'Quit', frozen: 'The game is not responding', frozenDetail: 'If you quit now, progress since the last save will be lost.', wait: 'Wait' },
} as const;
