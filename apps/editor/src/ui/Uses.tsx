// Dónde se usa algo, con un clic para ir a cada lugar.
import { Describe, DOCS, l, usesOf, type DocName, type L, type Path, type RefKind } from '@tenfold-studio/core';
import { useMemo } from 'react';
import { DOC_LABELS } from '../lib/strings';
import { useStore } from '../lib/store';
import { reveal } from '../lib/work';
import { useProject, useT } from './bits';

const T = { where: l('Dónde se usa', 'Where it’s used') };
export const usesText = (n: number): L => l(n === 1 ? '1 uso' : `${n} usos`, n === 1 ? '1 use' : `${n} uses`);

export function Uses({ kind, id }: { kind: RefKind; id: string }) {
  const p = useProject(), t = useT(), lang = useStore(s => s.lang), words = useMemo(() => new Describe(p, lang), [p, lang]), list = useMemo(() => usesOf(p, kind, id), [p, kind, id]);
  if (!list.length) return null;
  // Una ficha se nombra con lo que es: «Grupos de enemigos › Cueva».
  const place = (path: Path) => { const doc = path[0] === 'data' ? path[1] as DocName : undefined; return !doc ? words.place(path) : DOCS[doc].shape === 'many' ? `${t(DOC_LABELS[doc])} › ${words.place(path)}` : t(DOC_LABELS[doc]); };
  // Varios usos en el mismo lugar son una sola línea.
  const places = new Map<string, { path: Path; n: number }>();
  for (const path of list) { const k = place(path), had = places.get(k); places.set(k, { path: had?.path ?? path, n: (had?.n ?? 0) + 1 }); }
  return <ul className="uses" aria-label={t(T.where)}>{[...places].map(([k, { path, n }]) => <li key={k}><button type="button" className="link" onClick={() => { reveal(path); }}>{k}</button>{n > 1 && <span className="muted">{t(usesText(n))}</span>}</li>)}</ul>;
}
