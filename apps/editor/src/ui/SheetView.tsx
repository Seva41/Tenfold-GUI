// La hoja de un tileset, para elegir tiles arrastrando: en la paleta de pintar, al elegir un gráfico y en su propio editor.
import { tileXY, type TileProps } from '@tenfold-studio/core';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { imageNow } from '../lib/draw';
import { useStore } from '../lib/store';
import { useProject } from './bits';
import { regionColor } from './MapCanvas';

export interface Pick { tile: number; w: number; h: number }
/** `only`: muestra un solo tile, de `size` de lado. `marks`: dibuja encima lo que hereda cada tile. */
export function SheetView({ set, selection, onSelect, only, size = 32, marks }: { set: string; selection?: Pick | null; onSelect?: (p: Pick) => void; only?: number; size?: number; marks?: boolean }) {
  const p = useProject(), at = useStore(s => s.assetsAt), s = p.data.tilesets[set], ref = useRef<HTMLCanvasElement>(null), from = useRef<[number, number] | null>(null), [, redraw] = useState(0);
  const cols = only === undefined ? s?.columns ?? 1 : 1, rows = only === undefined && s ? Math.ceil(s.count / s.columns) : 1;
  useEffect(() => {
    const c = ref.current, img = s && imageNow(s.image, at, () => { redraw(n => n + 1); });
    if (!c) return;
    c.width = cols * size * 2; c.height = rows * size * 2;
    const ctx = c.getContext('2d')!;
    ctx.scale(2, 2); ctx.imageSmoothingEnabled = false;
    if (!img) return;
    for (let i = 0; i < (only === undefined ? s.count : 1); i++) {
      const n = only ?? i, x = i % cols * size, y = Math.floor(i / cols) * size, q: TileProps | undefined = marks ? s.props[n] : undefined;
      ctx.drawImage(img, ...tileXY(s, n), s.tile, s.tile, x, y, size, size);
      if (!q) continue;
      const b = size / 8;
      if (q.region) { ctx.fillStyle = regionColor(q.region, 0.45); ctx.fillRect(x, y, size, size); }
      if (q.brush) { ctx.fillStyle = 'rgb(60 190 80 / .45)'; ctx.fillRect(x, y, size, size); }
      if (q.solid === 15) { ctx.fillStyle = 'rgb(214 40 40 / .5)'; ctx.fillRect(x, y, size, size); } else if (q.solid !== undefined) {
        ctx.fillStyle = 'rgb(255 60 60 / .95)';
        if (q.solid & 1) ctx.fillRect(x, y + size - b, size, b);
        if (q.solid & 2) ctx.fillRect(x, y, b, size);
        if (q.solid & 4) ctx.fillRect(x + size - b, y, b, size);
        if (q.solid & 8) ctx.fillRect(x, y, size, b);
        if (!q.solid) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x + size / 2, y + size / 2, size / 4, 0, 7); ctx.stroke(); }
      }
      if (q.counter) { ctx.fillStyle = 'rgb(230 150 20 / .95)'; ctx.fillRect(x + size - 2 * b, y, 2 * b, 2 * b); }
      if (q.above) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(x + size / 2, y + b); ctx.lineTo(x + size / 2 + 2 * b, y + 3 * b); ctx.lineTo(x + size / 2 - 2 * b, y + 3 * b); ctx.fill(); }
    }
  });
  const cell = (e: PointerEvent): [number, number] => { const r = ref.current!.getBoundingClientRect(); return [Math.min(cols - 1, Math.max(0, Math.floor((e.clientX - r.left) / size))), Math.min(rows - 1, Math.max(0, Math.floor((e.clientY - r.top) / size)))]; };
  const select = (a: [number, number], b: [number, number]) => { const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]); onSelect?.({ tile: y * cols + x, w: Math.abs(a[0] - b[0]) + 1, h: Math.abs(a[1] - b[1]) + 1 }); };
  const box = selection && { left: selection.tile % cols * size, top: Math.floor(selection.tile / cols) * size, width: selection.w * size, height: selection.h * size };
  return (
    <span className="sheet-view" data-pick={onSelect ? '' : undefined} style={{ width: cols * size, height: rows * size }}
      onPointerDown={onSelect && (e => { if (e.button) return; from.current = cell(e); e.currentTarget.setPointerCapture(e.pointerId); select(from.current, from.current); })} onPointerMove={onSelect && (e => { if (from.current) select(from.current, cell(e)); })} onPointerUp={() => { from.current = null; }} onPointerCancel={() => { from.current = null; }}>
      <canvas ref={ref} style={{ width: cols * size, height: rows * size }} />{box && <i style={box} />}
    </span>
  );
}
