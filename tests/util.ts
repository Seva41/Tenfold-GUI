import fs from 'node:fs';
import path from 'node:path';
import { isProjectFile, parse, type Files } from '@tenfold-studio/core';

export const root = path.resolve(import.meta.dirname, '..');
export const TEMPLATE = path.join(root, 'templates/village');
/** Los archivos de texto de una carpeta de proyecto. */
export function readFiles(dir: string): Files {
  const out: Files = {};
  for (const f of fs.readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    const p = f.split(path.sep).join('/');
    if (isProjectFile(p)) out[p] = fs.readFileSync(path.join(dir, f), 'utf8');
  }
  return out;
}
export const assetsOf = (dir: string) => new Set(fs.readdirSync(path.join(dir, 'assets'), { recursive: true, encoding: 'utf8' }).map(f => f.split(path.sep).join('/')));
export const village = () => parse(readFiles(TEMPLATE));
