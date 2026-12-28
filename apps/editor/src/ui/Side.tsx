import { useState, type ReactNode } from 'react';

const MAX = 760;
/** El panel de la derecha, que se ensancha arrastrando su borde. Recuerda su ancho (`name`: cada tipo de pantalla, el suyo). */
export function Side({ children, name = 'side-width', start = 380, min: MIN = 320 }: { children: ReactNode; name?: string; start?: number; min?: number }) {
  const [width, setWidth] = useState(() => Math.min(MAX, Math.max(MIN, Number(localStorage.getItem(name)) || start)));
  return (
    <aside className="side-panel" style={{ width }}>
      <span className="grip" onPointerDown={e => { e.preventDefault(); const x = e.clientX, el = e.currentTarget; el.setPointerCapture(e.pointerId); el.onpointermove = m => { setWidth(Math.min(MAX, Math.max(MIN, width + x - m.clientX))); }; el.onpointerup = m => { el.onpointermove = el.onpointerup = null; localStorage.setItem(name, String(Math.min(MAX, Math.max(MIN, width + x - m.clientX)))); }; }} />
      <div className="side-body">{children}</div>
    </aside>
  );
}
