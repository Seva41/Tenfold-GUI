// Piezas chicas de la interfaz.
import type { ImageArt, L, Project } from '@tenfold-studio/core';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react';
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { BARE, BARE_BOX, FOLD_PATHS } from '../lib/brand';
import { characterArt, drawMap, loadImage } from '../lib/draw';
import { useStore } from '../lib/store';
import { ICONS } from './icons';

export const useT = () => { const lang = useStore(s => s.lang); return (t: L) => t[lang]; };
export const useProject = () => useStore(s => s.project)!;

export function Icon({ name, size = 16 }: { name: string; size?: number }) { const C = ICONS[name] ?? ICONS.puzzle; return <C size={size} strokeWidth={1.6} aria-hidden />; }
export const DIR_ICONS = { up: ArrowUp, down: ArrowDown, left: ArrowLeft, right: ArrowRight };

/** El puntero plegado de Tenfold Studio, sin fondo. */
export const Mark = ({ size = 24 }: { size?: number }) => <svg width={size} height={size} viewBox={BARE_BOX} aria-hidden>{FOLD_PATHS.map((d, i) => <path key={d} d={d} fill={BARE[i % 2]} />)}</svg>;

/** Una parte de una imagen del proyecto, ampliada por enteros. */
export function Sprite({ art, size }: { art: ImageArt | null | undefined; size: number }) {
  const ref = useRef<HTMLCanvasElement>(null), at = useStore(s => s.assetsAt), key = JSON.stringify(art ?? null);
  useEffect(() => {
    let live = true;
    const canvas = ref.current, a = JSON.parse(key) as ImageArt | null;
    canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    if (canvas && a?.image) void loadImage(a.image, at).then(img => {
      if (!live || !img) return;
      const w = a.w ?? img.width, h = a.h ?? img.height, dpr = 2, px = size * dpr, fit = px / Math.max(w, h), scale = fit >= 1 ? Math.floor(fit) : fit, ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, a.x ?? 0, a.y ?? 0, w, h, Math.round((px - w * scale) / 2), Math.round((px - h * scale) / 2), w * scale, h * scale);
    });
    return () => { live = false; };
  }, [key, size, at]);
  return <canvas ref={ref} className="sprite" width={size * 2} height={size * 2} style={{ width: size, height: size }} aria-hidden />;
}
export const Character = ({ id, size, dir }: { id: string; size: number; dir?: string }) => <Sprite art={characterArt(useProject(), id, dir)} size={size} />;

/** El dibujo de una ficha, si tiene. */
export function artOf(p: Project, doc: string, id: string): ImageArt | null {
  const d = p.data;
  if (doc === 'actors') return characterArt(p, d.actors[id]?.character ?? '');
  if (doc === 'enemies') return d.enemies[id]?.art ?? null;
  if (doc === 'troops') return d.enemies[d.troops[id]?.members[0]?.enemy ?? '']?.art ?? null;
  if (doc === 'items') return d.graphics.icons[d.items[id]?.icon ?? ''] ?? null;
  return null;
}

/** Un mapa del proyecto, dibujado con sus casillas. `pin`: marca una casilla. `onCell`: se puede elegir otra. */
export function MapPicture({ id, pin, onCell, label }: { id: number; pin?: { x: number; y: number }; onCell?: (x: number, y: number) => void; label: string }) {
  const project = useProject(), at = useStore(s => s.assetsAt), ref = useRef<HTMLCanvasElement>(null), [hover, setHover] = useState<[number, number] | null>(null);
  // Basta con el doble de lo que ocupa: en el resumen hay una de estas por mapa.
  const [side, setSide] = useState(0), map = project.maps[id], w = map?.meta.width ?? 1, h = map?.meta.height ?? 1, { tilesets, graphics } = project.data;
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    // De a tramos: agrandar la ventana no lo dibuja en cada paso.
    const see = new ResizeObserver(() => { setSide(Math.ceil(Math.max(c.clientWidth, c.clientHeight) * 2 / 256) * 256); });
    see.observe(c);
    return () => { see.disconnect(); };
  }, []);
  useEffect(() => {
    if (!side) return;
    let live = true;
    void drawMap(project, id, at, { side }).then(pic => {
      const c = ref.current;
      if (!live || !pic || !c) return;
      c.width = pic.width; c.height = pic.height;
      c.getContext('2d')!.drawImage(pic, 0, 0);
    });
    return () => { live = false; };
    // Solo lo que cambia el dibujo: escribir un nombre no lo vuelve a hacer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, tilesets, graphics, id, at, side]);
  const cell = (e: MouseEvent<HTMLElement>): [number, number] => { const r = e.currentTarget.getBoundingClientRect(); return [Math.min(w - 1, Math.floor((e.clientX - r.left) / r.width * w)), Math.min(h - 1, Math.floor((e.clientY - r.top) / r.height * h))]; };
  const box = ([x, y]: [number, number]) => ({ left: `${x / w * 100}%`, top: `${y / h * 100}%`, width: `${100 / w}%`, height: `${100 / h}%` });
  return (
    <div className="map-picture" data-pick={onCell ? '' : undefined} style={{ aspectRatio: `${w} / ${h}` }} role="img" aria-label={label}
      onMouseMove={onCell && (e => { setHover(cell(e)); })} onMouseLeave={() => { setHover(null); }} onClick={onCell && (e => { onCell(...cell(e)); })}>
      <canvas ref={ref} />
      {hover && onCell && <span className="cell hover" style={box(hover)} />}
      {pin && <span className="cell pin" style={box([pin.x, pin.y])} />}
    </div>
  );
}

export function Dialog({ title, children, onClose, wide }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className={wide ? 'wide' : undefined} aria-label={title} onCancel={e => { e.preventDefault(); onClose(); }} onMouseDown={e => { if (e.target === ref.current) onClose(); }}>
      <div className="dialog-body"><h2>{title}</h2>{children}</div>
    </dialog>
  );
}
