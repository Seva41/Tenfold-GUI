// Una pantalla del juego de verdad, dentro del editor. Cada cambio la vuelve a cargar en un segundo marco, escondido, que
// reemplaza al primero cuando avisa que ya hay algo que mirar: así no parpadea mientras se escribe.
import { l, makeBundle, type Preview as Shown } from '@tenfold-studio/core';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { useProject, useT } from './bits';

const T = { loading: l('Cargando la vista previa…', 'Loading the preview…'), failed: l('No se pudo cargar la vista previa. Revisa el panel de problemas.', 'The preview couldn’t be loaded. Check the problems panel.'), play: l('Esta vista previa se puede jugar. Haz clic en ella y usa las flechas y Enter.', 'You can play in this preview. Click it, then use the arrow keys and Enter.') };
const WAIT = 400, LIMIT = 15000;
let frames = 0;

export function Preview({ show, label }: { show: Shown; label: string }) {
  const t = useT(), p = useProject(), key = JSON.stringify(show), [slot] = useState(() => `p${++frames}`), [on, setOn] = useState<0 | 1 | null>(null), [src, setSrc] = useState<[string, string]>(['', '']), [failed, setFailed] = useState(false);
  const refs = [useRef<HTMLIFrameElement>(null), useRef<HTMLIFrameElement>(null)] as const, front = useRef<0 | 1 | null>(null), turn = useRef(0), wanted = useRef('');
  useEffect(() => {
    const first = wanted.current !== key;
    wanted.current = key;
    let late: ReturnType<typeof setTimeout> | undefined;
    const wait = setTimeout(() => {
      const n = ++turn.current, back: 0 | 1 = front.current === 0 ? 1 : 0, name = `${slot}-${back}`;
      void api.preview(name, makeBundle(p, { preview: JSON.parse(key) as Shown })).then(() => { if (n === turn.current) { setFailed(false); setSrc(s => (back ? [s[0], `tenfold-game://preview/${name}/index.html?${n}`] : [`tenfold-game://preview/${name}/index.html?${n}`, s[1]])); } }).catch(console.error);
      late = setTimeout(() => { if (n === turn.current && front.current !== back) setFailed(true); }, LIMIT);
    }, first ? 0 : WAIT);
    return () => { clearTimeout(wait); clearTimeout(late); };
  }, [key, p, slot]);
  /** El paquete de un marco lleva el proyecto entero: en cuanto no se usa, se suelta. */
  const release = (i: 0 | 1) => { void api.preview(`${slot}-${i}`, null).catch(console.error); };
  useEffect(() => () => { release(0); release(1); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  useEffect(() => {
    const heard = (e: MessageEvent) => {
      if ((e.data as { tenfold?: string } | null)?.tenfold !== 'ready') return;
      const i = ([0, 1] as const).find(k => refs[k].current?.contentWindow === e.source);
      if (i === undefined || i === front.current) return;
      front.current = i;
      setFailed(false); setOn(i);
      // El que quedó atrás se apaga: dos juegos corriendo es uno de más.
      setSrc(s => (i ? ['', s[1]] : [s[0], '']));
      release(i ? 0 : 1);
    };
    window.addEventListener('message', heard);
    return () => { window.removeEventListener('message', heard); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const { width, height } = p.manifest.screen;
  return (
    <figure className="preview">
      <div style={{ aspectRatio: `${width} / ${height}` }} data-ready={on !== null || undefined}>
        {([0, 1] as const).map(i => src[i] && <iframe key={i} ref={refs[i]} src={src[i]} title={label} sandbox="allow-scripts allow-same-origin" data-on={on === i || undefined} tabIndex={on === i ? 0 : -1} />)}
        {(on === null || failed) && <p>{t(failed ? T.failed : T.loading)}</p>}
      </div>
      <figcaption className="help">{t(T.play)}</figcaption>
    </figure>
  );
}
