// El sello de un juego exportado: la huella de los archivos que no se tocan a mano. La exportación lo escribe y el reproductor lo
// comprueba al abrir; si algo cambió, el juego no parte. Frena la edición a mano, no a quien rehaga el sello: eso lo cubre LICENSE.
import { isRecord } from 'tenfold-engine/save/sanitize';

export const SEAL_FILE = 'seal.json';

const K = /* @__PURE__ */ (() => {
  const out: number[] = [];
  for (let n = 2; out.length < 64; n++) { let prime = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; } if (prime) out.push((Math.cbrt(n) % 1) * 2 ** 32 | 0); }
  return out;
})();
/** SHA-256 en hexadecimal. Propio porque `crypto.subtle` no existe en una página sin https. */
export function sha256(bytes: Uint8Array): string {
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19].map(x => x | 0), size = bytes.length, w = new Int32Array(64);
  // Los bloques enteros se leen de donde están; solo el final, con su relleno, se copia.
  const whole = size - (size % 64), tail = new Uint8Array(size % 64 < 56 ? 64 : 128);
  tail.set(bytes.subarray(whole)); tail[size - whole] = 0x80;
  const end = new DataView(tail.buffer); end.setUint32(tail.length - 8, Math.floor(size / 2 ** 29)); end.setUint32(tail.length - 4, (size * 8) >>> 0);
  const block = (b: Uint8Array, at: number) => {
    for (let i = 0; i < 16; i++) { const j = at + i * 4; w[i] = (b[j] << 24) | (b[j + 1] << 16) | (b[j + 2] << 8) | b[j + 3]; }
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15], y = w[i - 2];
      w[i] = (w[i - 16] + w[i - 7] + (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10))) | 0;
    }
    let [a, b2, c, d, e, f, g, z] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (z + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b2) ^ (a & c) ^ (b2 & c))) | 0;
      z = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b2; b2 = a; a = (t1 + t2) | 0;
    }
    for (const [i, v] of [a, b2, c, d, e, f, g, z].entries()) h[i] = (h[i] + v) | 0;
  };
  for (let at = 0; at < whole; at += 64) block(bytes, at);
  for (let at = 0; at < tail.length; at += 64) block(tail, at);
  return h.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

/** Si un archivo de un juego exportado va en el sello. No van la página (los sitios de juegos le agregan lo suyo), las imágenes y
 *  los sonidos del juego (habría que bajarlos todos al abrir), el ícono ni las licencias. */
export const isSealed = (rel: string): boolean => rel === 'project/bundle.json' || /^(assets|project\/plugins)\//.test(rel);

const mark = (files: Readonly<Record<string, string>>): string => sha256(new TextEncoder().encode(`tenfold-studio/seal/1\n${Object.keys(files).sort().map(f => `${files[f]} ${f}`).join('\n')}`));
/** El contenido de `seal.json`, con la huella de cada archivo. */
export const makeSeal = (files: Readonly<Record<string, string>>): string => JSON.stringify({ files, mark: mark(files) });
/** Las huellas de un sello, o `null` si no es uno o le cambiaron la lista. */
export function readSeal(text: string): Record<string, string> | null {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!isRecord(v) || !isRecord(v.files)) return null;
  const files = v.files as Record<string, string>;
  // Sin el proyecto o sin el código del reproductor, no es el de un juego.
  return Object.values(files).every(h => typeof h === 'string') && 'project/bundle.json' in files && Object.keys(files).some(f => /^assets\/.+\.js$/.test(f)) && v.mark === mark(files) ? files : null;
}
