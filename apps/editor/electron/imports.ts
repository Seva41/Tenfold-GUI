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

export function importTiledFiles(folder: ProjectFolder, files: readonly string[]): ImportedMap[] {
  return files.filter(f => !/\.(meta|events)\.json$/i.test(f)).map(file => {
    const base = file.replace(/\.[^.]+$/, ''), beside = (ext: string): unknown => { try { return JSON.parse(fs.readFileSync(base + ext, 'utf8')); } catch { return undefined; } };
    const near = (source: string, from?: string) => path.resolve(path.dirname(file), from ? path.dirname(from.replaceAll('\\', '/')) : '.', source.replaceAll('\\', '/'));
    const gone = (source: string): never => { throw new TiledError(l(`Falta «${source}», que usa ${path.basename(file)}`, `“${source}”, used by ${path.basename(file)}, is missing`)); };
    return importTiled(readTiled(readFile(file).toString('utf8')), path.basename(base), {
      tileset: source => { const f = near(source); return fs.existsSync(f) && /\.(tsx|tsj|json|xml)$/i.test(f) ? readTiled(readFile(f).toString('utf8')) : gone(source); },
      image: (source, from) => { const f = near(source, from); return fs.existsSync(f) && isKind(f, IMAGES) ? folder.addAsset('tiles', path.basename(f), readFile(f)) : gone(source); },
      inflate: (bytes, how) => (how === 'zlib' ? zlib.inflateSync : zlib.gunzipSync)(bytes, { maxOutputLength: MAX }),
    }, { meta: beside('.meta.json'), events: beside('.events.json') });
  });
}
