// La carpeta de un proyecto en el disco. Todo lo que el editor lee o escribe pasa por aquí, y nada sale de esa carpeta: ni
// con `..`, ni con una ruta absoluta, ni siguiendo un enlace que apunte afuera. Sin Electron, para poder probarlo solo.
import { isProjectFile, MANIFEST_FILE, type Files } from '@tenfold-studio/core';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const posix = (p: string) => p.split(path.sep).join('/');
const missing = (e: unknown) => (e as NodeJS.ErrnoException).code === 'ENOENT';
const readText = (file: string): string | undefined => { try { return fs.readFileSync(file, 'utf8'); } catch (e) { if (missing(e)) return undefined; throw e; } };

export interface SaveRequest { write: Files; remove: string[]; /** Escribe aunque alguien haya cambiado los archivos. */ force?: boolean }
/** `conflicts`: archivos que cambiaron por fuera desde la última lectura; si hay, no se escribió nada. */
export interface SaveResult { ok: boolean; conflicts: string[] }

export class ProjectFolder {
  readonly root: string;
  /** Lo último que se leyó o escribió de cada archivo: sirve para notar los cambios de afuera. */
  private known: Files = {};

  constructor(root: string) { this.root = fs.realpathSync(root); }

  /** La ruta real de un archivo de la carpeta, o `null` si se sale de ella. */
  resolve(rel: string): string | null {
    if (!rel || rel.includes('\0') || rel.includes('\\') || path.isAbsolute(rel) || rel.split('/').some(s => s === '..' || s === '.' || s === '')) return null;
    const file = path.join(this.root, ...rel.split('/'));
    // El primer tramo que ya existe no puede ser un enlace hacia afuera.
    for (let at = file; ; at = path.dirname(at)) {
      let real: string;
      try { real = fs.realpathSync(at); } catch (e) {
        if (!missing(e)) return null;
        // Un enlace roto tampoco sirve: al escribir se crearía el archivo del otro lado.
        if (fs.lstatSync(at, { throwIfNoEntry: false })) return null;
        continue;
      }
      return real === this.root || real.startsWith(this.root + path.sep) ? file : null;
    }
  }

  list(dir: string): string[] {
    const base = this.resolve(dir);
    if (!base || !fs.existsSync(base)) return [];
    return fs.readdirSync(base, { recursive: true, withFileTypes: true }).filter(e => e.isFile() && !e.name.startsWith('.')).map(e => `${dir}/${posix(path.relative(base, path.join(e.parentPath, e.name)))}`);
  }

  private scan(): Files {
    const out: Files = {};
    for (const rel of [MANIFEST_FILE, ...['data', 'maps', 'plugins'].flatMap(d => this.list(d))]) {
      const file = isProjectFile(rel) ? this.resolve(rel) : null, text = file ? readText(file) : undefined;
      if (text !== undefined) out[rel] = text;
    }
    return out;
  }
  read(): Files { this.known = this.scan(); return { ...this.known }; }
  /** Los archivos de `assets/`, sin esa parte de la ruta. */
  assets(): string[] { return this.list('assets').map(f => f.slice('assets/'.length)).sort(); }

  /** Copia un archivo a `assets/<dir>`. Si ya está el mismo, se usa ese; si hay otro con su nombre, no lo pisa. Devuelve su ruta en `assets/`. */
  addAsset(dir: string, name: string, bytes: Uint8Array): string {
    const ext = path.extname(name).toLowerCase(), base = path.basename(name, path.extname(name)).normalize('NFC').replace(/[^\p{L}\p{N} ._-]+/gu, '-').replace(/^[ .]+|[ .]+$/g, '') || 'archivo', safe = /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base) ? `${base}_` : base;
    for (let n = 1; ; n++) {
      const rel = `${dir}/${safe}${n === 1 ? '' : `-${n}`}${ext}`, file = this.resolve(`assets/${rel}`);
      if (!file) throw new Error(`No se puede guardar «${name}» en el proyecto`);
      if (!fs.existsSync(file)) { writeAtomic(file, bytes); return rel; }
      if (Buffer.compare(fs.readFileSync(file), bytes) === 0) return rel;
    }
  }

  /** Escribe un archivo de `plugins/` y lo recuerda, para no tomarlo por un cambio de afuera. */
  write(rel: string, text: string) {
    const file = rel.startsWith('plugins/') ? this.resolve(rel) : null;
    if (!file) throw new Error(`No es un archivo de un plugin: ${rel}`);
    writeAtomic(file, text);
    if (isProjectFile(rel)) this.known[rel] = text;
  }
  /** Olvida un plugin que ya no está en la carpeta. */
  forget(dir: string) { for (const f of Object.keys(this.known)) if (f.startsWith(`${dir}/`)) delete this.known[f]; }
  /**
   * Escribe la canción que dibujó el compositor. `own`: su archivo anterior, que se reemplaza; sin él va en uno nuevo, sin pisar
   * el de otra pista ni uno importado. Devuelve su ruta en `assets/`.
   */
  writeSong(name: string, bytes: Uint8Array, own: string | null = null): string {
    if (!/^[\p{L}\p{N}_ -]{1,80}$/u.test(name)) throw new Error(`No se puede guardar la canción «${name}»`);
    const file = own && /^music\/[^/]+\.ogg$/i.test(own) ? this.resolve(`assets/${own}`) : null;
    if (!own || !file) return this.addAsset('music', `${name}.ogg`, bytes);
    writeAtomic(file, bytes);
    return own;
  }

  /** Los archivos del proyecto que hoy dicen otra cosa que la última vez. */
  changedOutside(): string[] {
    const now = this.scan();
    return [...new Set([...Object.keys(now), ...Object.keys(this.known)])].filter(f => now[f] !== this.known[f]).sort();
  }

  save({ write, remove, force }: SaveRequest): SaveResult {
    const files = [...Object.keys(write), ...remove];
    for (const f of files) if (!isProjectFile(f) || !this.resolve(f)) throw new Error(`No es un archivo del proyecto: ${f}`);
    const conflicts = files.filter(f => readText(this.resolve(f)!) !== this.known[f]);
    if (conflicts.length && !force) return { ok: false, conflicts };
    for (const [rel, text] of Object.entries(write)) { writeAtomic(this.resolve(rel)!, text); this.known[rel] = text; }
    for (const rel of remove) { fs.rmSync(this.resolve(rel)!, { force: true }); delete this.known[rel]; }
    return { ok: true, conflicts: [] };
  }
}

/** Escribe en un archivo al lado y lo cambia de nombre: un corte de luz deja el anterior o el nuevo, nunca uno a medias. */
export function writeAtomic(file: string, text: string | Uint8Array) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // `wx`: si ya hay algo con ese nombre (un enlace puesto ahí a propósito, por ejemplo), falla en vez de seguirlo.
  const tmp = `${file}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    const fd = fs.openSync(tmp, 'wx');
    // Al disco antes del cambio de nombre: si no, tras un corte de luz puede quedar el nombre nuevo con el archivo vacío.
    try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
  } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}

/** Crea la carpeta de un proyecto nuevo dentro de `parent`. Si el nombre está ocupado, prueba con -2, -3… */
export function createFolder(parent: string, name: string): string {
  for (let n = 1; n < 1000; n++) {
    const dir = path.join(parent, n === 1 ? name : `${name}-${n}`);
    try { fs.mkdirSync(dir); return dir; } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; }
  }
  throw new Error(`No se pudo crear la carpeta «${name}»`);
}

/** Lee un JSON propio del editor (recientes, recuperación); si falta o está roto, el valor por defecto. */
export function readJson<T>(file: string, or: T): T { try { return JSON.parse(fs.readFileSync(file, 'utf8')) as T; } catch { return or; } }
