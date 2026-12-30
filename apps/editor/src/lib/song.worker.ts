// Dibuja canciones fuera del hilo de la interfaz: para escucharlas (las muestras) o para guardarlas (un .ogg con Opus). Un
// pedido para escuchar deja atrás al anterior; los de guardar se hacen todos, en orden.
import { kitOf, oggOpus, OPUS_RATE, songOf, type OpusPacket, type SongEntry } from '@tenfold-studio/core';
import { render, type Rendered } from 'tenfold-engine/audio/compose';

export interface SongAsk { id: number; name: string; song: SongEntry; file: boolean }
export interface SongMade { L: Float32Array<ArrayBuffer>; R: Float32Array<ArrayBuffer>; loopStart: number; loopEnd: number }
export type SongNews = { id: number } & ({ kind: 'sound'; made: SongMade } | { kind: 'file'; bytes: Uint8Array<ArrayBuffer>; loopStart: number; loopEnd: number } | { kind: 'error'; message: string });

const scope = self as unknown as { onmessage: ((e: MessageEvent<SongAsk>) => void) | null; postMessage: (n: SongNews, move?: Transferable[]) => void };
const BITRATE = 128_000, FRAME = 960;

async function encode({ L, R }: Rendered): Promise<Uint8Array<ArrayBuffer>> {
  const packets: OpusPacket[] = [];
  let preSkip = 312, failed: Error | null = null;
  const enc = new AudioEncoder({
    output: (chunk, meta) => {
      // El encabezado de Opus trae cuántas muestras bota al comienzo.
      const d = meta?.decoderConfig?.description;
      if (d) { const v = ArrayBuffer.isView(d) ? new DataView(d.buffer, d.byteOffset, d.byteLength) : new DataView(d as ArrayBuffer); if (v.byteLength >= 12) preSkip = v.getUint16(10, true); }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      packets.push({ data, samples: Math.round((chunk.duration ?? 20_000) * OPUS_RATE / 1e6) });
    },
    error: e => { failed = e; },
  });
  enc.configure({ codec: 'opus', sampleRate: OPUS_RATE, numberOfChannels: 2, bitrate: BITRATE });
  // Un poco de silencio al final: el codificador va atrasado y si no se perderían las últimas muestras.
  const total = L.length, padded = Math.ceil((total + 2 * FRAME) / FRAME) * FRAME, step = FRAME * 50;
  for (let at = 0; at < padded; at += step) {
    const n = Math.min(step, padded - at), data = new Float32Array(n * 2);
    data.set(L.subarray(at, at + n), 0); data.set(R.subarray(at, at + n), n);
    const chunk = new AudioData({ format: 'f32-planar', sampleRate: OPUS_RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(at / OPUS_RATE * 1e6), data });
    enc.encode(chunk);
    chunk.close();
  }
  await enc.flush();
  enc.close();
  if (failed) throw failed as Error;
  return oggOpus(packets, { channels: 2, preSkip, total });
}

const queue: SongAsk[] = [];
let busy = false;
async function next() {
  if (busy) return;
  busy = true;
  for (let q = queue.shift(); q; q = queue.shift()) {
    const { id, name, song, file } = q;
    // Mientras se dibuja puede llegar otro pedido para escuchar: solo vale el último.
    if (!file && queue.some(x => !x.file)) continue;
    try {
      const r = render(songOf(name, song), kitOf(song));
      if (file) { const bytes = await encode(r); scope.postMessage({ id, kind: 'file', bytes, loopStart: r.loopStart, loopEnd: r.loopEnd }, [bytes.buffer]); } else {
        const L = new Float32Array(r.L), R = new Float32Array(r.R);
        scope.postMessage({ id, kind: 'sound', made: { L, R, loopStart: r.loopStart, loopEnd: r.loopEnd } }, [L.buffer, R.buffer]);
      }
    } catch (e) { scope.postMessage({ id, kind: 'error', message: e instanceof Error ? e.message : String(e) }); }
    await new Promise<void>(done => { setTimeout(done, 0); });
  }
  busy = false;
}
scope.onmessage = ({ data }) => { queue.push(data); void next(); };
