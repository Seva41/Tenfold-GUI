// Un tema de una página de ajustes: su nombre y para qué sirve a la izquierda, y sus campos al lado.
import type { L } from '@tenfold-studio/core';
import type { ReactNode } from 'react';
import { useT } from './bits';

export function Group({ title, help, children }: { title: L; help?: L; children: ReactNode }) {
  const t = useT();
  return <section className="setting"><div><h2>{t(title)}</h2>{help && <p>{t(help)}</p>}</div><div className="panel">{children}</div></section>;
}
