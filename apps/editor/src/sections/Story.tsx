// Historia: los eventos comunes (listas de comandos que comparten varios eventos) y los interruptores y variables, con cada
// lugar donde se usan.
import { COMMON_FIELDS, idsOf, l, renameId, slug, usesOf, type L } from '@tenfold-studio/core';
import { ChevronRight, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { change, useStore, type StoryTab } from '../lib/store';
import { SECTION_TABS } from '../lib/strings';
import { now, setWork } from '../lib/work';
import { useProject, useT } from '../ui/bits';
import { CommandList } from '../ui/Commands';
import { FieldSet } from '../ui/Form';
import { Uses, usesText } from '../ui/Uses';
import { StoryWalk } from './StoryWalk';

const T = {
  title: l('Historia', 'Story'), tabs: SECTION_TABS.story,
  about: { common: l('Una lista de comandos con nombre, para usarla desde muchos eventos con «Correr un evento común».', 'A named list of commands, to use from many events with “Run a common event”.'), flags: l('Recuerdan si algo ya pasó. Se crean solos al nombrarlos en un comando o una condición.', 'They remember whether something happened. They’re created just by naming them in a command or a condition.'), vars: l('Guardan números. Se crean solas al nombrarlas en un comando o una condición.', 'They hold numbers. They’re created just by naming them in a command or a condition.'), walk: l('Juega solo, sin gráficos y ganando los combates, para saber si se puede llegar al final. Avisa de una puerta que nadie puede abrir; no reemplaza a jugarlo.', 'It plays on its own, with no graphics and winning every battle, to find out whether the end can be reached. It spots a door nobody can open; it doesn’t replace playing it.') } satisfies Record<StoryTab, L>,
  fresh: l('Evento común nuevo', 'New common event'), drop: l('Borrar el evento común', 'Delete the common event'), none: { common: l('Todavía no hay eventos comunes.', 'No common events yet.'), flags: l('Ningún evento usa interruptores todavía.', 'No event uses switches yet.'), vars: l('Ningún evento usa variables todavía.', 'No event uses variables yet.') } satisfies Record<NameTab | 'common', L>,
  where: l('Dónde se usa', 'Where it’s used'), inUse: l('Se usa en estos lugares: borrarlo los deja sin destino.', 'It’s used in these places: deleting it leaves them with nothing to run.'), renamed: (n: string): L => l(`Cambiar el nombre de «${n}»`, `Rename “${n}”`), join: (a: string, b: string): L => l(`«${b}» ya existe. ¿Unir los dos? Todo lo que usa «${a}» pasará a usar «${b}».`, `“${b}” already exists. Join both? Everything using “${a}” will use “${b}”.`), filter: l('Buscar', 'Search'),
};

type NameTab = 'flags' | 'vars';

function Name({ kind, id }: { kind: 'flag' | 'var'; id: string }) {
  const t = useT(), [name, setName] = useState(id);
  useEffect(() => { setName(id); }, [id]);
  const done = () => { const to = name.trim(); if (!to || to === id || (idsOf(now(), kind).includes(to) && !window.confirm(t(T.join(id, to))))) { setName(id); return; } change(T.renamed(id), p => { renameId(p, kind, id, to); }); };
  return <input aria-label={t(T.renamed(id))} spellCheck={false} value={name} onChange={e => { setName(e.target.value); }} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setName(id); } }} />;
}
function Names({ kind, tab }: { kind: 'flag' | 'var'; tab: NameTab }) {
  const p = useProject(), t = useT(), ids = useMemo(() => idsOf(p, kind), [p, kind]), [open, setOpen] = useState<string | null>(null), [query, setQuery] = useState(''), counts = useMemo(() => new Map(ids.map(id => [id, usesOf(p, kind, id).length])), [p, ids, kind]);
  const shown = ids.filter(id => id.toLowerCase().includes(query.trim().toLowerCase()));
  if (!ids.length) return <p className="empty">{t(T.none[tab])}</p>;
  return (
    <div className="names">
      {ids.length > 8 && <input className="filter" placeholder={t(T.filter)} aria-label={t(T.filter)} value={query} onChange={e => { setQuery(e.target.value); }} />}
      <ul>{shown.map(id => <li key={id} data-open={open === id || undefined}><div className="name-row"><Name kind={kind} id={id} /><button type="button" className="quiet" aria-expanded={open === id} onClick={() => { setOpen(open === id ? null : id); }}><ChevronRight size={14} />{t(usesText(counts.get(id) ?? 0))}</button></div>{open === id && <Uses kind={kind} id={id} />}</li>)}</ul>
    </div>
  );
}

function Common() {
  const p = useProject(), t = useT(), picked = useStore(s => s.pick), ids = Object.keys(p.data.common), id = ids.includes(picked) ? picked : ids[0], c = p.data.common[id] as (typeof p.data.common)[string] | undefined;
  const add = () => { const name = t(T.fresh), base = slug(name, 'common'); let k = base; for (let n = 2; p.data.common[k]; n++) k = `${base}-${n}`; change(T.fresh, q => { q.data.common[k] = { name, cmds: [] }; }); useStore.setState({ pick: k }); };
  return (
    <div className="two">
      <div className="side-list">
        <ul>{ids.map(k => <li key={k}><button type="button" aria-current={k === id || undefined} onClick={() => { useStore.setState({ pick: k }); setWork({ cmd: null }); }}>{p.data.common[k].name || k}</button></li>)}</ul>
        <button type="button" className="quiet add" onClick={add}><Plus size={14} />{t(T.fresh)}</button>
      </div>
      {c ? <div className="common" key={id}>
        <div className="grid"><FieldSet fields={COMMON_FIELDS} path={['data', 'common', id]} skip={['cmds']} /></div>
        <div><h3>{t(COMMON_FIELDS.cmds.label)}</h3><div className="common-cmds"><CommandList path={['data', 'common', id, 'cmds']} /></div></div>
        <div><h3>{t(T.where)}</h3><Uses kind="common" id={id} />{!usesOf(p, 'common', id).length && <p className="muted">{t(usesText(0))}</p>}</div>
        <button type="button" className="start" onClick={() => { change(T.drop, q => { delete q.data.common[id]; }); }}><Trash2 size={14} />{t(T.drop)}</button>
      </div> : <p className="empty">{t(T.none.common)}</p>}
    </div>
  );
}

export function Story() {
  const t = useT(), at = useStore(s => s.tab), tab: StoryTab = at in T.tabs ? at as StoryTab : 'common';
  return (
    <>
      <header className="title-row"><h1>{t(T.title)}</h1></header>
      <div className="tabs" role="tablist">{(Object.keys(T.tabs) as StoryTab[]).map(k => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { useStore.setState({ tab: k, focus: null }); }}>{t(T.tabs[k])}</button>)}</div>
      <p className="muted about">{t(T.about[tab])}</p>
      {tab === 'common' ? <Common /> : tab === 'walk' ? <StoryWalk /> : <Names key={tab} kind={tab === 'flags' ? 'flag' : 'var'} tab={tab} />}
    </>
  );
}
