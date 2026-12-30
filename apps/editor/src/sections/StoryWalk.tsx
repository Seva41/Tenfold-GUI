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
  go: l('Recorrer el juego', 'Walk through the game'), again: l('Recorrer otra vez', 'Walk through again'), going: (n: number): L => l(`Va en el paso ${n}…`, `On step ${n}…`), stale: l('El proyecto cambió después de este recorrido.', 'The project has changed since this run.'),
  ends: { credits: l('Se puede terminar: llegó a los créditos.', 'It can be finished: it reached the credits.'), title: l('Llegó a un final que vuelve al título.', 'It reached an ending that returns to the title.') }, open: l('Hizo todo lo que pudo y no llegó a los créditos.', 'It did everything it could and never reached the credits.'), openHelp: l('Si tu juego no tiene créditos, está bien. Si los tiene, algo de la lista de abajo corta el camino.', 'If your game has no credits, that’s fine. If it does, something listed below blocks the way.'),
  limit: l('Llegó al tope de pasos sin terminar.', 'It hit the step limit without finishing.'), stopped: l('Lo detuviste antes de terminar.', 'You stopped it before it finished.'), facts: (steps: number, maps: number, all: number): L => l(`${steps} ${steps === 1 ? 'paso' : 'pasos'}, ${maps} de ${all} ${all === 1 ? 'mapa' : 'mapas'}`, `${steps} ${steps === 1 ? 'step' : 'steps'}, ${maps} of ${all} ${all === 1 ? 'map' : 'maps'}`),
  maps: l('Mapas a los que no llegó', 'Maps it never reached'), events: l('Eventos que nunca corrieron', 'Events that never ran'), eventsHelp: l('Puede ser normal: algo opcional, o un camino que otra elección cerró.', 'This can be normal: something optional, or a path another choice closed.'), endless: l('Eventos que repiten sin fin', 'Events that loop forever'), skipped: l('Comandos de plugins que se saltó', 'Plugin commands it skipped'),
  steps: l('Todo lo que hizo', 'Everything it did'), hard: l('Le costó: tuvo que probar varias cosas', 'It struggled: it had to try several things'), unnamed: (n: number): L => l(`Evento ${n}`, `Event ${n}`), clean: l('No quedó nada sin alcanzar.', 'Nothing was left unreached.'),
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
