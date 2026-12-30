// Lo que recibe el reproductor: el proyecto entero en un solo archivo. El editor lo arma con lo que hay en pantalla (aunque
// no esté guardado) y la exportación lo escribe junto al juego.
import type { Project, StartPoint } from './project';
import type { Trial } from './trial';

/** Una sola pantalla del juego, para verla al lado del formulario que la cambia. */
export type Preview =
  | { kind: 'title' } | { kind: 'dialogue'; text?: string; who?: string } | { kind: 'choice' } | { kind: 'menu'; id: 'main' | 'items' | 'equip' | 'formation' | 'bestiary' | 'options' | 'travel' | 'shop' | 'save' }
  | { kind: 'splash'; index: number } | { kind: 'credits' } | { kind: 'tutorial'; id: string } | { kind: 'zone' } | { kind: 'cutaway'; id: string } | { kind: 'map'; map: number };

/** Cómo empieza una partida de prueba, además de dónde. */
export interface Setup { flags?: Record<string, boolean>; vars?: Record<string, number>; items?: Record<string, number>; join?: string[]; gold?: number; level?: number }

export interface Bundle {
  project: Project;
  /** Dónde empezar, sin pasar por el título («Jugar desde aquí»). */
  from?: StartPoint;
  /** Solo este combate, sin mapa («Probar el combate»). */
  trial?: Trial;
  /** Lo que ya pasó en la partida cuando empieza. */
  setup?: Setup;
  /** Solo esta pantalla, en bucle y sin sonido. Los plugins no se cargan. */
  preview?: Preview;
  /** Se juega desde el editor: enciende el menú de depuración. */
  dev?: boolean;
  /** Reservado: nadie lo escribe todavía (license.ts). Va aquí y no en el proyecto, que se comparte. */
  license?: string;
}
export const BUNDLE_FILE = 'bundle.json';

/** Las notas son para quien hace el juego: no salen de aquí. Las canciones tampoco: lo que suena es su archivo. */
export const makeBundle = (project: Project, o: Omit<Bundle, 'project'> = {}): string => JSON.stringify({ project: { ...project, data: { ...project.data, audio: { ...project.data.audio, songs: {} } } }, ...o } satisfies Bundle, (k, v: unknown) =>
  (Array.isArray(v) && k !== 'data' && v.some(c => (c as { t?: string } | null)?.t === 'note') ? v.filter(c => (c as { t?: string } | null)?.t !== 'note') : v));
