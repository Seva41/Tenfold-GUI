// Elegir una imagen del proyecto o una parte de ella: se arrastra sobre la hoja, con una cuadrícula que ayuda a no fallar por un
// píxel. Con varios cuadros, muestra la animación andando.
import { l, type ImageArt, type L, type Path } from '@tenfold-studio/core';
import { ImagePlus } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { loadImage } from '../lib/draw';
import { S } from '../lib/strings';
import { bring, useStore } from '../lib/store';
import { at, choicesOf, put } from '../lib/values';
import { Dialog, Sprite, useProject, useT } from './bits';

const T = {
  title: l('Elegir un dibujo', 'Choose artwork'), none: l('Sin dibujo', 'No artwork'), pick: l('Elegir…', 'Choose…'), image: l('Imagen', 'Image'), bring: l('Importar una imagen…', 'Import an image…'), whole: l('Usar la imagen entera', 'Use the whole image'),
  grid: l('Cuadrícula', 'Grid'), frames: l('Cuadros', 'Frames'), fps: l('Por segundo', 'Per second'), help: l('Arrastra sobre la hoja para elegir un área. Si hay más de un cuadro, los siguientes se toman hacia la derecha.', 'Drag on the sheet to select an area. If there’s more than one frame, the next ones are taken to the right.'),
  scale: l('Ampliación', 'Scale'), auto: l('Automática', 'Automatic'), remove: l('Quitar el dibujo', 'Remove the artwork'), noImages: l('El proyecto todavía no tiene imágenes.', 'The project has no images yet.'),
};
/** Carga una imagen y dice cuánto mide. */
export function useImage(path: string | undefined): HTMLImageElement | null {
  const when = useStore(s => s.assetsAt), [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => { let live = true; if (path) void loadImage(path, when).then(i => { if (live) setImg(i); }); else setImg(null); return () => { live = false; }; }, [path, when]);
  return path ? img : null;
}

/** Un dibujo a su medida justa: ocupa lo que le dé su contenedor. Con cuadros, se anima. */
export function ArtImage({ art, still }: { art: ImageArt; still?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null), img = useImage(art.image), { x = 0, y = 0, frames = 1, fps = 6 } = art, w = art.w ?? img?.width ?? 1, h = art.h ?? img?.height ?? 1;
  useEffect(() => {
    const c = ref.current;
    if (!c || !img) return;
    const ctx = c.getContext('2d')!, draw = (n: number) => { ctx.clearRect(0, 0, w, h); const sx = x + n * w, row = Math.floor(sx / img.width); ctx.drawImage(img, sx % img.width, y + row * h, w, h, 0, 0, w, h); };
    c.width = w; c.height = h;
    draw(0);
    if (still || frames < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let n = 0;
    const timer = setInterval(() => { draw(n = (n + 1) % frames); }, 1000 / Math.max(0.1, fps));
    return () => { clearInterval(timer); };
  }, [img, x, y, w, h, frames, fps, still]);
  return <canvas ref={ref} className="art-image" aria-hidden />;
}

export function ArtButton({ path, label, optional, to = 'art' }: { path: Path; label: L; optional?: boolean; to?: string }) {
  const p = useProject(), t = useT(), art = at(p, path) as ImageArt | undefined, [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="graphic" onClick={() => { setOpen(true); }}>{art?.image ? <Sprite art={art} size={48} /> : <span className="no-graphic" />}<span>{art?.image ? art.image.split('/').pop() : t(optional ? T.none : T.pick)}</span></button>
      {open && <ArtDialog art={art} label={label} to={to} optional={optional} onArt={a => { put(path, a, label); }} onClose={() => { setOpen(false); }} />}
    </>
  );
}

const GRIDS = [1, 8, 16, 24, 32, 48, 64, 96, 128];
function ArtDialog({ art, optional, to, onArt, onClose }: { art?: ImageArt; label: L; optional?: boolean; to: string; onArt: (a: ImageArt | undefined) => void; onClose: () => void }) {
  const p = useProject(), t = useT(), assets = useStore(s => s.assets), files = choicesOf(p, 'image', assets), [grid, setGrid] = useState(() => [...GRIDS].reverse().find(g => g > 1 && art?.w && art.w % g === 0 && (art.h ?? 0) % g === 0 && (art.x ?? 0) % g === 0 && (art.y ?? 0) % g === 0) ?? p.data.graphics.tile);
  const img = useImage(art?.image), box = useRef<HTMLSpanElement>(null), from = useRef<[number, number] | null>(null), W = img?.width ?? 0, H = img?.height ?? 0, scale = W ? Math.max(1, Math.min(8, Math.floor(Math.min(640 / W, 340 / H)))) : 1;
  const spot = (e: PointerEvent): [number, number] => { const r = box.current!.getBoundingClientRect(); return [Math.min(W - 1, Math.max(0, (e.clientX - r.left) / scale)), Math.min(H - 1, Math.max(0, (e.clientY - r.top) / scale))]; };
  const cut = (a: [number, number], b: [number, number]) => {
    const lo = (m: number, n: number) => Math.floor(Math.min(m, n) / grid) * grid, x = lo(a[0], b[0]), y = lo(a[1], b[1]), w = Math.min(W, (Math.floor(Math.max(a[0], b[0]) / grid) + 1) * grid) - x, h = Math.min(H, (Math.floor(Math.max(a[1], b[1]) / grid) + 1) * grid) - y;
    onArt({ ...art!, x, y, w, h });
  };
  const w = art?.w ?? W, h = art?.h ?? H, frames = art?.frames ?? 1, num = (label: L, value: number, set: (n: number) => void, max: number) => <label className="mini">{t(label)}<input inputMode="numeric" value={value} onChange={e => { const n = Math.round(Number(e.target.value)); if (n >= 1 && n <= max) set(n); }} /></label>;
  const extra = (o: Partial<ImageArt>) => { const next = { ...art!, ...o }; if (next.frames === 1) { delete next.frames; delete next.fps; } if (!next.scale) delete next.scale; onArt(next); };
  return (
    <Dialog title={t(T.title)} wide onClose={onClose}>
      <div className="art-pick">
        <select aria-label={t(T.image)} value={art?.image ?? ''} onChange={e => { onArt(e.target.value ? { image: e.target.value } : undefined); }}>
          {(!art?.image || !files.includes(art.image)) && <option value={art?.image ?? ''}>{art?.image ? `${art.image} (${t(S.missing)})` : t(files.length ? S.choose : T.noImages)}</option>}{files.map(f => <option key={f} value={f}>{f}</option>)}
        </select>
        <button type="button" onClick={() => { void bring('image', to).then(r => { if (r?.[0]) onArt({ image: r[0] }); }); }}><ImagePlus size={14} />{t(T.bring)}</button>
      </div>
      {art?.image && img && <>
        <div className="art-stage">
          <span ref={box} className="art-sheet" style={{ width: W * scale, height: H * scale, ...(grid * scale >= 8 ? { '--cell': `${grid * scale}px` } : {}) } as React.CSSProperties} data-grid={grid * scale >= 8 || undefined}
            onPointerDown={e => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); from.current = spot(e); cut(from.current, from.current); }} onPointerMove={e => { if (from.current) cut(from.current, spot(e)); }} onPointerUp={() => { from.current = null; }}>
            <ArtImage art={{ image: art.image }} still />
            {Array.from({ length: frames }, (_, i) => { const sx = (art.x ?? 0) + i * w; return sx + w <= W ? <i key={i} data-first={i === 0 || undefined} style={{ left: sx * scale, top: (art.y ?? 0) * scale, width: w * scale, height: h * scale }} /> : null; })}
          </span>
        </div>
        <div className="art-tools">
          <span className="art-preview"><Sprite art={art} size={64} />{frames > 1 && <span className="art-loop"><ArtImage art={{ ...art, w, h }} /></span>}</span>
          <label className="mini">{t(T.grid)}<select value={grid} onChange={e => { setGrid(Number(e.target.value)); }}>{[...new Set([...GRIDS, grid])].sort((a, b) => a - b).map(g => <option key={g} value={g}>{g} px</option>)}</select></label>
          {num(T.frames, frames, n => { extra({ frames: n }); }, 64)}{frames > 1 && num(T.fps, art.fps ?? 6, n => { extra({ fps: n }); }, 60)}
          <label className="mini">{t(T.scale)}<select value={art.scale ?? ''} onChange={e => { extra({ scale: Number(e.target.value) || undefined }); }}><option value="">{t(T.auto)}</option>{[...new Set([1, 2, 3, 4, 5, 6, 8, art.scale ?? 1])].sort((a, b) => a - b).map(n => <option key={n} value={n}>×{n}</option>)}</select></label>
          <button type="button" className="quiet" onClick={() => { onArt({ image: art.image, ...(art.scale ? { scale: art.scale } : {}) }); }}>{t(T.whole)}</button>
        </div>
        <p className="help">{t(T.help)}</p>
      </>}
      <div className="actions">{optional && art && <button type="button" className="start" onClick={() => { onArt(undefined); onClose(); }}>{t(T.remove)}</button>}<button type="button" className="primary" onClick={onClose}>{t(S.done)}</button></div>
    </Dialog>
  );
}
