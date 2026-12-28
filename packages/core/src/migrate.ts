// Sube un proyecto guardado con un formato anterior al de hoy. Cada paso recibe los archivos ya leídos y los deja en el
// formato siguiente; no se borra ninguno, para que un proyecto viejo siempre se pueda abrir.
import { FORMAT_VERSION } from './project';

/** Un proyecto recién leído, sin revisar. */
export interface RawProject {
  manifest: Record<string, unknown>;
  data: Record<string, unknown>;
  maps: Record<string, { tiled: unknown; meta: unknown; events: unknown }>;
}

/** `STEPS[n]` lleva del formato `n` al `n + 1`. */
const STEPS: Record<number, (p: RawProject) => void> = {};

export function migrate(p: RawProject, steps = STEPS, target = FORMAT_VERSION): void {
  const from = typeof p.manifest.formatVersion === 'number' ? p.manifest.formatVersion : 1;
  for (let v = from; v < target; v++) steps[v]?.(p);
  p.manifest.formatVersion = target;
}
