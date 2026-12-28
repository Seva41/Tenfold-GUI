// Guarda en un archivo .ogg lo que sale del codificador Opus del navegador, que entrega paquetes sueltos. Lo justo de Ogg
// (RFC 3533) y de Opus en Ogg (RFC 7845) para una canción: una sola pista, de principio a fin.
//
// El largo queda exacto a la muestra (`total`), que es lo que hace que el bucle no tropiece.

const CRC = Uint32Array.from({ length: 256 }, (_, i) => { let r = i << 24; for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1; return r >>> 0; });
function crc(b: Uint8Array): number { let c = 0; for (const x of b) c = ((c << 8) ^ CRC[((c >>> 24) ^ x) & 255]) >>> 0; return c; }
const ascii = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0));

/** Opus siempre cuenta en muestras de 48 kHz. */
export const OPUS_RATE = 48000;
export interface OpusPacket { data: Uint8Array; /** Cuántas muestras suena. */ samples: number }
export interface OpusInfo {
  channels: 1 | 2;
  /** Muestras que el decodificador bota al comienzo. */
  preSkip: number;
  /** Largo del sonido, en muestras. */
  total: number;
}

export function oggOpus(packets: readonly OpusPacket[], o: OpusInfo): Uint8Array<ArrayBuffer> {
  const pages: Uint8Array[] = [], end = o.preSkip + o.total;
  const page = (list: readonly Uint8Array[], granule: number, flags: number) => {
    const lacing = list.flatMap(p => [...new Array<number>(Math.floor(p.length / 255)).fill(255), p.length % 255]), body = list.reduce((n, p) => n + p.length, 0);
    const out = new Uint8Array(27 + lacing.length + body), v = new DataView(out.buffer);
    out.set(ascii('OggS'));
    out[5] = flags;
    v.setBigUint64(6, BigInt(granule), true);
    v.setUint32(14, 1, true); v.setUint32(18, pages.length, true);
    out[26] = lacing.length;
    out.set(lacing, 27);
    let at = 27 + lacing.length;
    for (const p of list) { out.set(p, at); at += p.length; }
    v.setUint32(22, crc(out), true);
    pages.push(out);
  };

  const head = new Uint8Array(19), hv = new DataView(head.buffer);
  head.set(ascii('OpusHead'));
  head[8] = 1; head[9] = o.channels;
  hv.setUint16(10, o.preSkip, true); hv.setUint32(12, OPUS_RATE, true);
  page([head], 0, 2);
  const vendor = ascii('Tenfold'), tags = new Uint8Array(16 + vendor.length);
  tags.set(ascii('OpusTags'));
  new DataView(tags.buffer).setUint32(8, vendor.length, true);
  tags.set(vendor, 12);
  page([tags], 0, 0);

  // Una página por segundo, sin partir ningún paquete. Lo que pase del final no se guarda.
  let list: Uint8Array[] = [], lacing = 0, samples = 0, first = 0;
  const flush = (last: boolean) => { page(list, Math.min(samples, end), last ? 4 : 0); list = []; lacing = 0; first = samples; };
  const kept: OpusPacket[] = [];
  for (let n = 0, i = 0; i < packets.length && n < end; i++) { kept.push(packets[i]); n += packets[i].samples; }
  for (const p of kept) {
    const need = Math.floor(p.data.length / 255) + 1;
    if (list.length && (lacing + need > 255 || samples - first >= OPUS_RATE)) flush(false);
    list.push(p.data); lacing += need; samples += p.samples;
  }
  flush(true);

  const out = new Uint8Array(pages.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of pages) { out.set(p, at); at += p.length; }
  return out;
}
