// El lado del proceso principal: lanza el proceso que exporta, pasa sus avisos, lo corta si se cancela y sirve la web
// exportada para probarla (una página con módulos no se abre con doble clic).
import { utilityProcess, type UtilityProcess } from 'electron';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { tidyExport, type ExportDone, type ExportJob, type ExportProgress } from './export';
import { TYPES } from './protocol';

let child: UtilityProcess | null = null, server: http.Server | null = null;
export const exporting = () => !!child;

/** `null`: se canceló. */
export function startExport(script: string, job: ExportJob, onProgress: (p: ExportProgress) => void): Promise<ExportDone | null> {
  if (child) throw new Error('Ya hay una exportación en marcha');
  const c = child = utilityProcess.fork(script, [], { serviceName: 'Tenfold Studio Export' });
  return new Promise((resolve, reject) => {
    let result: { done?: ExportDone; error?: string } = {}, dir = '';
    c.on('message', (m: { progress?: ExportProgress; done?: ExportDone; error?: string }) => { if (m.progress) { dir = m.progress.dir ?? dir; onProgress(m.progress); } else { result = m; c.kill(); } });
    c.on('exit', () => {
      child = null;
      if (result.done) { resolve(result.done); return; }
      if (result.error) { reject(new Error(result.error)); return; }
      // Cortado a la mitad: lo ya terminado queda y lo que estaba a medias se borra.
      if (dir) tidyExport(dir);
      resolve(null);
    });
    c.postMessage(job);
  });
}
export const cancelExport = () => { child?.kill(); };

/** Sirve una carpeta solo para este equipo y devuelve su dirección. */
export async function serveWeb(root: string): Promise<string> {
  stopWeb();
  const s = server = http.createServer((req, res) => {
    // Solo con su propia dirección: otra página, con un nombre que apunte a este equipo, no puede leer el juego.
    if (req.headers.host !== `127.0.0.1:${(s.address() as AddressInfo).port}`) { res.writeHead(403).end(); return; }
    let rel: string;
    try { rel = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    const file = path.resolve(root, `.${rel.endsWith('/') ? `${rel}index.html` : rel}`);
    if (req.method !== 'GET' || !file.startsWith(root + path.sep)) { res.writeHead(404).end(); return; }
    fs.readFile(file, (e, body) => { if (e) res.writeHead(404).end(); else res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' }).end(body); });
  });
  await new Promise<void>((ok, bad) => { s.once('error', bad); s.listen(0, '127.0.0.1', ok); });
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}/`;
}
export function stopWeb() { server?.close(); server?.closeAllConnections(); server = null; }
