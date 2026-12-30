// La melodía de una sección, como en un rollo de pianola: el tiempo a lo ancho y la altura hacia arriba. Clic y arrastrar pone
// una nota y su largo; clic sobre una la quita; arrastrarla la mueve, y desde su final la alarga. Con el teclado: flechas para
// moverse, Enter para poner o quitar, y Mayús con las flechas para el largo.
import { cutNote, EMPTY_BAR, l, noteName, notesOf, putNote, scaleOf, STEPS, type Note } from '@tenfold-studio/core';
import { useEffect, useMemo, useRef, useState, type PointerEvent as Pointer } from 'react';
import { ping } from '../lib/audio';
import { useT } from './bits';

const T = { roll: l('Melodía: haz clic y arrastra para poner una nota', 'Melody: click and drag to place a note'), at: l('Compás', 'Bar') };
const ROW = 13, KEYS = 44, LOW = 57, HIGH = 84, MIN_STEP = 10;
interface Props { bars: number; lead: readonly string[] | undefined; chords: readonly string[]; scale: string; onLead: (bars: string[], key: string) => void; /** Paso que suena ahora (−1: ninguno). */ head: () => number; playing: boolean }
type Held = { bar: number; note: Note; mode: 'new' | 'move' | 'size'; grab: number; from: string[]; moved: boolean; key: string };
let strokes = 0;

export function PianoRoll({ bars, lead, chords, scale, onLead, head, playing }: Props) {
  const t = useT(), box = useRef<HTMLDivElement>(null), ref = useRef<HTMLCanvasElement>(null), line = useRef<HTMLElement>(null), held = useRef<Held | null>(null), size = useRef(2), [width, setWidth] = useState(0), [cursor, setCursor] = useState<{ step: number; midi: number } | null>(null), [focus, setFocus] = useState(false);
  // La melodía se repite si dura menos que la sección: las vueltas se ven más claras, y al tocarlas pasan a ser propias.
  const full = useMemo(() => Array.from({ length: bars }, (_, b) => (lead?.length ? lead[b % lead.length] : EMPTY_BAR)), [bars, lead]), own = lead?.length ?? 0;
  const notes = useMemo(() => full.flatMap((s, bar) => notesOf(s).map(n => ({ bar, ...n }))), [full]);
  const [lo, hi] = useMemo(() => { const all = notes.map(n => n.midi); return [Math.min(LOW, ...all.map(m => m - 2)), Math.max(HIGH, ...all.map(m => m + 2))]; }, [notes]), rows = hi - lo + 1, step = Math.max(MIN_STEP, Math.floor(width / (bars * STEPS))), W = bars * STEPS * step, H = rows * ROW;
  useEffect(() => { const el = box.current!, ro = new ResizeObserver(() => { setWidth(el.clientWidth - KEYS); }); ro.observe(el); return () => { ro.disconnect(); }; }, []);
  // Al abrir una sección se ve donde están sus notas.
  useEffect(() => { const el = box.current!, mid = notes.length ? notes.reduce((n, x) => n + x.midi, 0) / notes.length : 71; el.scrollTop = (hi - mid) * ROW - el.clientHeight / 2; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const c = ref.current;
    if (!c || !width) return;
    const css = getComputedStyle(c), v = (n: string) => css.getPropertyValue(n), ctx = c.getContext('2d')!, inKey = new Set(scaleOf(scale)), dpr = devicePixelRatio;
    c.width = W * dpr; c.height = H * dpr;
    ctx.scale(dpr, dpr);
    for (let m = lo; m <= hi; m++) { ctx.fillStyle = inKey.has(noteName(m).replace(/-?\d+$/, '')) ? v('--roll') : v('--roll-off'); ctx.fillRect(0, (hi - m) * ROW, W, ROW); if (m % 12 === 0) { ctx.fillStyle = v('--roll-line'); ctx.fillRect(0, (hi - m + 1) * ROW - 1, W, 1); } }
    for (let i = 0; i <= bars * STEPS; i += 4) { ctx.fillStyle = i % STEPS ? v('--roll-line') : v('--roll-bar'); ctx.fillRect(i * step, 0, 1, H); }
    for (const n of notes) { ctx.globalAlpha = n.bar < own ? 1 : 0.4; ctx.fillStyle = v('--mark'); ctx.beginPath(); ctx.roundRect((n.bar * STEPS + n.step) * step + 1, (hi - n.midi) * ROW + 1, n.len * step - 2, ROW - 2, 3); ctx.fill(); }
    ctx.globalAlpha = 1;
    if (cursor && focus) { ctx.strokeStyle = v('--accent'); ctx.lineWidth = 2; ctx.strokeRect(cursor.step * step + 1, (hi - cursor.midi) * ROW + 1, step * size.current - 2, ROW - 2); }
  });
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => { const s = head(), el = line.current; if (el) { el.hidden = s < 0; el.style.transform = `translateX(${s * step}px)`; } raf = requestAnimationFrame(tick); };
    tick();
    return () => { cancelAnimationFrame(raf); };
  }, [playing, head, step]);

  const at = (e: { clientX: number; clientY: number }) => { const r = ref.current!.getBoundingClientRect(), x = (e.clientX - r.left) / step; return { x, step: Math.min(bars * STEPS - 1, Math.max(0, Math.floor(x))), midi: Math.min(hi, Math.max(lo, hi - Math.floor((e.clientY - r.top) / ROW))) }; };
  const write = (from: readonly string[], bar: number, text: string, key: string) => { onLead(from.with(bar, text), key); };
  const down = (e: Pointer<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = at(e), bar = Math.floor(p.step / STEPS), s = p.step % STEPS, hit = notesOf(full[bar]).find(n => n.midi === p.midi && s >= n.step && s < n.step + n.len), key = `!roll${++strokes}`;
    setCursor({ step: p.step, midi: p.midi });
    if (hit) { const end = bar * STEPS + hit.step + hit.len - p.x < 0.45 && hit.len > 1; held.current = { bar, note: hit, mode: end ? 'size' : 'move', grab: s - hit.step, from: full.with(bar, cutNote(full[bar], hit.step)), moved: false, key }; ping(hit.midi); return; }
    const note: Note = { step: s, len: Math.min(size.current, STEPS - s), midi: p.midi };
    held.current = { bar, note, mode: 'new', grab: 0, from: [...full], moved: false, key };
    write(full, bar, putNote(full[bar], note), key); ping(p.midi);
  };
  const drag = (e: Pointer<HTMLCanvasElement>) => {
    const h = held.current;
    if (!h) return;
    const p = at(e), s = p.step - h.bar * STEPS, next = h.mode === 'move' ? { ...h.note, midi: p.midi, step: Math.min(STEPS - h.note.len, Math.max(0, s - h.grab)) } : { ...h.note, len: Math.min(STEPS - h.note.step, Math.max(1, s - h.note.step + 1)) };
    if (h.mode === 'new' && !h.moved && s === h.note.step) return;
    if (next.midi === h.note.midi && next.step === h.note.step && next.len === h.note.len) return;
    if (next.midi !== h.note.midi) ping(next.midi);
    h.note = next; h.moved = true;
    if (h.mode !== 'move') size.current = next.len;
    write(h.from, h.bar, putNote(h.from[h.bar], next), h.key);
  };
  const up = () => { const h = held.current; held.current = null; if (h?.mode === 'move' && !h.moved) write(h.from, h.bar, h.from[h.bar], h.key); };
  const key = (e: React.KeyboardEvent) => {
    const c = cursor ?? { step: 0, midi: 72 }, move = (dx: number, dy: number) => { const next = { step: Math.min(bars * STEPS - 1, Math.max(0, c.step + dx)), midi: Math.min(hi, Math.max(lo, c.midi + dy)) }; setCursor(next); if (dy) ping(next.midi); };
    const k = e.key;
    if (e.shiftKey && (k === 'ArrowLeft' || k === 'ArrowRight')) { size.current = Math.min(STEPS, Math.max(1, size.current + (k === 'ArrowRight' ? 1 : -1))); setCursor({ ...c }); } else if (k === 'ArrowLeft') move(-1, 0); else if (k === 'ArrowRight') move(1, 0); else if (k === 'ArrowUp') move(0, 1); else if (k === 'ArrowDown') move(0, -1);
    else if (k === 'Enter' || k === ' ' || k === 'Delete' || k === 'Backspace') {
      const bar = Math.floor(c.step / STEPS), s = c.step % STEPS, hit = notesOf(full[bar]).find(n => s >= n.step && s < n.step + n.len), gone = k === 'Delete' || k === 'Backspace';
      if (hit && (gone || hit.midi === c.midi)) write(full, bar, cutNote(full[bar], s), `!roll${++strokes}`); else if (!gone) { write(full, bar, putNote(full[bar], { step: s, len: Math.min(size.current, STEPS - s), midi: c.midi }), `!roll${++strokes}`); ping(c.midi); }
    } else return;
    e.preventDefault();
  };
  return (
    <div className="roll" ref={box} style={{ height: Math.min(H, 312) + 24 }}>
      <div className="roll-chords" style={{ width: W + KEYS, paddingLeft: KEYS }}>{Array.from({ length: bars }, (_, b) => <span key={b} style={{ width: STEPS * step }}>{chords[b % Math.max(1, chords.length)]}</span>)}</div>
      <div className="roll-body" style={{ width: W + KEYS, height: H }}>
        <div className="roll-keys" aria-hidden>{Array.from({ length: rows }, (_, i) => { const n = noteName(hi - i); return <span key={n} data-black={n.includes('#') || undefined} style={{ height: ROW }}>{/^C-?\d/.test(n) ? n : ''}</span>; })}</div>
        <canvas ref={ref} tabIndex={0} role="application" aria-label={`${t(T.roll)}${cursor ? `. ${t(T.at)} ${Math.floor(cursor.step / STEPS) + 1}, ${cursor.step % STEPS + 1}, ${noteName(cursor.midi)}` : ''}`} style={{ width: W, height: H }} onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up} onKeyDown={key} onFocus={() => { setFocus(true); }} onBlur={() => { setFocus(false); }} />
        {playing && <i ref={line} className="roll-head" style={{ left: KEYS }} hidden />}
      </div>
    </div>
  );
}
