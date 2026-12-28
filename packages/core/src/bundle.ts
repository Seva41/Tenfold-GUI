// Lo que recibe el reproductor: el proyecto entero en un solo archivo. El editor lo arma con lo que hay en pantalla (aunque
// no esté guardado) y la exportación lo escribe junto al juego.
import type { Project, StartPoint } from './project';
import type { Trial } from './trial';

export interface Bundle {
  project: Project;
  /** Dónde empezar, sin pasar por el título («Jugar desde aquí»). */
  from?: StartPoint;
  /** Solo este combate, sin mapa («Probar el combate»). */
  trial?: Trial;
  /** Se juega desde el editor: enciende el menú de depuración. */
  dev?: boolean;
}
export const BUNDLE_FILE = 'bundle.json';

/** Las notas son para quien hace el juego: no salen de aquí. */
export const makeBundle = (project: Project, o: Omit<Bundle, 'project'> = {}): string => JSON.stringify({ project, ...o } satisfies Bundle, (k, v: unknown) =>
  (Array.isArray(v) && k !== 'data' && v.some(c => (c as { t?: string } | null)?.t === 'note') ? v.filter(c => (c as { t?: string } | null)?.t !== 'note') : v));
