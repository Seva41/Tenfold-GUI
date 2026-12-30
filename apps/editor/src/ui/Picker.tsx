// Una lista para elegir algo, con búsqueda y teclado: comandos, condiciones, plantillas de eventos…
import type { L } from '@tenfold-studio/core';
import { useEffect, useRef, useState } from 'react';
import { S } from '../lib/strings';
import { plain, score } from '../lib/search';
import { Icon, useT } from './bits';

export interface Choice { id: string; label: L; icon: string; help?: L; group?: L }
export function Picker({ title, choices, onPick, onClose }: { title: L; choices: readonly Choice[]; onPick: (id: string) => void; onClose: () => void }) {
  const t = useT(), ref = useRef<HTMLDialogElement>(null), list = useRef<HTMLUListElement>(null), [query, setQuery] = useState(''), [sel, setSel] = useState(0), q = plain(query.trim());
  const hits = q ? choices.map(c => ({ c, n: score(t(c.label), q) || (c.help ? score(t(c.help), q) * 0.2 : 0) })).filter(x => x.n > 0).sort((a, b) => b.n - a.n).map(x => x.c) : choices;
  useEffect(() => { ref.current?.showModal(); }, []);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  const pick = (c: Choice | undefined) => { if (c) { onClose(); onPick(c.id); } };
  return (
    <dialog ref={ref} className="palette picker-dialog" aria-label={t(title)} onCancel={e => { e.preventDefault(); onClose(); }} onMouseDown={e => { if (e.target === ref.current) onClose(); }}>
      <input autoFocus value={query} placeholder={t(title)} aria-label={t(title)} role="combobox" aria-expanded aria-controls="choices" onChange={e => { setQuery(e.target.value); setSel(0); }}
        onKeyDown={e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (hits.length) setSel((sel + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length); } if (e.key === 'Enter') { e.preventDefault(); pick(hits[sel]); } }} />
      <ul id="choices" ref={list} role="listbox">{hits.map((c, i) => (
        <li key={c.id} role="option" aria-selected={i === sel} data-id={c.id} data-first={!q && c.group && c.group !== hits[i - 1]?.group ? t(c.group) : undefined} onMouseMove={() => { setSel(i); }} onClick={() => { pick(c); }}><Icon name={c.icon} /><span>{t(c.label)}</span>{c.help && <span className="muted">{t(c.help)}</span>}</li>
      ))}</ul>
      {!hits.length && <p className="empty">{t(S.nothing)}</p>}
    </dialog>
  );
}
