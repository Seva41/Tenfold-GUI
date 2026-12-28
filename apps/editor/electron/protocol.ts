// Los dos orígenes de la app. `tenfold-editor://app` es la interfaz y los dibujos del proyecto abierto; `tenfold-game://play` es el
// juego, en otra sesión, sin preload: no puede ver el editor ni el disco, solo su propio paquete y sus `assets/`.
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_CSP } from 'tenfold-engine/desktop/main.cjs';
import type { ProjectFolder } from './project-fs';

export const EDITOR = 'tenfold-editor', GAME = 'tenfold-game';
/** Las vistas previas van en marcos dentro del editor, pero en otro origen: el del juego. */
export const PREVIEW = `${GAME}://preview`;
export const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};
export const EDITOR_CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; worker-src 'self' blob:; frame-src tenfold-game://preview; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
/** La misma política que lleva el juego exportado (la de la plantilla del motor): lo que falle afuera, falla también al probarlo. */
const GAME_CSP = DEFAULT_CSP;

/** Del proyecto, la interfaz solo recibe imágenes y audio: nada que se pueda ejecutar. */
const MEDIA = /\.(png|jpe?g|webp|gif|ogg|mp3|m4a|wav)$/i;

const none = () => new Response('', { status: 404 });
async function send(file: string, csp: string): Promise<Response> {
  try {
    const body = await fs.promises.readFile(file);
    return new Response(new Uint8Array(body), { headers: { 'content-type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'content-security-policy': csp, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' } });
  } catch { return none(); }
}
/** Un archivo de una carpeta de la propia app. */
function inside(root: string, rel: string): string | null {
  const file = path.resolve(root, rel);
  return file.startsWith(root + path.sep) ? file : null;
}
const pathOf = (url: string): string | null => { try { return decodeURIComponent(new URL(url).pathname).slice(1); } catch { return null; } };
const asset = (folder: ProjectFolder | null, rel: string) => folder?.resolve(`assets/${rel}`) ?? null;

export function editorHandler(o: { dist: string; dev?: string; folder: () => ProjectFolder | null }) {
  return async (req: Request): Promise<Response> => {
    const rel = pathOf(req.url);
    if (rel === null || new URL(req.url).host !== 'app') return none();
    if (rel.startsWith('assets-of-project/')) { const file = asset(o.folder(), rel.slice('assets-of-project/'.length)); return file && MEDIA.test(file) ? send(file, EDITOR_CSP) : none(); }
    // En desarrollo la interfaz la sirve Vite, con recarga en caliente.
    if (o.dev) { const u = new URL(req.url); return fetch(o.dev + u.pathname + u.search, { headers: { accept: req.headers.get('accept') ?? '*/*' } }); }
    const file = inside(o.dist, rel || 'index.html');
    return file ? send(file, EDITOR_CSP) : none();
  };
}

/** El juego de una vista previa: `tenfold-game://preview/<marco>/…`. Sin plugins: el código de un proyecto solo corre al jugar. */
export function previewHandler(o: { player: string; folder: () => ProjectFolder | null; bundle: (slot: string) => string | undefined }) {
  return async (req: Request): Promise<Response> => {
    const rel = pathOf(req.url), [, slot, rest] = /^([a-z0-9-]+)\/(.*)$/.exec(rel ?? '') ?? [];
    if (!slot || new URL(req.url).host !== 'preview') return none();
    if (rest === 'project/bundle.json') { const b = o.bundle(slot); return b === undefined ? none() : new Response(b, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } }); }
    const file = rest.startsWith('project/assets/') ? asset(o.folder(), rest.slice('project/assets/'.length)) : inside(o.player, rest || 'index.html');
    return file && (!rest.startsWith('project/') || MEDIA.test(file)) ? send(file, `${GAME_CSP}; frame-ancestors ${EDITOR}://app`) : none();
  };
}

export function gameHandler(o: { player: string; folder: () => ProjectFolder | null; bundle: () => string; plugin: (id: string) => string | undefined }) {
  return async (req: Request): Promise<Response> => {
    const rel = pathOf(req.url);
    if (rel === null || new URL(req.url).host !== 'play') return none();
    if (rel === 'project/bundle.json') return new Response(o.bundle(), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
    const id = /^project\/plugins\/([a-z0-9-]+)\.js$/.exec(rel)?.[1];
    if (id) { const code = o.plugin(id); return code === undefined ? none() : new Response(code, { headers: { 'content-type': TYPES['.js'], 'content-security-policy': GAME_CSP, 'cache-control': 'no-store' } }); }
    const file = rel.startsWith('project/assets/') ? asset(o.folder(), rel.slice('project/assets/'.length)) : inside(o.player, rel || 'index.html');
    return file ? send(file, GAME_CSP) : none();
  };
}
