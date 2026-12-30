// Las canciones del compositor hechas archivo. Al guardar o jugar se dibujan las que cambiaron: quien compone nunca tiene
// que acordarse de exportar.
import { isStale, songErrors, type SongEntry } from '@tenfold-studio/core';
import type { SongAsk, SongMade, SongNews } from './song.worker';

let worker: Worker | null = null, asks = 0, hearing = 0;
const waiting = new Map<number, { done: (n: SongNews) => void; fail: (e: Error) => void }>();
function hire(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./song.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }: MessageEvent<SongNews>) => { const w = waiting.get(data.id); waiting.delete(data.id); if (data.kind === 'error') w?.fail(new Error(data.message)); else w?.done(data); };
  worker.onerror = e => { for (const w of waiting.values()) w.fail(new Error(e.message || 'song.worker')); waiting.clear(); worker?.terminate(); worker = null; };
  return worker;
}
const ask = (name: string, song: SongEntry, file: boolean) => new Promise<SongNews>((done, fail) => { const id = ++asks; waiting.set(id, { done, fail }); hire().postMessage({ id, name, song, file } satisfies SongAsk); });

/** Las muestras de una canción, para escucharla. Si mientras tanto se pide otra, esta promesa no se cumple nunca. */
export async function hearSong(name: string, song: SongEntry): Promise<SongMade> { waiting.delete(hearing); hearing = asks + 1; const r = await ask(name, song, false); if (r.kind !== 'sound') throw new Error(r.kind); return r.made; }
export async function songFile(name: string, song: SongEntry): Promise<Extract<SongNews, { kind: 'file' }>> { const r = await ask(name, song, true); if (r.kind !== 'file') throw new Error(r.kind); return r; }
/** Las que hay que dibujar de nuevo. Una con errores se queda con su archivo anterior: el panel de problemas ya lo dice. */
export const staleSongs = (songs: Readonly<Record<string, SongEntry>>): string[] => Object.keys(songs).filter(id => isStale(songs[id]) && !songErrors(songs[id]).length);
