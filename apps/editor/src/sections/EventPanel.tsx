// Un evento abierto: su nombre, sus páginas y lo que hace cada una.
import { l, newPage, PAGE_FIELDS, type GameEvent, type L } from '@tenfold-studio/core';
import { ArrowLeft, ArrowRight, Copy, Play, Plus, Trash2 } from 'lucide-react';
import { change } from '../lib/store';
import { put } from '../lib/values';
import { playFrom, removeEvent, setWork, useWork } from '../lib/work';
import { useProject, useT } from '../ui/bits';
import { CommandList } from '../ui/Commands';
import { FieldSet } from '../ui/Form';

const T = {
  name: l('Nombre del evento', 'Event name'), page: (n: number): L => l(`Página ${n}`, `Page ${n}`), pages: l('Páginas', 'Pages'), addPage: l('Agregar una página', 'Add a page'), dropPage: l('Borrar la página', 'Delete the page'), copyPage: l('Duplicar la página', 'Duplicate the page'), drop: l('Borrar el evento', 'Delete the event'),
  last: l('Vale la última página cuyas condiciones se cumplen.', 'The last page whose conditions are met is the one that counts.'), here: l('Jugar desde al lado', 'Play from next to it'), left: l('Mover la página a la izquierda', 'Move the page left'), right: l('Mover la página a la derecha', 'Move the page right'), spot: (id: number, x: number, y: number): L => l(`Evento n.º ${id}, en la casilla ${x}, ${y}`, `Event no. ${id}, at tile ${x}, ${y}`),
};
export function EventPanel({ index }: { index: number }) {
  const t = useT(), p = useProject(), { map, page } = useWork(), m = p.maps[map], e = m.events[index], at = Math.min(page, e.pages.length - 1), path = ['maps', map, 'events', index] as const, many = e.pages.length > 1;
  const edit = (name: L, fn: (q: GameEvent) => void, to = at) => { change(name, q => { fn(q.maps[map].events[index]); }); setWork({ page: to, cmd: null, aim: null }); };
  const shift = (by: number) => { edit(T.pages, q => { const [x] = q.pages.splice(at, 1); q.pages.splice(at + by, 0, x); }, at + by); };
  // Se empieza en una casilla vecina libre, mirando al evento.
  const beside = () => { const w = m.meta.width, spot = ([[0, 1, 'up'], [-1, 0, 'right'], [1, 0, 'left'], [0, -1, 'down']] as const).find(([dx, dy]) => { const x = e.x + dx, y = e.y + dy; return x >= 0 && y >= 0 && x < w && y < m.meta.height && m.meta.collision[y * w + x] !== 15; }); if (spot) playFrom(e.x + spot[0], e.y + spot[1], spot[2]); else playFrom(e.x, e.y); };
  return (
    <>
      <div className="event-head"><input className="event-name" aria-label={t(T.name)} value={e.name} placeholder={t(T.name)} onChange={x => { put([...path, 'name'], x.target.value, T.name); }} /><button type="button" className="icon" title={t(T.here)} aria-label={t(T.here)} onClick={beside}><Play size={14} strokeWidth={1.6} /></button><button type="button" className="icon" title={t(T.drop)} aria-label={t(T.drop)} onClick={() => { removeEvent(e.id); }}><Trash2 size={14} strokeWidth={1.6} /></button></div>
      <p className="muted num-line">{t(T.spot(e.id, e.x, e.y))}</p>
      <div className="pages" role="tablist" aria-label={t(T.pages)}>
        {e.pages.map((_, i) => <button key={i} type="button" role="tab" aria-selected={i === at} aria-label={t(T.page(i + 1))} onClick={() => { setWork({ page: i, cmd: null, aim: null }); }}>{many ? i + 1 : t(T.page(1))}</button>)}
        <button type="button" className="icon" title={t(T.addPage)} aria-label={t(T.addPage)} onClick={() => { edit(T.addPage, q => { q.pages.push(newPage({ graphic: { ...e.pages[at].graphic }, priority: e.pages[at].priority })); }, e.pages.length); }}><Plus size={14} /></button>
        <span className="gap" />
        <button type="button" className="icon" title={t(T.copyPage)} aria-label={t(T.copyPage)} onClick={() => { edit(T.copyPage, q => { q.pages.splice(at + 1, 0, structuredClone(e.pages[at])); }, at + 1); }}><Copy size={14} /></button>
        {many && <><button type="button" className="icon" title={t(T.left)} aria-label={t(T.left)} disabled={!at} onClick={() => { shift(-1); }}><ArrowLeft size={14} /></button><button type="button" className="icon" title={t(T.right)} aria-label={t(T.right)} disabled={at === e.pages.length - 1} onClick={() => { shift(1); }}><ArrowRight size={14} /></button>
          <button type="button" className="icon" title={t(T.dropPage)} aria-label={t(T.dropPage)} onClick={() => { edit(T.dropPage, q => { q.pages.splice(at, 1); }, Math.max(0, at - 1)); }}><Trash2 size={14} /></button></>}
      </div>
      <div key={at} className="page">
        {many && <p className="help">{t(T.last)}</p>}
        <div className="grid"><FieldSet fields={PAGE_FIELDS} path={[...path, 'pages', at]} skip={['cmds']} /></div>
        <h3>{t(PAGE_FIELDS.cmds.label)}</h3>
        <div className="event-cmds"><CommandList path={[...path, 'pages', at, 'cmds']} /></div>
      </div>
    </>
  );
}
