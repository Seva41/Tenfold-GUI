// Lo que comparten las pruebas que abren la app: cerrarla con todos sus procesos y esperar más en las máquinas de CI.
import { execFileSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';

/** Las máquinas de CI dibujan sin GPU: todo lo que espera un juego puede tardar varias veces más. */
export const SLOW = process.env.CI ? 4 : 1;

/** Cierra la app de golpe. En Windows, terminar un proceso deja vivos a sus hijos, que siguen usando la carpeta de datos. */
export async function endTree(p: ChildProcess): Promise<void> {
  if (p.exitCode !== null || p.signalCode !== null || !p.pid) return;
  const gone = new Promise<void>(r => { p.once('exit', () => { r(); }); });
  if (process.platform === 'win32') { try { execFileSync('taskkill', ['/T', '/F', '/PID', String(p.pid)], { stdio: 'ignore' }); } catch { p.kill('SIGKILL'); } } else p.kill('SIGKILL');
  await gone;
  if (process.platform === 'win32') await new Promise(r => setTimeout(r, 500));
}
/** Borra la carpeta de la prueba. Si el sistema todavía la usa, avisa: no es un fallo de lo que se probó. */
export function removeTemp(dir: string) {
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch (e) { console.log(`(${dir} queda sin borrar: ${String(e)})`); }
}
