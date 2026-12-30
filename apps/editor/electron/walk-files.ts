// Los archivos de una carpeta y de las que tiene adentro. A las de `SKIP` no se entra: un plugin con dependencias instaladas
// trae miles de archivos que el editor no usa, y se recorrerían en cada cambio. Los enlaces a otra carpeta tampoco se siguen.
import fs from 'node:fs';
import path from 'node:path';

const SKIP = new Set(['node_modules', '.git']);
/** Si una ruta relativa pasa por una carpeta de esas. */
export const skipped = (rel: string) => rel.split(/[\\/]/).some(s => SKIP.has(s));

/** Rutas relativas a `dir`, con `/`. */
export function walkFiles(dir: string): string[] {
  const out: string[] = [];
  const enter = (at: string, base: string) => {
    for (const e of fs.readdirSync(at, { withFileTypes: true })) {
      if (e.isDirectory()) { if (!SKIP.has(e.name)) enter(path.join(at, e.name), `${base}${e.name}/`); } else if (e.isFile()) out.push(base + e.name);
    }
  };
  enter(dir, '');
  return out;
}
