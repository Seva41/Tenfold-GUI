// Traer archivos de afuera al proyecto: se copian a `assets/` y desde ahí se usan. Los elige la persona en una ventana del
// sistema; un mapa de Tiled puede nombrar además su tileset y su imagen, que se buscan al lado. Sin Electron, para probarlo.
import { importTiled, readTiled, TiledError, l, type ImportedMap } from '@tenfold-studio/core';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { ProjectFolder } from './project-fs';

export const IMAGES = ['png', 'jpg', 'jpeg', 'webp', 'gif'], AUDIO = ['ogg', 'mp3', 'm4a', 'wav'];
const isKind = (file: string, kinds: readonly string[]) => kinds.includes(path.extname(file).slice(1).toLowerCase());
/** Más que esto no es un tileset ni una canción. */
const MAX = 200 * 1024 * 1024;
const readFile = (file: string) => { if (fs.statSync(file).size > MAX) throw new Error(`Es demasiado grande: ${path.basename(file)}`); return fs.readFileSync(file); };

export function importFiles(folder: ProjectFolder, files: readonly string[], kind: 'image' | 'audio', to: string): string[] {
  return files.filter(f => isKind(f, kind === 'image' ? IMAGES : AUDIO)).map(f => folder.addAsset(to, path.basename(f), readFile(f)));
}

/** Una dirección de red (`//equipo/…`): pedirla entregaría las credenciales de Windows a quien hizo el mapa. */
const REMOTE = /^\/\/|^[a-z][a-z0-9+.-]+:\/\//i;

/** `allow`: un mapa nombra un archivo que está fuera de su carpeta. Pregunta si se puede leer; se llama una vez por carpeta. */
export function importTiledFiles(folder: ProjectFolder, files: readonly string[], allow: (file: string, map: string) => boolean = () => false): ImportedMap[] {
  const allowed = new Set<string>();
  return files.filter(f => !/\.(meta|events)\.json$/i.test(f)).map(file => {
    const base = file.replace(/\.[^.]+$/, ''), beside = (ext: string): unknown => { try { return JSON.parse(fs.readFileSync(base + ext, 'utf8')); } catch { return undefined; } };
    const near = (source: string, from?: string): string => {
      const slash = (s: string) => s.replaceAll('\\', '/');
      if (REMOTE.test(slash(source))) throw new TiledError(l(`${path.basename(file)} usa «${source}», que está en otro equipo. Cópialo junto al mapa.`, `${path.basename(file)} uses “${source}”, which is on another computer. Copy it next to the map.`));
      const home = path.dirname(file), f = path.resolve(home, from ? path.dirname(slash(from)) : '.', slash(source));
      if (!fs.existsSync(f)) return f;
      // La carpeta de verdad: un enlace al lado del mapa también puede llevar afuera.
      const real = fs.realpathSync(f), dir = path.dirname(real);
      if (!real.startsWith(fs.realpathSync(home) + path.sep) && !allowed.has(dir)) {
        if (!allow(real, path.basename(file))) throw new TiledError(l(`${path.basename(file)} usa «${source}», que está fuera de su carpeta.`, `${path.basename(file)} uses “${source}”, which is outside its folder.`));
        allowed.add(dir);
      }
      return f;
    };
    const gone = (source: string): never => { throw new TiledError(l(`Falta «${source}», que usa ${path.basename(file)}`, `“${source}”, used by ${path.basename(file)}, is missing`)); };
    return importTiled(readTiled(readFile(file).toString('utf8')), path.basename(base), {
      tileset: source => { const f = near(source); return fs.existsSync(f) && /\.(tsx|tsj|json|xml)$/i.test(f) ? readTiled(readFile(f).toString('utf8')) : gone(source); },
      image: (source, from) => { const f = near(source, from); return fs.existsSync(f) && isKind(f, IMAGES) ? folder.addAsset('tiles', path.basename(f), readFile(f)) : gone(source); },
      inflate: (bytes, how) => (how === 'zlib' ? zlib.inflateSync : zlib.gunzipSync)(bytes, { maxOutputLength: MAX }),
    }, { meta: beside('.meta.json'), events: beside('.events.json') });
  });
}
