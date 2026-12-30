// La escena de una cinemática dibujada aquí mismo: el mapa, los personajes con sus sucesos y los dibujos del segundo elegido.
// Es una vista rápida para armarla (los mismos dibujos del motor); cómo queda de verdad se ve en el juego.
import { cutawayArt, l, type CutawayCue, type CutawayEntry, type GameEvent } from '@tenfold-studio/core';
import { createPixels, type Pixels } from 'tenfold-engine/render/pixels';
import type { Dir } from 'tenfold-engine/events/dsl';
import { useEffect, useMemo, useReducer, useRef, useState, type PointerEvent } from 'react';
import { drawGraphic, drawMap, imageNow, sheetsOf, type Box } from '../lib/draw';
import { useStore } from '../lib/store';
import { useProject, useT } from './bits';

const T = { scene: l('La escena', 'The scene') };
/** Lo mismo que `DEFAULT_CUTAWAY_CONFIG` del motor (importarlo traería Phaser). */
const MARGIN = 16, GLOOM = '12,14,34', BALLOON_MS = 650, HOP_MS = 220;
/** De a cuántas casillas crece la parte del mapa que se dibuja: mover un poco la vista no la rehace. */
const STEP = 8;
interface Scene { box: Box; ground: HTMLCanvasElement; events: HTMLCanvasElement; above: HTMLCanvasElement }

/** Dónde está y hacia dónde mira un personaje en el segundo `t`, según los sucesos que ya pasaron. */
function pose(cues: readonly CutawayCue[], e: GameEvent, t: number, still: boolean): { dx: number; dy: number; dir?: Dir; says?: string } {
  let dx = 0, dy = 0, dir: Dir | undefined, says: string | undefined;
  for (const c of cues) {
    if (!('who' in c) || c.who[0] !== e.x || c.who[1] !== e.y || t < c.at) continue;
    const ms = (t - c.at) * 1000;
    if (c.do === 'look') dir = c.dir; else if (c.do === 'balloon') { if (ms < BALLOON_MS) says = c.text; }
    else if (c.do === 'slide') { const u = Math.min(1, ms / Math.max(1, c.ms)); dx += c.dx * u; dy += c.dy * u; } else if (ms < HOP_MS && !still) dy -= 5 * Math.sin(Math.PI * ms / HOP_MS);
  }
  return { dx, dy, dir, says };
}

export function CutawayStage({ entry: e, t: second, playing, mark, onSpot }: { entry: CutawayEntry; t: number; playing: boolean; /** Punto que se marca (píxeles del mapa). */ mark?: readonly [number, number] | null; /** Arrastrar o hacer clic en la escena. */ onSpot?: (x: number, y: number, start: boolean) => void }) {
  const p = useProject(), t = useT(), assetsAt = useStore(s => s.assetsAt), ref = useRef<HTMLCanvasElement>(null), [scene, setScene] = useState<Scene | null>(null), [ready, again] = useReducer((n: number) => n + 1, 0);
  const map = p.maps[e.map], tile = p.data.graphics.tile, zoom = p.data.options.map.zoom ?? 3, w = Math.ceil(p.manifest.screen.width / zoom), h = Math.ceil(p.manifest.screen.height / zoom);
  /** Los que se mueven, o salen volando, se dibujan aparte. */
  const loose = useMemo(() => { const blocks = new Set(e.blocks), cells = new Set(e.cues.flatMap(c => ('who' in c ? [c.who.join()] : []))); return { blocks, movers: new Set((map?.events ?? []).filter(x => !blocks.has(x.id) && cells.has(`${x.x},${x.y}`)).map(x => x.id)) }; }, [e.blocks, e.cues, map]);
  const hidden = [...loose.blocks, ...loose.movers].join();
  /** Solo se dibuja lo que se alcanza a ver, con lo que se corre al temblar: un mapa enorme no cabe en un lienzo. */
  const shake = Math.min(1, Math.max(0, ...e.cues.map(c => (c.do === 'jolt' ? c.strength : 0)))) * w, cols = map?.tiled.width ?? 0, rows = map?.tiled.height ?? 0;
  const span = (mid: number, half: number, n: number) => { const a = Math.max(0, Math.floor((mid - half - shake) / tile / STEP) * STEP), b = Math.min(n, Math.ceil((mid + half + shake) / tile / STEP) * STEP); return a < b ? [a, b] : [0, 0]; };
  const [left, right] = span(e.view[0], w / 2, cols), [top, bottom] = span(e.view[1], h / 2, rows);
  useEffect(() => {
    let live = true;
    const box: Box = [left, top, right, bottom], hide = new Set(hidden ? hidden.split(',').map(Number) : []);
    void Promise.all((['ground', 'events', 'above'] as const).map(only => drawMap(p, e.map, assetsAt, { only, hide, box }))).then(([ground, events, above]) => { if (live) setScene(ground && events && above ? { box, ground, events, above } : null); });
    return () => { live = false; };
    // Solo lo que cambia el dibujo del mapa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, e.map, p.data.tilesets, p.data.graphics, assetsAt, hidden, left, top, right, bottom]);

  const art = useMemo(() => cutawayArt(e), [e]), [bw, bh] = e.size ?? [w + MARGIN * 2, h + MARGIN * 2];
  const sheets = useMemo(() => { const make = () => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.min(4096, bw)); c.height = Math.max(1, Math.min(4096, bh)); return { c, b: createPixels(c.width, c.height) }; }; return { floor: make(), air: make() }; }, [bw, bh]);
  useEffect(() => {
    const canvas = ref.current, ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.width = w; canvas.height = h;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches, shaking = playing && !still ? e.cues.find(c => c.do === 'jolt' && second >= c.at && (second - c.at) * 1000 < c.ms) : undefined, force = shaking?.do === 'jolt' ? shaking.strength * w : 0;
    const x0 = Math.round(e.view[0] - w / 2 + (Math.random() * 2 - 1) * force), y0 = Math.round(e.view[1] - h / 2 + (Math.random() * 2 - 1) * force);
    ctx.setTransform(1, 0, 0, 1, -x0, -y0);
    const pixels = (s: { c: HTMLCanvasElement; b: Pixels }, fn: (b: Pixels, t: number) => void) => { fn(s.b, second); s.c.getContext('2d')!.putImageData(new ImageData(s.b.data as Uint8ClampedArray<ArrayBuffer>, s.b.w, s.b.h), 0, 0); ctx.drawImage(s.c, Math.round(e.view[0] - s.b.w / 2), Math.round(e.view[1] - s.b.h / 2)); };
    const put = (part: 'ground' | 'events' | 'above') => { if (!scene) return; const [a, b, c, d] = scene.box; ctx.drawImage(scene[part], a * tile, b * tile, (c - a) * tile, (d - b) * tile); };
    put('ground');
    const gloom = art.gloom?.(second) ?? 0;
    if (gloom > 0) { ctx.fillStyle = `rgba(${GLOOM},${gloom})`; ctx.fillRect(x0, y0, w, h); }
    pixels(sheets.floor, art.floor);
    put('events');
    const image = (path: string) => imageNow(path, assetsAt, again), tiles = map ? sheetsOf(p, map.tiled, image) : [], says: [string, number, number][] = [];
    for (const ev of map?.events ?? []) {
      const g = ev.pages[0]?.graphic;
      if (!g || !loose.movers.has(ev.id)) continue;
      const q = pose(e.cues, ev, second, still);
      drawGraphic(ctx, p, g.kind === 'char' && q.dir ? { ...g, dir: q.dir } : g, ev.x + q.dx / tile, ev.y + q.dy / tile, tile, tiles, image);
      if (q.says) says.push([q.says, (ev.x + 0.5) * tile + q.dx, ev.y * tile + q.dy - tile * 0.6]);
    }
    put('above');
    // Los bloques vuelan como en el motor (`CutawayScene`): cada uno hacia su lado.
    const blocks = (map?.events ?? []).filter(x => loose.blocks.has(x.id)), mid = blocks.reduce((n, x) => n + x.x, 0) / Math.max(1, blocks.length), u = second - (e.breakAt ?? Infinity);
    blocks.forEach((ev, i) => {
      const vx = Math.sign(ev.x - mid || (i % 2 ? 1 : -1)) * (62 + (i * 37) % 60), vy = -110 - ((i * 53) % 70), g = ev.pages[0]?.graphic;
      if (u >= 1.6) return;
      ctx.save();
      if (u > 0) { const cx = (ev.x + 0.5) * tile, cy = (ev.y + 0.5) * tile; ctx.translate(cx + vx * u, cy + vy * u + 190 * u * u); ctx.rotate(Math.sign(vx) * (7 + (i * 3) % 6) * u); ctx.scale(1 + u * 0.9, 1 + u * 0.9); ctx.translate(-cx, -cy); }
      drawGraphic(ctx, p, g, ev.x, ev.y, tile, tiles, image);
      ctx.restore();
    });
    pixels(sheets.air, art.air);
    ctx.font = '600 11px "IBM Plex Sans Variable", sans-serif'; ctx.textAlign = 'center';
    for (const [text, x, y] of says) { ctx.lineWidth = 3; ctx.strokeStyle = '#16181b'; ctx.strokeText(text, x, y); ctx.fillStyle = '#fff'; ctx.fillText(text, x, y); }
    const flash = e.cues.find(c => c.do === 'flash' && second >= c.at && (second - c.at) * 1000 < c.ms);
    if (flash?.do === 'flash') { ctx.fillStyle = `rgba(255,255,255,${still ? 0.3 : 1 - (second - flash.at) * 1000 / flash.ms})`; ctx.fillRect(x0, y0, w, h); }
    if (mark && !playing) { ctx.strokeStyle = '#16181b'; ctx.lineWidth = 3; const cross = () => { ctx.beginPath(); ctx.moveTo(mark[0] - 5, mark[1]); ctx.lineTo(mark[0] + 5, mark[1]); ctx.moveTo(mark[0], mark[1] - 5); ctx.lineTo(mark[0], mark[1] + 5); ctx.stroke(); }; cross(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; cross(); }
  }, [scene, art, sheets, second, playing, e, p, map, w, h, tile, assetsAt, loose, ready, mark]);

  const spot = (ev: PointerEvent<HTMLCanvasElement>, start: boolean) => { const r = ev.currentTarget.getBoundingClientRect(); onSpot?.(Math.round(e.view[0] - w / 2 + (ev.clientX - r.left) / r.width * w), Math.round(e.view[1] - h / 2 + (ev.clientY - r.top) / r.height * h), start); };
  return <canvas ref={ref} className="cut-stage" data-pick={onSpot ? '' : undefined} role="img" aria-label={t(T.scene)} style={{ aspectRatio: `${w} / ${h}` }} onPointerDown={onSpot && (ev => { ev.currentTarget.setPointerCapture(ev.pointerId); spot(ev, true); })} onPointerMove={onSpot && (ev => { if (ev.buttons & 1) spot(ev, false); })} />;
}
