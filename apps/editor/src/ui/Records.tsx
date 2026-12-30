// La pantalla de una colección de fichas (personajes, habilidades, enemigos…): la lista, la ficha abierta por partes y, al lado,
// lo que ayuda a decidir (cómo se ve, cuánto rinde, dónde se usa).
import { copyEntry, createEntry, DOCS, freeId, freeName, goodId, idsOf, isFixed, l, refOf, renameId, usesOf, type Field, type L, type ManyDoc } from '@tenfold-studio/core';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { S } from '../lib/strings';
import { change, notify, useStore } from '../lib/store';
import { at, nameOf, put } from '../lib/values';
import { now, pickEntry, useWork } from '../lib/work';
import { artOf, Sprite, useProject, useT } from './bits';
import { FieldSet } from './Form';
import { Side } from './Side';
import { Uses, usesText } from './Uses';

const T = {
  filter: l('Buscar', 'Search'), more: l('Más', 'More'), where: l('Dónde se usa', 'Where it’s used'), name: l('Nombre', 'Name'), id: l('Identificador', 'Identifier'), idHelp: l('Nombre interno que usan los archivos y las partidas guardadas. Si lo cambias, se actualiza en todo el proyecto.', 'The internal name used in files and saved games. If you change it, it’s updated across the whole project.'),
  fixed: l('El motor necesita este identificador, así que no se puede cambiar ni borrar.', 'The engine needs this identifier, so it can’t be changed or deleted.'), badId: l('Usa solo letras, números y guiones. El identificador no puede estar repetido.', 'Use only letters, numbers and hyphens. The identifier must be unique.'),
  drop: (n: string): L => l(`Borrar «${n}»`, `Delete “${n}”`), ask: (n: string, uses: number): L => l(`«${n}» se usa en ${uses} ${uses === 1 ? 'lugar' : 'lugares'} y ${uses === 1 ? 'esa referencia dejará' : 'esas referencias dejarán'} de funcionar. ¿Borrar de todos modos?`, `“${n}” is used in ${uses} ${uses === 1 ? 'place, which' : 'places, which'} will stop working. Delete it anyway?`),
  copyOf: (n: string): L => l(`${n} (copia)`, `${n} (copy)`), rename: l('Cambiar el identificador', 'Change the identifier'),
};
export interface Words { /** «Enemigo nuevo» */ fresh: L; /** Lo que se dice cuando no hay ninguno. */ none: L }
/** Una parte de la ficha: campos del descriptor o algo propio. */
export interface Part { title?: L; help?: L; fields?: readonly string[]; body?: (id: string) => ReactNode }
interface Props {
  doc: ManyDoc; words: Words; parts: readonly Part[];
  /** Campos que muestra una parte propia. */
  skip?: readonly string[];
  side?: (id: string) => ReactNode;
  groups?: (ids: readonly string[]) => readonly (readonly [L, readonly string[]])[];
  /** Un detalle chico a la derecha de cada nombre. */
  note?: (id: string) => ReactNode;
}
/** Los que tienen dibujo. En los objetos, solo si alguno lo tiene: si no, quedaría un hueco en cada fila. */
const WITH_ART: ReadonlySet<ManyDoc> = new Set<ManyDoc>(['actors', 'enemies', 'troops', 'items']);

/** Fichas nacidas en esta sesión: mientras nada las use, su id sigue a su nombre. */
const fresh = new Set<string>();
/** Al cambiar de id la ficha es la misma: el formulario no se arma de nuevo y nadie pierde el foco. */
const same = new Map<string, string>();

function IdField({ doc, id, onRename }: { doc: ManyDoc; id: string; onRename: (to: string) => void }) {
  const t = useT(), [text, setText] = useState(id), fixed = isFixed(doc, id);
  useEffect(() => { setText(id); }, [id]);
  const done = () => { const to = text.trim(); if (to === id) { setText(id); return; } if (!goodId(to) || idsOf(now(), refOf(doc)).includes(to)) { notify(T.badId, 'error'); setText(id); return; } onRename(to); };
  return <label className="entry-id" title={t(fixed ? T.fixed : T.idHelp)}><span className="muted">{t(T.id)}</span><input spellCheck={false} readOnly={fixed} value={text} onChange={e => { setText(e.target.value); }} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setText(id); }} /></label>;
}

export function Records({ doc, words, parts, skip = [], side, groups, note }: Props) {
  const p = useProject(), t = useT(), picked = useWork(s => s.picked[doc]), focus = useStore(s => s.focus), [query, setQuery] = useState(''), kind = refOf(doc), ids = useMemo(() => Object.keys(p.data[doc]), [p.data, doc]), id = picked && ids.includes(picked) ? picked : ids[0] as string | undefined, nameRef = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null);
  /** Los tutoriales no tienen nombre: se llaman como su título. */
  const nameKey = 'name' in DOCS[doc].fields ? 'name' : 'title', nameField = (DOCS[doc].fields as Record<string, Field | undefined>)[nameKey], q = query.trim().toLowerCase(), shown = q ? ids.filter(x => nameOf(p, kind, x).toLowerCase().includes(q) || x.includes(q)) : ids, art = WITH_ART.has(doc) && (doc !== 'items' || ids.some(x => artOf(p, doc, x)));
  useEffect(() => { list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }, [id]);
  useEffect(() => { if (id && focus === `data/${doc}/${id}/${nameKey}`) nameRef.current?.focus(); }, [focus, doc, id, nameKey]);

  const made = (nid: string) => { fresh.add(`${doc}/${nid}`); setQuery(''); pickEntry(doc, nid); requestAnimationFrame(() => { nameRef.current?.focus(); nameRef.current?.select(); }); };
  const add = () => { let nid = ''; change(words.fresh, q2 => { nid = createEntry(q2, doc, freeName(q2, doc, t(words.fresh))); }); made(nid); };
  const copy = (from: string) => { let nid = ''; change(S.copy, q2 => { nid = copyEntry(q2, doc, from, freeName(q2, doc, t(T.copyOf(nameOf(q2, kind, from))))); }); made(nid); };
  const rename = (from: string, to: string) => {
    same.set(`${doc}/${to}`, same.get(`${doc}/${from}`) ?? from);
    if (fresh.delete(`${doc}/${from}`)) fresh.add(`${doc}/${to}`);
    pickEntry(doc, to);
    change(T.rename, q2 => { renameId(q2, kind, from, to); });
  };
  const drop = (gone: string) => {
    const name = nameOf(p, kind, gone), uses = usesOf(p, kind, gone).length, i = ids.indexOf(gone);
    if (uses && !window.confirm(t(T.ask(name, uses)))) return;
    change(T.drop(name), q2 => { delete (q2.data[doc] as Record<string, unknown>)[gone]; });
    pickEntry(doc, ids[i + 1] ?? ids[i - 1] ?? '');
  };
  /** Al terminar de escribir el nombre de una ficha nueva, su id pasa a ser legible. */
  const settle = () => {
    const key = `${doc}/${id}`;
    if (!id || !fresh.has(key) || usesOf(now(), kind, id).length) return;
    const to = freeId(ids.filter(x => x !== id), nameOf(now(), kind, id), kind);
    if (to !== id) rename(id, to);
  };
  const row = (x: string) => <li key={x}><button type="button" className="entry" aria-current={x === id || undefined} onClick={() => { pickEntry(doc, x); if (focus) useStore.setState({ focus: null }); }}>{art && <Sprite art={artOf(p, doc, x)} size={24} />}<span>{nameOf(p, kind, x)}</span>{note?.(x)}</button></li>;
  const tool = (label: L, icon: ReactNode, run: () => void, off = false) => <button type="button" className="icon" title={t(label)} aria-label={t(label)} disabled={off} onClick={run}>{icon}</button>;
  const fields = DOCS[doc].fields, told = new Set([...skip, nameKey, ...parts.flatMap(x => x.fields ?? [])]), rest = Object.keys(fields).filter(k => !told.has(k) && fields[k as keyof typeof fields] && (fields as Record<string, Field>)[k].kind !== 'internal'), all: Part[] = rest.length ? [...parts, { title: parts.length ? T.more : undefined, fields: rest }] : [...parts];
  const owner = (id ? at(p, ['data', doc, id]) : {}) as Record<string, unknown>, visible = (x: Part) => !x.fields || !!x.body || x.fields.some(k => { const f = (fields as Record<string, Field | undefined>)[k]; return f && f.kind !== 'internal' && (f.when?.(owner) ?? true); });
  return (
    <div className="work">
      <div className="map-list" ref={list}>
        {ids.length > 8 && <input type="search" className="list-filter" placeholder={t(T.filter)} aria-label={t(T.filter)} value={query} onChange={e => { setQuery(e.target.value); }} />}
        <div className="list-body">
          {groups && !q ? groups(ids).filter(g => g[1].length).map(([title, some]) => <section key={title.en}><h3>{t(title)}</h3><ul>{some.map(row)}</ul></section>) : <ul>{shown.map(row)}</ul>}
          {ids.length > 0 && !shown.length && <p className="empty">{t(S.nothing)}</p>}
        </div>
        <div className="list-tools">{tool(words.fresh, <Plus size={16} strokeWidth={1.6} />, add)}{tool(S.copy, <Copy size={16} strokeWidth={1.6} />, () => { copy(id!); }, !id)}{tool(id ? T.drop(nameOf(p, kind, id)) : S.del, <Trash2 size={16} strokeWidth={1.6} />, () => { drop(id!); }, !id || isFixed(doc, id))}</div>
      </div>
      {id ? (
        <div className="entry-form" key={`${doc}/${same.get(`${doc}/${id}`) ?? id}`}>
          <div className="entry-head">
            {art && <Sprite art={artOf(p, doc, id)} size={48} />}
            <div><input ref={nameRef} className="event-name" aria-label={t(T.name)} title={nameField ? t(nameField.label) : undefined} value={String(owner[nameKey] ?? '')} onChange={e => { put(['data', doc, id, nameKey], e.target.value, T.name); }} onBlur={settle} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} /><IdField doc={doc} id={id} onRename={to => { fresh.delete(`${doc}/${id}`); rename(id, to); }} /></div>
          </div>
          {all.filter(visible).map((x, i) => <section key={x.title?.en ?? i}>{x.title && <h3>{t(x.title)}</h3>}{x.help && <p className="help">{t(x.help)}</p>}{x.body?.(id)}{x.fields && <div className="grid"><FieldSet fields={fields} path={['data', doc, id]} only={x.fields} /></div>}</section>)}
        </div>
      ) : <div className="stage none"><p>{t(words.none)}</p><button type="button" onClick={add}><Plus size={14} />{t(words.fresh)}</button></div>}
      {id && <Side name="data-width" start={340} min={280}>{side?.(id)}<section><h3>{t(T.where)}</h3><Uses kind={kind} id={id} />{!usesOf(p, kind, id).length && <p className="muted">{t(usesText(0))}</p>}</section></Side>}
    </div>
  );
}

/** Las pestañas de una sección de datos. */
export function Tabs<K extends string>({ tabs, tab, onTab }: { tabs: Readonly<Record<K, L>>; tab: K; onTab: (k: K) => void }) {
  const t = useT();
  return <div className="work-head"><div className="tabs view-tabs" role="tablist">{(Object.keys(tabs) as K[]).map(k => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { onTab(k); }}>{t(tabs[k])}</button>)}</div></div>;
}
