// Un juego exportado: lee su paquete y comprueba el sello que le puso la exportación (core/seal.ts). Dentro del editor no hay sello
// (la app ya cuida sus archivos) y en desarrollo tampoco.
import { BUNDLE_FILE, isSealed, readSeal, SEAL_FILE, sha256, type Bundle } from '@tenfold-studio/core';
import { PROJECT_URL } from './session';

const BUNDLE = PROJECT_URL + BUNDLE_FILE;
/** El juego corre fuera de Tenfold Studio, para quien lo juega. */
export const released = import.meta.env.PROD && location.protocol !== 'tenfold-game:';

/** Solo «Jugar» y las vistas previas del editor empiezan en otra parte: un juego exportado empieza siempre por el principio. */
export const readBundle = (text: string): Bundle => {
  const b = JSON.parse(text) as Bundle;
  return released ? { project: b.project, ...(b.license === undefined ? {} : { license: b.license }) } : b;
};
// `no-cache` pregunta si hay algo más nuevo: después de publicar otra versión, el sello y los archivos tienen que ser de la misma.
const get = (file: string, cache: RequestCache) => fetch(file.split('/').map(encodeURIComponent).join('/'), { cache });
export async function fetchBundle(): Promise<string> {
  const res = await get(BUNDLE, 'no-cache');
  if (!res.ok) throw new Error(`${BUNDLE}: ${res.status}`);
  return res.text();
}

/** El paquete, si todo está como salió del editor; `null` si algo cambió o falta. */
async function intact(cache: RequestCache): Promise<string | null> {
  const res = await get(SEAL_FILE, cache), seal = res.ok ? readSeal(await res.text()) : null;
  if (!seal) return null;
  let bundle: string | null = null;
  const same = await Promise.all(Object.entries(seal).map(async ([file, hash]) => {
    const r = await get(file, cache);
    if (!isSealed(file) || !r.ok) return false;
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (file === BUNDLE) bundle = new TextDecoder().decode(bytes);
    return sha256(bytes) === hash;
  }));
  return same.every(Boolean) ? bundle : null;
}
/** Antes de darlo por modificado, baja todo de nuevo: un sitio puede haber guardado archivos de la versión anterior. */
export const checkRelease = async (): Promise<string | null> => await intact('no-cache') ?? await intact('reload');
