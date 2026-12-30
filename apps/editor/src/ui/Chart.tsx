// Gráficos de una sola serie: una curva y unas barras. Un solo color, líneas finas y el valor exacto al pasar por encima o con
// las flechas del teclado. Quien no ve el dibujo tiene los mismos números en una tabla.
import type { L } from '@tenfold-studio/core';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useStore } from '../lib/store';
import { useT } from './bits';

type Point = readonly [x: number, y: number];
/** Marcas redondas que cubren de `lo` a `hi`. */
export function ticks(lo: number, hi: number, about = 3): number[] {
  if (hi <= lo) hi = lo + 1;
  const raw = (hi - lo) / about, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(k => k * mag).find(s => s >= raw) ?? raw, out: number[] = [];
  for (let v = Math.floor(lo / step) * step; v < hi + step * 0.999; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}
const useWidth = () => {
  const ref = useRef<HTMLDivElement>(null), [w, setW] = useState(0);
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(([e]) => { setW(Math.floor(e.contentRect.width)); }); ro.observe(el); return () => { ro.disconnect(); }; }, []);
  return [ref, w] as const;
};
const usePlain = () => { const lang = useStore(s => s.lang); return (n: number) => new Intl.NumberFormat(lang, { maximumFractionDigits: 2, notation: Math.abs(n) >= 1e6 ? 'compact' : 'standard' }).format(n); };

interface Props { points: readonly Point[]; x: L; y: L; /** Un valor de x que se está mirando. */ mark?: number; percent?: boolean; height?: number; onPick?: (x: number) => void }
function useReadout(points: readonly Point[], onPick?: (x: number) => void) {
  const [at, setAt] = useState<number | null>(null), i = at === null ? null : Math.min(at, points.length - 1);
  const keys = (e: KeyboardEvent) => {
    const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (by) { e.preventDefault(); setAt(Math.min(points.length - 1, Math.max(0, (i ?? (by > 0 ? -1 : points.length)) + by))); }
    if (e.key === 'Enter' && i !== null) onPick?.(points[i][0]);
  };
  return { i, setAt, keys };
}
function Values({ points, x, y, fmt }: { points: readonly Point[]; x: string; y: string; fmt: (n: number) => string }) {
  return <table className="sr-only"><thead><tr><th>{x}</th><th>{y}</th></tr></thead><tbody>{points.map(([a, b]) => <tr key={a}><td>{a}</td><td>{fmt(b)}</td></tr>)}</tbody></table>;
}
const Tip = ({ left, width, value, label }: { left: number; width: number; value: string; label: string }) => <span className="chart-tip" style={left > width / 2 ? { right: width - left + 10 } : { left: left + 10 }}><strong>{value}</strong><span>{label}</span></span>;

const TOP = 10, BOTTOM = 20;
export function LineChart({ points, x, y, mark, percent, height = 132, onPick }: Props) {
  const t = useT(), plain = usePlain(), fmt = (n: number) => (percent ? `${Math.round(n * 100)} %` : plain(n)), [ref, w] = useWidth(), { i, setAt, keys } = useReadout(points, onPick);
  const ys = points.map(p => p[1]), marks = percent ? [0, 0.5, 1] : ticks(Math.min(0, ...ys), Math.max(...ys, 0)), lo = marks[0] ?? 0, hi = marks.at(-1) ?? 1, left = Math.max(...marks.map(m => fmt(m).length), 1) * 7 + 10, right = 10;
  const x0 = points[0]?.[0] ?? 0, x1 = points.at(-1)?.[0] ?? 1, X = (v: number) => left + (x1 === x0 ? 0.5 : (v - x0) / (x1 - x0)) * (w - left - right), Y = (v: number) => TOP + (1 - (v - lo) / (hi - lo || 1)) * (height - TOP - BOTTOM);
  const find = (e: PointerEvent) => { const at = e.clientX - e.currentTarget.getBoundingClientRect().left; let best = 0; points.forEach((p, k) => { if (Math.abs(X(p[0]) - at) < Math.abs(X(points[best][0]) - at)) best = k; }); return best; };
  const here = mark === undefined ? undefined : points.reduce<Point | undefined>((b, p) => (!b || Math.abs(p[0] - mark) < Math.abs(b[0] - mark) ? p : b), undefined), on = i === null ? undefined : points[i];
  if (!points.length) return <div ref={ref} className="chart" style={{ height }} />;
  return (
    <div ref={ref} className="chart" style={{ height }} data-pick={onPick ? '' : undefined}>
      {w > 0 && <svg width={w} height={height} role="img" tabIndex={0} aria-label={`${t(y)}: ${t(x)} ${x0}, ${fmt(points[0][1])}; ${t(x)} ${x1}, ${fmt(points.at(-1)![1])}`} onKeyDown={keys} onBlur={() => { setAt(null); }}
        onPointerMove={e => { setAt(find(e)); }} onPointerLeave={() => { setAt(null); }} onClick={onPick && (e => { onPick(points[find(e as unknown as PointerEvent)][0]); })}>
        {marks.map(m => <g key={m}><line className="grid-line" x1={left} x2={w - right} y1={Math.round(Y(m)) + 0.5} y2={Math.round(Y(m)) + 0.5} /><text x={left - 8} y={Y(m) + 4} textAnchor="end">{fmt(m)}</text></g>)}
        <text x={left} y={height - 4}>{x0}</text><text x={w - right} y={height - 4} textAnchor="end">{x1}</text><text x={(left + w - right) / 2} y={height - 4} textAnchor="middle">{t(x)}</text>
        <polyline className="data-line" points={points.map(p => `${X(p[0])},${Y(p[1])}`).join(' ')} />
        {here && <circle className="data-dot" cx={X(here[0])} cy={Y(here[1])} r={5} />}
        {on && <><line className="cross" x1={X(on[0])} x2={X(on[0])} y1={TOP} y2={height - BOTTOM} /><circle className="data-dot" cx={X(on[0])} cy={Y(on[1])} r={4} /></>}
      </svg>}
      {on && <Tip left={X(on[0])} width={w} value={fmt(on[1])} label={`${t(x)} ${on[0]}`} />}
      <Values points={points} x={t(x)} y={t(y)} fmt={fmt} />
    </div>
  );
}

export function BarChart({ points, x, y, height = 132 }: Props) {
  const t = useT(), plain = usePlain(), fmt = (n: number) => `${plain(Math.round(n * 1000) / 10)} %`, [ref, w] = useWidth(), { i, setAt, keys } = useReadout(points);
  const top = Math.max(...points.map(p => p[1]), 0.01), marks = ticks(0, top, 2), hi = marks.at(-1)!, left = Math.max(...marks.map(m => fmt(m).length)) * 7 + 6, band = (w - left) / Math.max(1, points.length), bar = Math.min(24, Math.max(1, band - 2)), Y = (v: number) => TOP + (1 - v / hi) * (height - TOP - BOTTOM), base = height - BOTTOM;
  const X = (k: number) => left + band * k + (band - bar) / 2, every = Math.ceil(26 / Math.max(1, band));
  if (!points.length) return <div ref={ref} className="chart" style={{ height }} />;
  return (
    <div ref={ref} className="chart" style={{ height }}>
      {w > 0 && <svg width={w} height={height} role="img" tabIndex={0} aria-label={`${t(y)}: ${points.map(p => `${p[0]}, ${fmt(p[1])}`).join('; ')}`} onKeyDown={keys} onBlur={() => { setAt(null); }} onPointerLeave={() => { setAt(null); }}>
        {marks.map(m => <g key={m}><line className="grid-line" x1={left} x2={w} y1={Math.round(Y(m)) + 0.5} y2={Math.round(Y(m)) + 0.5} /><text x={left - 8} y={Y(m) + 4} textAnchor="end">{fmt(m)}</text></g>)}
        {points.map(([a, b], k) => { const h = base - Y(b), r = Math.min(4, h, bar / 2); return (
          <g key={a} onPointerMove={() => { setAt(k); }}>
            <rect x={left + band * k} y={TOP} width={band} height={height - TOP} fill="transparent" />
            {b > 0 && <path className="data-bar" data-on={i === k || undefined} d={`M${X(k)} ${base}V${base - h + r}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}V${base}Z`} />}
            {k % every === 0 && <text x={left + band * (k + 0.5)} y={height - 4} textAnchor="middle">{a}</text>}
          </g>); })}
      </svg>}
      {i !== null && <Tip left={left + band * (i + 0.5)} width={w} value={fmt(points[i][1])} label={`${points[i][0]} ${t(x).toLowerCase()}`} />}
      <Values points={points} x={t(x)} y={t(y)} fmt={fmt} />
    </div>
  );
}
/** Una curva chica, sin ejes, para una fila de una tabla. */
export function Spark({ points, mark }: { points: readonly Point[]; mark?: number }) {
  const W = 96, H = 24, ys = points.map(p => p[1]), lo = Math.min(...ys, 0), hi = Math.max(...ys, lo + 1), x0 = points[0]?.[0] ?? 0, x1 = points.at(-1)?.[0] ?? 1;
  const X = (v: number) => 4 + (v - x0) / (x1 - x0 || 1) * (W - 8), Y = (v: number) => 4 + (1 - (v - lo) / (hi - lo)) * (H - 8), here = points.find(p => p[0] >= (mark ?? Infinity));
  return <svg className="spark" width={W} height={H} aria-hidden><polyline className="data-line" points={points.map(p => `${X(p[0])},${Y(p[1])}`).join(' ')} />{here && <circle className="data-dot" cx={X(here[0])} cy={Y(here[1])} r={4} />}</svg>;
}
