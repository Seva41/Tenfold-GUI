// Dónde se encuentran el editor abierto y `agent.cjs`: un archivo en los datos de la app que solo existe mientras la conexión
// está encendida, y que solo puede leer el usuario del sistema. Sin Electron.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** `root`: la carpeta del proyecto abierto. */
export interface Live { port: number; key: string; root: string; pid: number }

/** La misma carpeta que elige `main.ts`. */
export function userData(): string {
  if (process.env.TENFOLD_USER_DATA) return process.env.TENFOLD_USER_DATA;
  const home = os.homedir(), base = process.platform === 'darwin' ? path.join(home, 'Library/Application Support') : process.platform === 'win32' ? process.env.APPDATA ?? path.join(home, 'AppData/Roaming') : process.env.XDG_CONFIG_HOME ?? path.join(home, '.config');
  return path.join(base, 'Tenfold');
}
export const liveFile = (data: string) => path.join(data, 'agent-live.json');
export function readLive(data: string): Live | null {
  try {
    const v = JSON.parse(fs.readFileSync(liveFile(data), 'utf8')) as Live;
    if (!Number.isInteger(v.port) || typeof v.key !== 'string' || typeof v.root !== 'string' || !Number.isInteger(v.pid)) return null;
    // Si el editor se cerró de golpe, en ese puerto puede haber otro programa: no se le manda la clave.
    process.kill(v.pid, 0);
    return v;
  } catch { return null; }
}

/** Las guías que un agente puede consultar, por carpeta: `engine/battle.md`, `studio/plugins.md`. */
export function readGuides(dirs: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, dir] of Object.entries(dirs)) {
    let files: string[];
    try { files = fs.readdirSync(dir).filter(f => f.endsWith('.md')); } catch { continue; }
    for (const f of files) out[`${name}/${f}`] = fs.readFileSync(path.join(dir, f), 'utf8');
  }
  return out;
}
