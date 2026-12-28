// Piezas chicas de la interfaz.
import type { ImageArt, L, Project } from '@tenfold-gui/core';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Backpack, BookOpen, Clapperboard, LayoutDashboard, Map as MapIcon, Music, PanelsTopLeft, Puzzle, Settings, Swords, Users, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { characterArt, drawMap, loadImage } from '../lib/draw';
import { useStore } from '../lib/store';

export const useT = () => { const lang = useStore(s => s.lang); return (t: L) => t[lang]; };
export const useProject = () => useStore(s => s.project)!;

const ICONS: Record<string, LucideIcon> = { 'layout-dashboard': LayoutDashboard, map: MapIcon, users: Users, swords: Swords, backpack: Backpack, 'book-open': BookOpen, 'panels-top-left': PanelsTopLeft, music: Music, clapperboard: Clapperboard, puzzle: Puzzle, settings: Settings };
export function Icon({ name }: { name: string }) { const C = ICONS[name] ?? Puzzle; return <C size={16} strokeWidth={1.6} aria-hidden />; }
export const DIR_ICONS = { up: ArrowUp, down: ArrowDown, left: ArrowLeft, right: ArrowRight };

/** El abanico de Tenfold. */
export function Mark({ size = 24 }: { size?: number }) {
  const P = [[31.6, 291.1], [97.3, 263.3], [94.4, 192], [165.4, 199.3], [197.3, 135.4], [256, 176], [314.7, 135.4], [346.6, 199.3], [417.6, 192], [414.7, 263.3], [480.4, 291.1]];
  return <svg width={size} height={size} viewBox="20 100 472 290" aria-hidden>{P.slice(1).map((p, i) => <path key={i} d={`M256 364 L${P[i].join(' ')} L${p.join(' ')} Z`} fill={i % 2 ? '#e0602f' : '#ffa04a'} />)}</svg>;
}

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
  const map = project.maps[id], w = map?.meta.width ?? 1, h = map?.meta.height ?? 1, { tilesets, graphics } = project.data;
  useEffect(() => {
    let live = true;
    void drawMap(project, id, at).then(pic => {
      const c = ref.current;
      if (!live || !pic || !c) return;
      c.width = pic.width; c.height = pic.height;
      c.getContext('2d')!.drawImage(pic, 0, 0);
    });
    return () => { live = false; };
    // Solo lo que cambia el dibujo: escribir un nombre no lo vuelve a hacer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, tilesets, graphics, id, at]);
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
