// Buscar y hacer (Cmd/Ctrl+K): secciones, mapas, eventos, fichas, ajustes y acciones, todo en una lista.
import { DOC_NAMES, DOCS, l, mapIds, MANIFEST_FIELDS, OPTIONS_FIELDS, type Fields, type ImageArt, type L, type Path, type Project, type RefKind } from '@tenfold-studio/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DOC_LABELS, S, SECTION_TABS, SECTIONS } from '../lib/strings';
import { closeProject, go, openProject, play, redo, save, setTheme, undo, useStore, type SectionId, type State } from '../lib/store';
import { plain, score } from '../lib/search';
import { nameOf } from '../lib/values';
import { openMap, reveal } from '../lib/work';
import { artOf, Sprite, useProject, useT } from './bits';

interface Hit { key: string; name: string; kind: string; art?: ImageArt | null; run: () => void }
const T = { action: l('Acción', 'Action'), section: l('Sección', 'Section'), map: l('Mapa', 'Map'), event: l('Evento', 'Event'), plugin: l('Plugin', 'Plugin'), setting: l('Ajuste', 'Setting'), open: l('Abrir otro proyecto', 'Open another project'), close: l('Cerrar el proyecto', 'Close the project'), light: l('Tema claro', 'Light theme'), dark: l('Tema oscuro', 'Dark theme') };

function settingHits(fields: Fields, path: Path, tab: 'game' | 'options', t: (x: L) => string): Hit[] {
  return Object.entries(fields).flatMap(([k, f]): Hit[] => (f.kind === 'internal' ? [] : f.kind === 'object' ? settingHits(f.fields, [...path, k], tab, t) : [{ key: [...path, k].join('/'), name: t(f.label), kind: t(T.setting), run: () => { go('settings', { tab, focus: [...path, k].join('/') }); } }]));
}
function index(p: Project, t: (x: L) => string): Hit[] {
  const sections = Object.keys(SECTIONS) as SectionId[];
  return [
    ...([[S.play, () => { void play(); }], [S.save, () => { void save(); }], [S.export, () => { useStore.setState({ exporting: true }); }], [S.undo, undo], [S.redo, redo], [T.open, () => { void openProject(); }], [T.close, () => { void closeProject(); }], [T.light, () => { setTheme('light'); }], [T.dark, () => { setTheme('dark'); }]] as const).map(([name, run]) => ({ key: `do:${name.en}`, name: t(name), kind: t(T.action), run })),
    ...sections.map(id => ({ key: `go:${id}`, name: t(SECTIONS[id].name), kind: t(T.section), run: () => { go(id); } })),
    ...Object.entries(SECTION_TABS).flatMap(([id, tabs]) => (Object.entries(tabs) as [State['tab'], L][]).map(([tab, name]) => ({ key: `tab:${id}/${tab}`, name: t(name), kind: t(SECTIONS[id as SectionId].name), run: () => { go(id as SectionId, { tab }); } }))),
    ...mapIds(p).flatMap(id => [{ key: `map:${id}`, name: p.maps[id].meta.name, kind: t(T.map), run: () => { go('maps'); openMap(id); } }, ...p.maps[id].events.map((e, i) => ({ e, i })).filter(({ e }) => e.name).map(({ e, i }) => ({ key: `event:${id}:${e.id}`, name: e.name, kind: `${t(T.event)}, ${p.maps[id].meta.name}`, run: () => { reveal(['maps', id, 'events', i]); } }))]),
    ...DOC_NAMES.flatMap(doc => (DOCS[doc].shape === 'many' ? Object.keys(p.data[doc]).map(id => ({ key: `${doc}:${id}`, name: nameOf(p, (DOCS[doc] as { ref: RefKind }).ref, id), kind: t(DOC_LABELS[doc]), art: artOf(p, doc, id), run: () => { if (!reveal(['data', doc, id])) go(sections.find(s => SECTIONS[s].docs.includes(doc))!); } })) : [])),
    ...(['music', 'sfx'] as const).flatMap(kind => Object.keys(p.data.audio[kind]).map(id => ({ key: `${kind}:${id}`, name: id, kind: t(SECTION_TABS.sound[kind]), run: () => { reveal(['data', 'audio', kind, id]); } }))),
    ...Object.entries(p.plugins).map(([id, x]) => ({ key: `plugin:${id}`, name: x.name, kind: t(T.plugin), run: () => { reveal(['plugins', id]); } })),
    ...settingHits(MANIFEST_FIELDS, ['manifest'], 'game', t), ...settingHits(OPTIONS_FIELDS, ['data', 'options'], 'options', t),
  ];
}

export function Palette() {
  const t = useT(), p = useProject(), lang = useStore(s => s.lang), [query, setQuery] = useState(''), [sel, setSel] = useState(0), ref = useRef<HTMLDialogElement>(null), list = useRef<HTMLUListElement>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const all = useMemo(() => index(p, t), [p, lang]), q = plain(query.trim());
  const hits = useMemo(() => (q ? all.map(h => ({ h, n: score(h.name, q) || score(h.kind, q) * 0.1 })).filter(x => x.n > 0).sort((a, b) => b.n - a.n).map(x => x.h) : all).slice(0, 40), [all, q]);
  const close = () => { useStore.setState({ palette: false }); };
  useEffect(() => { ref.current?.showModal(); }, []);
  useEffect(() => { list.current?.children[sel]?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  const run = (h: Hit | undefined) => { if (h) { close(); h.run(); } };
  return (
    <dialog ref={ref} className="palette" aria-label={t(S.search)} onCancel={e => { e.preventDefault(); close(); }} onMouseDown={e => { if (e.target === ref.current) close(); }}>
      <input autoFocus value={query} placeholder={t(S.search)} aria-label={t(S.search)} role="combobox" aria-expanded aria-controls="hits" aria-activedescendant={hits[sel] && `hit-${sel}`}
        onChange={e => { setQuery(e.target.value); setSel(0); }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (hits.length) setSel((sel + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length); }
          if (e.key === 'Enter') { e.preventDefault(); run(hits[sel]); }
        }} />
      <ul id="hits" ref={list} role="listbox">{hits.map((h, i) => <li key={h.key} id={`hit-${i}`} role="option" aria-selected={i === sel} onMouseMove={() => { setSel(i); }} onClick={() => { run(h); }}><span className="hit-art">{h.art && <Sprite art={h.art} size={24} />}</span><span>{h.name}</span><span className="muted">{h.kind}</span></li>)}</ul>
      {!hits.length && <p className="empty">{t(S.nothing)}</p>}
    </dialog>
  );
}
