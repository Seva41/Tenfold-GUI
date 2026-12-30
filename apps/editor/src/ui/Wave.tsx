// La onda de una pista, con su bucle: se arrastran los bordes, y un clic en cualquier parte suena desde ahí.
import { l } from '@tenfold-studio/core';
import { useEffect, useRef, useState } from 'react';
import { peaksOf, playBuffer, soundAt, usePlaying } from '../lib/audio';
import { useT } from './bits';

const T = { wave: l('Onda de la pista. Haz clic para escuchar desde ese punto.', 'Track waveform. Click to play from that point.'), start: l('Principio del bucle', 'Loop start'), end: l('Fin del bucle', 'Loop end') };
interface Props { id: string; buffer: AudioBuffer; gain: number; loop: [number, number] | null; onLoop?: (loop: [number, number], key: string) => void }
let drags = 0;

export function Wave({ id, buffer, gain, loop, onLoop }: Props) {
  const t = useT(), ref = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), head = useRef<HTMLElement>(null), [width, setWidth] = useState(0), playing = usePlaying(s => s.id === id), total = buffer.duration;
  useEffect(() => { const el = box.current!, ro = new ResizeObserver(() => { setWidth(el.clientWidth); }); ro.observe(el); return () => { ro.disconnect(); }; }, []);
  useEffect(() => {
    const c = ref.current;
    if (!c || !width) return;
    const n = Math.floor(width / 3), peaks = peaksOf(buffer, n), H = 88, css = getComputedStyle(c), ctx = c.getContext('2d')!;
    c.width = width * 2; c.height = H * 2;
    ctx.scale(2, 2);
    peaks.forEach((v, i) => { const s = i / n * total, h = Math.max(1, v * (H - 8)); ctx.fillStyle = !loop || (s >= loop[0] && s < loop[1]) ? css.getPropertyValue('--wave') : css.getPropertyValue('--wave-off'); ctx.fillRect(i * 3, (H - h) / 2, 2, h); });
  }, [buffer, width, loop?.[0], loop?.[1], total]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => { if (head.current) head.current.style.left = `${Math.min(100, soundAt() / total * 100)}%`; raf = requestAnimationFrame(tick); };
    tick();
    return () => { cancelAnimationFrame(raf); };
  }, [playing, total]);
  const secondAt = (x: number) => { const r = box.current!.getBoundingClientRect(); return Math.min(total, Math.max(0, (x - r.left) / r.width * total)); };
  const move = (i: 0 | 1, s: number, key: string) => { if (!loop) return; const next: [number, number] = [...loop]; next[i] = Math.round(Math.min(i ? total : loop[1] - 0.05, Math.max(i ? loop[0] + 0.05 : 0, s)) * 1000) / 1000; onLoop?.(next, key); };
  const edge = (i: 0 | 1) => loop && <span className="wave-edge" role="slider" tabIndex={0} aria-label={t(i ? T.end : T.start)} aria-valuemin={0} aria-valuemax={total} aria-valuenow={loop[i]} aria-valuetext={`${loop[i].toFixed(2)} s`} style={{ left: `${loop[i] / total * 100}%` }}
    onKeyDown={e => { const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (d) { e.preventDefault(); move(i, loop[i] + d * (e.shiftKey ? 0.1 : 0.01), `wave/${id}/${i}`); } }}
    onPointerDown={e => { e.stopPropagation(); const el = e.currentTarget, key = `!wave${++drags}`; el.setPointerCapture(e.pointerId); el.onpointermove = m => { move(i, secondAt(m.clientX), key); }; el.onpointerup = () => { el.onpointermove = el.onpointerup = null; }; }} />;
  return (
    <div className="wave" ref={box} role="group" aria-label={t(T.wave)} onPointerDown={e => { if (e.button === 0) playBuffer(buffer, { id, gain, at: secondAt(e.clientX), ...(loop ? { loop } : {}) }); }}>
      <canvas ref={ref} />{playing && <i ref={head} className="wave-head" />}{onLoop && edge(0)}{onLoop && edge(1)}
    </div>
  );
}
