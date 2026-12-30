// Los plugins de un proyecto en el disco: leerlos, crearlos y compilarlos. Compilar no corre nada: el código sale de aquí
// como texto y solo se ejecuta en la ventana del juego. Un plugin puede importar sus propios archivos, Phaser y el motor;
// todo lo demás (el disco, otra carpeta, un paquete de npm) se rechaza con un mensaje que dice qué línea es.
import { PLUGIN_ID, PLUGIN_TYPES_FILE, type PluginManifest } from '@tenfold-studio/core';
import { build, type BuildFailure, type Plugin } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import type { ProjectFolder } from './project-fs';

/** El idioma de los mensajes: lo pone el proceso principal. */
export const words = { t: (es: string, _en: string): string => es };

declare const __PLUGIN_TYPES__: string;
const TYPES = typeof __PLUGIN_TYPES__ === 'string' ? __PLUGIN_TYPES__ : '';
/** Lo que se edita como texto. Lo demás que haya en la carpeta no se toca. */
const TEXT = /\.(ts|js|json|md|txt)$/i, MAX = 1024 * 1024;

const rootOf = (id: string) => { if (!PLUGIN_ID.test(id)) throw new Error(words.t(`Nombre de plugin no válido: ${id}`, `Invalid plugin name: ${id}`)); return `plugins/${id}`; };
function at(folder: ProjectFolder, id: string, file: string): string {
  const real = TEXT.test(file) ? folder.resolve(`${rootOf(id)}/${file}`) : null;
  if (!real) throw new Error(words.t(`Archivo no válido: ${file}`, `Invalid file: ${file}`));
  return real;
}

export function pluginFiles(folder: ProjectFolder, id: string): Record<string, string> {
  const base = `${rootOf(id)}/`, out: Record<string, string> = {};
  for (const rel of folder.list(rootOf(id))) {
    const file = TEXT.test(rel) && !rel.includes('/node_modules/') ? folder.resolve(rel) : null;
    if (file && fs.statSync(file).size <= MAX) out[rel.slice(base.length)] = fs.readFileSync(file, 'utf8');
  }
  return out;
}
export function writePlugin(folder: ProjectFolder, id: string, file: string, text: string) {
  at(folder, id, file);
  if (file === 'plugin.json') { const v = JSON.parse(text) as unknown; if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(words.t('plugin.json tiene que ser un objeto', 'plugin.json must be an object')); }
  folder.write(`${rootOf(id)}/${file}`, text);
}
export function createPlugin(folder: ProjectFolder, id: string, files: Record<string, string>) {
  if (folder.list(rootOf(id)).length) throw new Error(words.t(`Ya hay un plugin en «${id}»`, `There’s already a plugin in “${id}”`));
  for (const [file, text] of Object.entries(files)) writePlugin(folder, id, file, text);
  writeTypes(folder);
}
/** Trae un plugin de otra carpeta: solo sus archivos de texto. */
export function importPlugin(folder: ProjectFolder, from: string): string {
  const json = path.join(from, 'plugin.json');
  if (!fs.existsSync(json)) throw new Error(words.t('Esa carpeta no tiene un plugin.json', 'That folder has no plugin.json'));
  const id = path.basename(from).toLowerCase(), files: Record<string, string> = {};
  for (const e of fs.readdirSync(from, { recursive: true, withFileTypes: true })) {
    const file = path.join(e.parentPath, e.name), rel = path.relative(from, file).split(path.sep).join('/');
    if (e.isFile() && TEXT.test(e.name) && !/(^|\/)(node_modules|\.[^/]*)\//.test(rel) && fs.statSync(file).size <= MAX) files[rel] = fs.readFileSync(file, 'utf8');
  }
  createPlugin(folder, id, files);
  return id;
}
/** Los tipos de la API, para el editor de código de cada quien. */
export function writeTypes(folder: ProjectFolder) {
  const file = folder.resolve(PLUGIN_TYPES_FILE);
  if (file && TYPES && (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== TYPES)) folder.write(PLUGIN_TYPES_FILE, TYPES);
}

const SHARED = /^(phaser|tenfold-engine\/[a-z0-9/_-]+)$/;
const EXTENSIONS = ['', '.ts', '.js', '.json', '/index.ts', '/index.js'];
function confined(folder: ProjectFolder, id: string, used: Set<string>): Plugin {
  const base = rootOf(id);
  return {
    name: 'tenfold-plugin',
    setup(b) {
      b.onResolve({ filter: /.*/ }, a => {
        if (SHARED.test(a.path)) { used.add(a.path); return { path: a.path, namespace: 'shared' }; }
        if (a.kind !== 'entry-point' && !a.path.startsWith('.')) return { errors: [{ text: words.t(`No se puede importar «${a.path}»: solo los archivos del plugin, «phaser» y «tenfold-engine/…»`, `Can’t import “${a.path}”: only the plugin’s own files, “phaser” and “tenfold-engine/…”`) }] };
        const want = path.posix.normalize(a.kind === 'entry-point' ? `${base}/${a.path}` : path.posix.join(path.posix.dirname(a.importer), a.path));
        for (const ext of EXTENSIONS) { const rel = want + ext, file = rel.startsWith(`${base}/`) && TEXT.test(rel) ? folder.resolve(rel) : null; if (file && fs.existsSync(file) && fs.statSync(file).isFile()) return { path: rel, namespace: 'plugin' }; }
        return { errors: [{ text: words.t(`No existe «${a.path}» en la carpeta del plugin`, `“${a.path}” doesn’t exist in the plugin’s folder`) }] };
      });
      b.onLoad({ filter: /.*/, namespace: 'shared' }, a => ({ contents: `module.exports = globalThis.tenfoldModules[${JSON.stringify(a.path)}];`, loader: 'js' }));
      b.onLoad({ filter: /.*/, namespace: 'plugin' }, a => ({ contents: fs.readFileSync(folder.resolve(a.path)!, 'utf8'), loader: a.path.endsWith('.json') ? 'json' : a.path.endsWith('.ts') ? 'ts' : 'js' }));
    },
  };
}

export interface Compiled { code: string; errors: string[] }
/** `release`: para un juego exportado, compacto y sin el código original adentro. */
export async function compilePlugin(folder: ProjectFolder, m: Pick<PluginManifest, 'id' | 'main'>, release = false): Promise<Compiled> {
  const used = new Set<string>();
  try {
    const r = await build({
      entryPoints: [m.main || 'main.ts'], plugins: [confined(folder, m.id, used)], bundle: true, write: false, format: 'esm', platform: 'browser', target: 'es2023', charset: 'utf8', tsconfigRaw: {}, sourcemap: release ? false : 'inline', minify: release, logLevel: 'silent', outfile: `${m.id}.js`, absWorkingDir: folder.root,
    });
    return { code: `await globalThis.tenfoldNeed(${JSON.stringify([...used])});${r.outputFiles[0].text}`, errors: [] };
  } catch (e) {
    const list = (e as Partial<BuildFailure>).errors;
    if (!list) throw e;
    return { code: '', errors: list.map(x => `${(x.location?.file ?? '').replace(/^plugin:/, '')}${x.location ? `:${x.location.line}: ` : ''}${x.text}`) };
  }
}
