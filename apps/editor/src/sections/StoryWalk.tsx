// «Probar la historia»: un recorrido automático que juega sin gráficos, gana los combates y dice hasta dónde se puede llegar.
import { l, mapIds, type L } from '@tenfold-studio/core';
import type { StoryReport, StoryStep } from '@tenfold-studio/core/story';
import { ChevronRight, Footprints, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { StoryAsk, StoryNews } from '../lib/story.worker';
import { S } from '../lib/strings';
import { reveal } from '../lib/work';
import { useProject, useT } from '../ui/bits';

const T = {
  go: l('Iniciar la prueba', 'Start the test'), again: l('Repetir la prueba', 'Run the test again'), going: (n: number): L => l(`Paso ${n}…`, `Step ${n}…`), stale: l('El proyecto cambió después de esta prueba.', 'The project has changed since this test.'),
  ends: { credits: l('El juego se puede terminar. La prueba llegó a los créditos.', 'The game can be finished. The test reached the credits.'), title: l('La prueba llegó a un final que vuelve al título.', 'The test reached an ending that returns to the title.') }, open: l('La prueba no llegó a los créditos.', 'The test didn’t reach the credits.'), openHelp: l('Si tu juego no tiene créditos, es normal. Si los tiene, revisa la lista de abajo para encontrar qué impide avanzar.', 'This is normal if your game has no credits. If it does, check the list below to find what’s blocking the way.'),
  limit: l('La prueba llegó al máximo de pasos sin terminar.', 'The test reached the step limit without finishing.'), stopped: l('Detuviste la prueba antes de que terminara.', 'You stopped the test before it finished.'), facts: (steps: number, maps: number, all: number): L => l(`${steps} ${steps === 1 ? 'paso' : 'pasos'}, ${maps} de ${all} ${all === 1 ? 'mapa' : 'mapas'}`, `${steps} ${steps === 1 ? 'step' : 'steps'}, ${maps} of ${all} ${all === 1 ? 'map' : 'maps'}`),
  maps: l('Mapas sin visitar', 'Maps not visited'), events: l('Eventos que no se ejecutaron', 'Events that didn’t run'), eventsHelp: l('Puede ser normal si son opcionales o dependen de otra elección.', 'This can be normal if they’re optional or depend on a different choice.'), endless: l('Eventos en un bucle infinito', 'Events in an endless loop'), skipped: l('Comandos de plugins omitidos', 'Skipped plugin commands'),
  steps: l('Recorrido completo', 'Full log'), hard: l('necesitó varios intentos', 'took several tries'), unnamed: (n: number): L => l(`Evento ${n}`, `Event ${n}`), clean: l('Se visitaron todos los mapas y se ejecutaron todos los eventos.', 'Every map was visited and every event ran.'),
};
const MAX = 1000;
let runs = 0;

export function StoryWalk() {
  const t = useT(), p = useProject(), worker = useRef<Worker | null>(null), id = useRef(0), [steps, setSteps] = useState<StoryStep[]>([]), [report, setReport] = useState<StoryReport | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [of, setOf] = useState(p);
  useEffect(() => () => { worker.current?.terminate(); }, []);
  const start = () => {
    if (!worker.current) {
      const w = worker.current = new Worker(new URL('../lib/story.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = ({ data: n }: MessageEvent<StoryNews>) => {
        if (n.id !== id.current) return;
        if (n.kind === 'step') { setSteps(x => [...x, n.step]); return; }
        setBusy(false);
        if (n.kind === 'end') setReport(n.report); else setError(n.message);
      };
      w.onerror = e => { setBusy(false); setError(e.message || 'story.worker'); };
    }
    id.current = ++runs;
    setSteps([]); setReport(null); setError(''); setBusy(true); setOf(p);
    worker.current.postMessage({ id: id.current, project: p, maxSteps: MAX } satisfies StoryAsk);
  };
  const mapName = (m: number) => p.maps[m]?.meta.name || String(m), nameOf = (map: number, event: number, name: string) => `${mapName(map)}, ${name || t(T.unnamed(event))}`;
  const jump = (map: number, event: number) => { const i = p.maps[map]?.events.findIndex(e => e.id === event) ?? -1; reveal(i < 0 ? ['maps', map] : ['maps', map, 'events', i]); };
  const place = (map: number, event: number, name: string, key: React.Key) => <li key={key}><button type="button" className="link" onClick={() => { jump(map, event); }}>{nameOf(map, event, name)}</button></li>;
  const r = report, verdict = !r ? null : r.ending ? T.ends[r.ending] : r.why === 'done' ? T.open : r.why === 'limit' ? T.limit : T.stopped;
  return (
    <div className="walk">
      <div className="inline-row"><button type="button" className={busy ? undefined : 'primary'} onClick={() => { if (busy) worker.current?.postMessage({ stop: true } satisfies StoryAsk); else start(); }}>{busy ? <Square size={14} fill="currentColor" /> : <Footprints size={14} />}{t(busy ? S.stop : r ? T.again : T.go)}</button><span className="muted" role="status">{busy ? t(T.going(steps.length + 1)) : r && of !== p ? t(T.stale) : ''}</span></div>
      {error && <p className="empty">{error}</p>}
      {r && verdict && <section data-verdict={r.ending ?? r.why}>
        <h2>{t(verdict)}</h2><p className="muted">{t(T.facts(r.steps.length, r.maps.reached.length, mapIds(of).length))}{!r.ending && r.why === 'done' && `. ${t(T.openHelp)}`}</p>
        {r.why === 'done' && !r.maps.missed.length && !r.missed.length && !r.endless.length && <p>{t(T.clean)}</p>}
        {r.endless.length > 0 && <><h3>{t(T.endless)}</h3><ul className="uses">{r.endless.map(x => place(x.map, x.event, of.maps[x.map]?.events.find(e => e.id === x.event)?.name ?? '', `${x.map}/${x.event}`))}</ul></>}
        {r.maps.missed.length > 0 && <><h3>{t(T.maps)}</h3><ul className="uses">{r.maps.missed.map(m => <li key={m}><button type="button" className="link" onClick={() => { jump(m, -1); }}>{mapName(m)}</button></li>)}</ul></>}
        {r.missed.length > 0 && <><h3>{t(T.events)}</h3><p className="help">{t(T.eventsHelp)}</p><ul className="uses">{r.missed.map(x => place(x.map, x.event, x.name, `${x.map}/${x.event}`))}</ul></>}
        {r.skipped.length > 0 && <><h3>{t(T.skipped)}</h3><p>{r.skipped.join(', ')}</p></>}
      </section>}
      {steps.length > 0 && <details open={busy || undefined}><summary><ChevronRight size={14} />{t(T.steps)}</summary><ol className="walk-steps">{steps.map((s, i) => <li key={i}><button type="button" className="link" onClick={() => { jump(s.map, s.event); }}>{nameOf(s.map, s.event, s.name)}</button>{s.text && <span className="muted">{s.text}</span>}{s.hard && <span className="muted">({t(T.hard)})</span>}</li>)}</ol></details>}
    </div>
  );
}
