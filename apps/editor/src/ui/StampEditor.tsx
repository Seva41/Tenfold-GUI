// Un dibujo de píxeles hecho a mano: filas de letras y a qué color corresponde cada una. El punto es transparente.
import { l, type CutawayShape } from '@tenfold-studio/core';
import { Eraser, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { S } from '../lib/strings';
import { change } from '../lib/store';
import { at } from '../lib/values';
import { now } from '../lib/work';
import { useT } from './bits';
import { NumberBox } from './Form';

type Stamp = NonNullable<CutawayShape['stamp']>;
type Path = readonly (string | number)[];
const T = { draw: l('Pintar un dibujo de píxeles', 'Paint a pixel drawing'), rubber: l('Borrador', 'Eraser'), add: l('Agregar un color', 'Add a color'), color: l('Color', 'Color'), width: l('Ancho', 'Width'), height: l('Alto', 'Height'), edit: l('Cambiar este color', 'Change this color') };
const MAX = 48, LETTERS = 'abcdefghijklmnopqrstuvwxyz', hex = (c: readonly number[]) => `#${c.map(n => n.toString(16).padStart(2, '0')).join('')}`;
let strokes = 0;

export function StampEditor({ path, value }: { path: Path; value: Stamp }) {
  const t = useT(), ref = useRef<HTMLCanvasElement>(null), inks = Object.keys(value.pal), [ink, setInk] = useState(inks[0] ?? '.'), stroke = useRef(''), h = value.rows.length, w = Math.max(1, ...value.rows.map(r => r.length)), cell = Math.max(6, Math.floor(280 / Math.max(w, h)));
  const edit = (fn: (s: Stamp) => void, key?: string) => { change(T.draw, p => { const s = at(p, path) as Stamp | undefined; if (s) fn(s); }, key); };
  useEffect(() => {
    const c = ref.current!, ctx = c.getContext('2d')!;
    c.width = w; c.height = h;
    value.rows.forEach((r, y) => { [...r].forEach((k, x) => { const q = value.pal[k] as readonly number[] | undefined; if (q) { ctx.fillStyle = hex(q); ctx.fillRect(x, y, 1, 1); } }); });
  }, [value, w, h]);
  const paint = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * w), y = Math.floor((e.clientY - r.top) / r.height * h);
    if (x < 0 || y < 0 || x >= w || y >= h || ((at(now(), path) as Stamp).rows[y][x] ?? '.') === ink) return;
    edit(s => { const row = s.rows[y].padEnd(w, '.'); s.rows[y] = row.slice(0, x) + ink + row.slice(x + 1); }, stroke.current);
  };
  const size = (nw: number, nh: number) => { edit(s => { s.rows = Array.from({ length: nh }, (_, y) => (s.rows[y] ?? '').slice(0, nw).padEnd(nw, '.')); }); };
  const add = () => { const k = [...LETTERS].find(x => !(x in value.pal)); if (k) { edit(s => { s.pal[k] = [128, 128, 128]; }); setInk(k); } };
  return (
    <div className="stamp">
      <canvas ref={ref} className="stamp-grid" style={{ width: w * cell, height: h * cell, backgroundSize: `${cell * 2}px ${cell * 2}px` }} role="img" aria-label={t(T.draw)}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); stroke.current = `!stamp${++strokes}`; paint(e); }} onPointerMove={e => { if (e.buttons & 1) paint(e); }} />
      <div className="chips" role="radiogroup" aria-label={t(T.color)}>
        <button type="button" className="icon" role="radio" aria-checked={ink === '.'} title={t(T.rubber)} aria-label={t(T.rubber)} onClick={() => { setInk('.'); }}><Eraser size={16} /></button>
        {inks.map(k => <button key={k} type="button" className="ink" role="radio" aria-checked={ink === k} aria-label={`${t(T.color)} ${hex(value.pal[k])}`} onClick={() => { setInk(k); }}><i style={{ background: hex(value.pal[k]) }} /></button>)}
        {inks.length < LETTERS.length && <button type="button" className="icon" title={t(T.add)} aria-label={t(T.add)} onClick={add}><Plus size={16} /></button>}
        {ink in value.pal && <input type="color" title={t(T.edit)} aria-label={t(T.edit)} value={hex(value.pal[ink])} onChange={e => { const v = e.target.value; edit(s => { s.pal[ink] = [1, 3, 5].map(i => Number.parseInt(v.slice(i, i + 2), 16)) as [number, number, number]; }, `stamp-${ink}`); }} />}
      </div>
      <div className="chips"><span className="numbers"><span className="unit">{t(T.width)}</span><NumberBox label={t(T.width)} field={{ kind: 'number', label: T.width, int: true, min: 1, max: MAX }} value={w} onValue={n => { if (n) size(n, h); }} /></span><span className="numbers"><span className="unit">{t(T.height)}</span><NumberBox label={t(T.height)} field={{ kind: 'number', label: T.height, int: true, min: 1, max: MAX }} value={h} onValue={n => { if (n) size(w, n); }} /></span>
        <button type="button" className="quiet" onClick={() => { edit(s => { s.rows = s.rows.map(r => '.'.repeat(r.length)); }); }}>{t(S.clear)}</button></div>
    </div>
  );
}
