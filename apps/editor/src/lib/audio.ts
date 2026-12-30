// Lo que suena en el editor: un solo sonido a la vez, sea un archivo del proyecto o una canción recién dibujada.
import { OPUS_RATE } from '@tenfold-studio/core';
import { create } from 'zustand';
import { assetUrl } from './draw';
import { Shelf } from './shelf';
import type { SongMade } from './song.worker';

/** Qué está sonando (el id que le puso quien lo pidió). */
export const usePlaying = create<{ id: string | null }>(() => ({ id: null }));

let ctx: AudioContext | null = null, node: AudioBufferSourceNode | null = null, began = 0, from = 0, loop: [number, number] | null = null, turn = 0;
const context = () => ctx ??= new AudioContext({ sampleRate: OPUS_RATE });

export function stopSound() { turn++; const n = node; node = null; if (n) { n.onended = null; n.stop(); } if (usePlaying.getState().id !== null) usePlaying.setState({ id: null }); }

export interface PlayOptions { id: string; gain?: number; /** Segundos donde vuelve y desde donde vuelve. */ loop?: [number, number]; at?: number }
export function playBuffer(buffer: AudioBuffer, o: PlayOptions) {
  stopSound();
  const c = context(), n = c.createBufferSource(), g = c.createGain();
  void c.resume();
  n.buffer = buffer;
  g.gain.value = o.gain ?? 1;
  if (o.loop && o.loop[1] > o.loop[0]) { n.loop = true; [n.loopStart, n.loopEnd] = o.loop; loop = o.loop; } else loop = null;
  n.connect(g).connect(c.destination);
  n.onended = () => { if (node === n) { node = null; usePlaying.setState({ id: null }); } };
  from = Math.min(o.at ?? 0, buffer.duration); began = c.currentTime;
  n.start(0, from);
  node = n;
  usePlaying.setState({ id: o.id });
}
/** En qué segundo va lo que suena. */
export function soundAt(): number {
  if (!node || !ctx) return 0;
  const s = from + ctx.currentTime - began;
  return loop && s > loop[1] ? loop[0] + (s - loop[0]) % (loop[1] - loop[0]) : s;
}

/** Una canción de tres minutos ya decodificada pesa cerca de 70 MB: solo se guardan las últimas. El que suena no depende de esto. */
const files = new Shelf<AudioBuffer>({ load: async url => { const r = await fetch(url); return r.ok ? context().decodeAudioData(await r.arrayBuffer()) : null; }, weigh: b => b.length * b.numberOfChannels * 4, max: 160e6, idle: 0 });
/** Suelta los sonidos de un proyecto que se cerró. */
export function forgetSounds() { stopSound(); files.clear(); }
/** Un archivo de audio del proyecto, ya decodificado. `null`: falta o no se entiende. */
export const loadSound = (path: string, at: number): Promise<AudioBuffer | null> => files.get(assetUrl(path, at), at);
export async function playFile(path: string, at: number, o: PlayOptions) {
  stopSound();
  const mine = turn;
  usePlaying.setState({ id: o.id });
  const b = await loadSound(path, at);
  // Mientras se leía pudo pedirse otro sonido, o silencio.
  if (mine !== turn) return;
  if (b) playBuffer(b, o); else usePlaying.setState({ id: null });
  return !!b;
}
export function bufferOf(m: SongMade): AudioBuffer {
  const b = context().createBuffer(2, Math.max(1, m.L.length), OPUS_RATE);
  b.copyToChannel(m.L, 0); b.copyToChannel(m.R, 1);
  return b;
}
/** Una nota corta, para saber cuál se está poniendo. */
export function ping(midi: number) {
  const c = context(), o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
  void c.resume();
  o.type = 'triangle'; o.frequency.value = 440 * 2 ** ((midi - 69) / 12);
  g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.24);
}
/** El alto de la onda en `n` tramos, de 0 a 1. */
export function peaksOf(b: AudioBuffer, n: number): Float32Array {
  const out = new Float32Array(n), step = b.length / n, d = b.getChannelData(0), skip = Math.max(1, Math.floor(step / 64));
  let top = 1e-6;
  for (let i = 0; i < n; i++) { let m = 0; for (let k = Math.floor(i * step); k < (i + 1) * step && k < d.length; k += skip) m = Math.max(m, Math.abs(d[k])); out[i] = m; top = Math.max(top, m); }
  return out.map(x => x / top);
}
