// Los archivos de la app que quedan sueltos en el disco (el reproductor, la plantilla de escritorio y el proceso que exporta).
// Electron solo cuida lo que va en el `.asar`: al compilar, `build.ts` deja ahí adentro la huella de cada uno, y la app los
// compara antes de jugar o exportar.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface OwnFolders { player: string; desktop: string; worker: string }
const digest = (file: string) => { try { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); } catch { return ''; } };

/** `player/…`, `desktop/…` o `worker` → dónde está ese archivo. */
const place = (o: OwnFolders, name: string) => (name === 'worker' ? o.worker : path.join(name.startsWith('player/') ? o.player : o.desktop, name.slice(name.indexOf('/') + 1)));

export function hashOwn(o: OwnFolders): Record<string, string> {
  const player = fs.readdirSync(o.player, { recursive: true, encoding: 'utf8' }).filter(f => fs.statSync(path.join(o.player, f)).isFile()).map(f => `player/${f.split(path.sep).join('/')}`);
  return Object.fromEntries([...player.sort(), 'desktop/main.cjs', 'desktop/preload.cjs', 'worker'].map(name => {
    const hash = digest(place(o, name));
    if (!hash) throw new Error(`Falta ${place(o, name)}`);
    return [name, hash];
  }));
}
/** Los que cambiaron o faltan. */
export const changedOwn = (o: OwnFolders, hashes: Readonly<Record<string, string>>): string[] => Object.keys(hashes).filter(name => digest(place(o, name)) !== hashes[name]);
