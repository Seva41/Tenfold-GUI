// Las copias de lo que no se guardó. Cada vez que se abre un proyecto se escribe en una copia propia: la que quedó de antes no
// se toca hasta que la persona la recupera o la descarta. Van en la carpeta de datos del editor, no en el proyecto. Sin
// Electron, para poder probarlo solo.
import type { Files } from '@tenfold-studio/core';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { readJson, writeAtomic } from './project-fs';

export interface Copy { /** Cuál es, para recuperarla o descartarla. */ id: string; at: number; files: Files }

export class Recovery {
  /** La copia de esta vez. */
  private readonly own: string;
  private readonly name: RegExp;
  constructor(private readonly dir: string, root: string) {
    const hash = crypto.createHash('sha256').update(root).digest('hex').slice(0, 20);
    this.own = `${hash}.${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}.json`;
    this.name = new RegExp(`^${hash}(\\.[a-z0-9]+)?\\.json$`);
  }

  write(files: Files) { writeAtomic(path.join(this.dir, this.own), JSON.stringify({ at: Date.now(), files })); }
  /** Lo de esta vez ya está guardado, o se decidió perderlo. */
  clear() { fs.rmSync(path.join(this.dir, this.own), { force: true }); }

  /** La más nueva de las que quedaron de otras veces, o `null`. Una rota no se ofrece ni se borra. */
  pending(): Copy | null {
    let names: string[];
    try { names = fs.readdirSync(this.dir); } catch { return null; }
    return names.filter(n => n !== this.own && this.name.test(n)).flatMap((id): Copy[] => {
      const c = readJson<Partial<Copy> | null>(path.join(this.dir, id), null);
      return c && typeof c.at === 'number' && c.files && typeof c.files === 'object' ? [{ id, at: c.at, files: c.files }] : [];
    }).sort((a, b) => b.at - a.at)[0] ?? null;
  }
  /** Borra una de las que quedaron de otras veces y devuelve la que sigue. */
  drop(id: string): Copy | null {
    if (id !== this.own && this.name.test(id)) fs.rmSync(path.join(this.dir, id), { force: true });
    return this.pending();
  }
}
