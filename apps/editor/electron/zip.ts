// Un `.zip` de una carpeta, igual en macOS y en Windows. Archivo por archivo: el más grande de un juego (el ejecutable) cabe
// en memoria. Sin enlaces simbólicos ni permisos: la app de macOS se comprime con `ditto`, que sí los guarda.
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';

const deflate = promisify(zlib.deflateRaw), MAX = 0xffffffff;
/** Ya vienen comprimidos: intentarlo otra vez solo gasta tiempo. */
const PACKED = /\.(png|jpe?g|webp|gif|ogg|opus|mp3|m4a|woff2|zip)$/i;

function stamp(d: Date): [time: number, date: number] {
  return [(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), (Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()];
}

/** `top`: carpeta en la que queda todo dentro del zip; vacía, los archivos quedan en la raíz (como lo piden los sitios de juegos). */
export async function zipFolder(folder: string, out: string, top = '', onFile?: (done: number, total: number) => void): Promise<void> {
  const files = fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.join(e.parentPath, e.name)).sort();
  if (files.length > 0xffff) throw new Error(`Demasiados archivos para un zip: ${files.length}`);
  const [time, date] = stamp(new Date()), central: Buffer[] = [], tmp = `${out}.tmp`, fd = await fs.promises.open(tmp, 'w');
  let at = 0;
  const put = async (b: Uint8Array) => { await fd.write(b); at += b.length; };
  try {
    for (const [i, file] of files.entries()) {
      const name = Buffer.from([top, path.relative(folder, file).split(path.sep).join('/')].filter(Boolean).join('/').normalize('NFC'), 'utf8'), raw = await fs.promises.readFile(file);
      const small = PACKED.test(file) ? raw : await deflate(raw), store = small.length >= raw.length, body = store ? raw : small, crc = zlib.crc32(raw);
      if (raw.length > MAX || at + body.length > MAX) throw new Error('El zip pasaría de 4 GB');
      // Lo mismo va delante del archivo y en el índice del final.
      const h = Buffer.alloc(26), start = at;
      h.writeUInt16LE(20, 0); h.writeUInt16LE(0x0800, 2); h.writeUInt16LE(store ? 0 : 8, 4); h.writeUInt16LE(time, 6); h.writeUInt16LE(date, 8);
      h.writeUInt32LE(crc, 10); h.writeUInt32LE(body.length, 14); h.writeUInt32LE(raw.length, 18); h.writeUInt16LE(name.length, 22);
      await put(Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), h, name])); await put(body);
      const tail = Buffer.alloc(14);
      tail.writeUInt32LE(start, 10);
      central.push(Buffer.concat([Buffer.from('PK\x01\x02', 'latin1'), Buffer.from([20, 0]), h, tail, name]));
      onFile?.(i + 1, files.length);
    }
    const index = Buffer.concat(central), end = Buffer.alloc(22);
    end.write('PK\x05\x06', 0, 'latin1'); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(index.length, 12); end.writeUInt32LE(at, 16);
    await put(index); await put(end);
    await fd.close();
    fs.renameSync(tmp, out);
  } catch (e) { await fd.close().catch(() => undefined); fs.rmSync(tmp, { force: true }); throw e; }
}
