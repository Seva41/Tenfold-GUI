// Las secciones que todavía no tienen su editor: muestran lo que el proyecto ya tiene, con su dibujo y cuántas veces se usa.
import { DOCS, eachRef, l, mapIds, type RefKind } from '@tenfold-gui/core';
import { useMemo } from 'react';
import { DOC_LABELS, SECTIONS } from '../lib/strings';
import type { SectionId } from '../lib/store';
import { nameOf } from '../lib/values';
import { artOf, MapPicture, Sprite, useProject, useT } from '../ui/bits';

const T = { name: l('Nombre', 'Name'), id: l('Identificador', 'Identifier'), uses: l('Se usa', 'Used'), times: (n: number) => l(n === 1 ? '1 vez' : `${n} veces`, n === 1 ? 'once' : `${n} times`), empty: l('Todavía no hay ninguno.', 'None yet.'), events: (n: number) => l(`${n} ${n === 1 ? 'evento' : 'eventos'}`, `${n} ${n === 1 ? 'event' : 'events'}`), maps: l('Mapas', 'Maps') };

export function Contents({ section }: { section: SectionId }) {
  const t = useT(), p = useProject(), info = SECTIONS[section], many = info.docs.filter(d => DOCS[d].shape === 'many');
  const uses = useMemo(() => { const n = new Map<string, number>(); eachRef(p, u => { const k = `${u.kind}:${u.id}`; n.set(k, (n.get(k) ?? 0) + 1); }); return n; }, [p]);
  return (
    <>
      <header className="title-row"><div><h1>{t(info.name)}</h1><p>{info.later && t(info.later)}</p></div></header>
      {section === 'maps' && <section aria-labelledby="c-maps"><h2 id="c-maps">{t(T.maps)}</h2><div className="map-wall even">{mapIds(p).map(id => <figure key={id} className="map-card"><MapPicture id={id} label={p.maps[id].meta.name} pin={p.manifest.start.map === id ? p.manifest.start : undefined} /><strong>{p.maps[id].meta.name}</strong><span>{p.maps[id].meta.width} × {p.maps[id].meta.height}, {t(T.events(p.maps[id].events.length))}</span></figure>)}</div></section>}
      {many.map(doc => {
        const ref = (DOCS[doc] as { ref: RefKind }).ref, ids = Object.keys(p.data[doc]), art = ['actors', 'enemies', 'troops', 'items'].includes(doc);
        return (
          <section key={doc} aria-labelledby={`c-${doc}`}>
            <h2 id={`c-${doc}`}>{t(DOC_LABELS[doc])}</h2>
            {ids.length ? (
              <table>
                <thead><tr><th>{t(T.name)}</th><th>{t(T.id)}</th><th className="num">{t(T.uses)}</th></tr></thead>
                <tbody>{ids.map(id => { const n = uses.get(`${ref}:${id}`) ?? 0; return <tr key={id}><td><span className="named">{art && <Sprite art={artOf(p, doc, id)} size={32} />}{nameOf(p, ref, id)}</span></td><td className="muted">{id}</td><td className="num">{n ? t(T.times(n)) : <span className="muted">0</span>}</td></tr>; })}</tbody>
              </table>
            ) : <p className="empty">{t(T.empty)}</p>}
          </section>
        );
      })}
    </>
  );
}
