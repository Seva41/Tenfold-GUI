// El proceso que exporta: recibe un trabajo, avisa cómo va y termina. Para cancelar basta con cerrarlo.
import { exportGame, type ExportJob } from './export';
import { words } from './plugins';

process.parentPort.once('message', ({ data }: { data: ExportJob }) => {
  words.t = (es, en) => (data.lang === 'es' ? es : en);
  exportGame(data, p => { process.parentPort.postMessage({ progress: p }); }).then(
    done => { process.parentPort.postMessage({ done }); },
    (e: unknown) => { process.parentPort.postMessage({ error: describe(e) }); },
  );
});

/** Los tropiezos que se pueden arreglar, en palabras; los demás, como vienen. */
function describe(e: unknown): string {
  const { code, message = String(e), cause } = e as NodeJS.ErrnoException & { cause?: { code?: string } }, why = `${code ?? ''} ${cause?.code ?? ''} ${message}`;
  if (/ENOSPC/.test(why)) return words.t('No queda espacio en el disco.', 'The disk is full.');
  if (/ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|UND_ERR|fetch failed|HTTPError|network/i.test(why)) return words.t('No se pudo descargar Electron. Revisa la conexión y vuelve a exportar.', 'Electron couldn’t be downloaded. Check the connection and export again.');
  if (/checksum/i.test(why)) return words.t('La descarga de Electron llegó dañada. Vuelve a exportar.', 'The Electron download arrived damaged. Export again.');
  if (/EACCES|EPERM|EBUSY/.test(why)) return words.t(`No se puede escribir en esa carpeta. Si el juego exportado está abierto, ciérralo. (${message})`, `Can’t write to that folder. If the exported game is open, close it. (${message})`);
  return message;
}
