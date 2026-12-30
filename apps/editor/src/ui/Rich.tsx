// Un texto del juego: se escribe con botones para los colores y las teclas, y abajo se ve como saldrá.
import { l, type L } from '@tenfold-studio/core';
import { useRef } from 'react';
import { parseText, TEXT_COLORS } from 'tenfold-engine/text/markup';
import { useProject, useT } from './bits';

const T = { color: l('Color', 'Color'), hero: l('Nombre del protagonista', 'Hero’s name'), keys: l('Botón…', 'Button…'), preview: l('Vista previa', 'Preview') };
const KEYS: [string, L][] = [['ok', l('Aceptar', 'Confirm')], ['cancel', l('Cancelar', 'Cancel')], ['menu', l('Menú', 'Menu')], ['run', l('Correr', 'Run')], ['move', l('Moverse', 'Move')]];
export function Rich({ id, value, onValue }: { id: string; value: string; onValue: (v: string) => void }) {
  const t = useT(), p = useProject(), ref = useRef<HTMLTextAreaElement>(null), lead = p.manifest.start.party[0], hero = (lead && p.data.actors[lead]?.name) || '…';
  /** Pone algo alrededor de lo seleccionado, o donde está el cursor. */
  const wrap = (a: string, b = '') => {
    const el = ref.current!, { selectionStart: s, selectionEnd: e } = el;
    onValue(value.slice(0, s) + a + value.slice(s, e) + b + value.slice(e));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(s + a.length, e + a.length); });
  };
  const show = /[\\{<]/.test(value), names = Object.fromEntries(KEYS.map(([k, n]) => [k, t(n)]));
  return (
    <div className="rich">
      <textarea ref={ref} id={id} rows={3} value={value} onChange={e => { onValue(e.target.value); }} />
      <div className="rich-tools">
        {Object.entries(TEXT_COLORS).filter(([n]) => n !== '0').map(([n, c]) => <button key={n} type="button" className="swatch" aria-label={`${t(T.color)} ${n}`} onMouseDown={e => { e.preventDefault(); }} onClick={() => { wrap(`\\C[${n}]`, '\\C[0]'); }}><i style={{ background: c }} /></button>)}
        <button type="button" className="quiet" onMouseDown={e => { e.preventDefault(); }} onClick={() => { wrap('\\N[1]'); }}>{t(T.hero)}</button>
        <select aria-label={t(T.keys)} value="" onChange={e => { wrap(`{${e.target.value}}`); }}><option value="">{t(T.keys)}</option>{KEYS.map(([k, n]) => <option key={k} value={k}>{t(n)}</option>)}</select>
      </div>
      {show && <p className="rich-preview" aria-label={t(T.preview)}>{parseText(value, hero).lines.map((line, i) => <span key={i}>{line.map((s, k) => <span key={k} style={{ color: s.color }}>{s.text.split(/(\{\w+\})/).map((x, j) => { const n = names[x.slice(1, -1)]; return n && x[0] === '{' ? <kbd key={j}>{n}</kbd> : x; })}</span>)}</span>)}</p>}
    </div>
  );
}
