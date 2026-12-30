// El resumen: los mapas del juego dibujados, quiénes salen y cuánto hay de cada cosa. Es lo primero que se ve al abrir.
import { l, mapIds, type DocName } from '@tenfold-studio/core';
import { DOC_LABELS, SECTIONS } from '../lib/strings';
import { go, useStore, type SectionId } from '../lib/store';
import { nameOf } from '../lib/values';
import { openMap, setWork } from '../lib/work';
import { Character, MapPicture, useProject, useT } from '../ui/bits';

const T = {
  fine: l('No se encontraron problemas.', 'No problems found.'), errors: (n: number) => l(n === 1 ? 'Hay 1 error que puede afectar el juego.' : `Hay ${n} errores que pueden afectar el juego.`, n === 1 ? 'There’s 1 error that may affect the game.' : `There are ${n} errors that may affect the game.`),
  warns: (n: number) => l(n === 1 ? 'Hay 1 aviso por revisar.' : `Hay ${n} avisos por revisar.`, n === 1 ? 'There’s 1 warning to review.' : `There are ${n} warnings to review.`), see: l('Ver', 'View'),
  maps: l('Mapas', 'Maps'), cast: l('Personajes y enemigos', 'Characters and enemies'), party: l('En el equipo inicial', 'In the starting party'), joins: l('Personaje', 'Character'), foe: l('Enemigo', 'Enemy'), inside: l('Contenido del juego', 'Game content'), start: l('Punto de inicio de la partida', 'Starting point of the game'),
  size: (w: number, h: number, n: number) => l(`${w} × ${h}, ${n} ${n === 1 ? 'evento' : 'eventos'}`, `${w} × ${h}, ${n} ${n === 1 ? 'event' : 'events'}`),
};
const COUNTED: DocName[] = ['actors', 'skills', 'enemies', 'troops', 'items', 'statuses', 'elements', 'common', 'tutorials', 'cutaways', 'tilesets'];
const homeOf = (doc: DocName) => (Object.keys(SECTIONS) as SectionId[]).find(s => SECTIONS[s].docs.includes(doc))!;

export function Overview() {
  const t = useT(), p = useProject(), problems = useStore(s => s.problems), errors = problems.filter(x => x.level === 'error').length, warns = problems.length - errors, start = p.manifest.start;
  const ids = mapIds(p).sort((a, b) => Number(b === start.map) - Number(a === start.map));
  return (
    <>
      <header className="title-row">
        <div><h1>{p.manifest.name}</h1>
          <p>{problems.length ? <>{t(errors ? T.errors(errors) : T.warns(warns))} <button type="button" className="link" onClick={() => { useStore.setState({ problemsOpen: true }); }}>{t(T.see)}</button></> : t(T.fine)}</p></div>
      </header>
      <div className="overview">
        <section aria-labelledby="ov-maps">
          <h2 id="ov-maps">{t(T.maps)}</h2>
          <div className="map-wall">{ids.map(id => {
            const m = p.maps[id], here = id === start.map;
            return <button key={id} type="button" className="map-card" data-first={here || undefined} onClick={() => { go('maps'); openMap(id); }}><MapPicture id={id} label={m.meta.name} pin={here ? start : undefined} /><strong>{m.meta.name}</strong><span>{t(T.size(m.meta.width, m.meta.height, m.events.length))}{here && <span className="pin-note"><i />{t(T.start)}</span>}</span></button>;
          })}</div>
        </section>
        <div className="side">
          <section aria-labelledby="ov-cast">
            <h2 id="ov-cast">{t(T.cast)}</h2>
            <ul className="cast">
              {Object.keys(p.data.actors).map(id => <li key={id}><Character id={p.data.actors[id].character} size={48} /><span><strong>{nameOf(p, 'actor', id)}</strong><span>{start.party.includes(id) ? t(T.party) : p.data.actors[id].role || t(T.joins)}</span></span></li>)}
            </ul>
          </section>
          <section aria-labelledby="ov-in">
            <h2 id="ov-in">{t(T.inside)}</h2>
            <ul className="counts">{COUNTED.map(d => <li key={d}><button type="button" onClick={() => { go(homeOf(d), { tab: 'common' }); if (d === 'tilesets') setWork({ view: 'tilesets' }); }}><span>{t(DOC_LABELS[d])}</span><span className="num">{Object.keys(p.data[d]).length}</span></button></li>)}</ul>
          </section>
        </div>
      </div>
    </>
  );
}
