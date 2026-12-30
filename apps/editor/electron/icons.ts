// Los íconos de una app a partir de un PNG por tamaño: `.ico` para Windows y `.icns` para macOS. Los dos son una lista de
// PNG con un encabezado.
export type IconSet = Readonly<Record<number, Uint8Array>>;
export const ICON_SIZES = [16, 32, 48, 64, 128, 256, 512, 1024] as const;

export function ico(set: IconSet): Buffer {
  const sizes = [16, 32, 48, 64, 128, 256].filter(s => set[s]), head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let at = head.length;
  sizes.forEach((s, i) => {
    const e = 6 + 16 * i;
    // 256 se escribe como 0.
    head[e] = s % 256; head[e + 1] = s % 256;
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6); head.writeUInt32LE(set[s].length, e + 8); head.writeUInt32LE(at, e + 12);
    at += set[s].length;
  });
  return Buffer.concat([head, ...sizes.map(s => set[s])]);
}

/**
 * Cada tipo de `.icns` y su tamaño en píxeles. Los de 16 y 32 van solo en su versión de doble densidad (`ic11`, `ic12`): macOS lee
 * mal un PNG en `icp4` e `icp5` y dibuja basura en las listas del Finder.
 */
const ICNS: readonly (readonly [string, number])[] = [['ic11', 32], ['ic12', 64], ['ic07', 128], ['ic13', 256], ['ic08', 256], ['ic14', 512], ['ic09', 512], ['ic10', 1024]];
export function icns(set: IconSet): Buffer {
  const chunk = (type: string, body: Uint8Array) => { const h = Buffer.alloc(8); h.write(type, 0, 'latin1'); h.writeUInt32BE(body.length + 8, 4); return Buffer.concat([h, body]); };
  return chunk('icns', Buffer.concat(ICNS.filter(([, s]) => set[s]).map(([t, s]) => chunk(t, set[s]))));
}
