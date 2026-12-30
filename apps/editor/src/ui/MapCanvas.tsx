// El mapa sobre el que se trabaja: se pinta, se marca por dónde se pasa, se ponen eventos y se dibujan rutas. Solo se dibuja
// lo que se ve, así que da igual lo grande que sea, y en dos lienzos: el mapa, que se rehace cuando cambia, y encima lo que
// sigue al puntero. La vista (dónde y a qué zoom) se recuerda por mapa.
import { ambientCells, AMBIENTS, copyEvent, Describe, fitBlobs, floodOf, gidOf, setAmbient, l, lineOf, paint, readClip, rectOf, stampCells, terrainAt, tileOf, useTileset, type Cell, type L, type MapDoc, type Path, type Project } from '@tenfold-studio/core';
import type { Dir, RouteStep } from 'tenfold-engine/events/dsl';
import { edgeBlocked, DELTA } from 'tenfold-engine/map/grid';
import { useEffect, useMemo, useRef, useState, type PointerEvent as Pointer } from 'react';
import { blobsOf, byRow, drawGraphic, drawTile, imageNow, sheetsOf } from '../lib/draw';
import { MapCache } from '../lib/mapcache';
import { change, useStore } from '../lib/store';
import { at } from '../lib/values';
import { addPasted, mapNow, moveEvent, now, pickEvent, playFrom, removeEvent, setWork, useWork, work, ZOOMS, type Mode } from '../lib/work';
import { useProject, useT } from './bits';

type XY = [number, number];
const T = {
  paint: l('Pintar', 'Paint'), erase: l('Borrar tiles', 'Erase tiles'), solid: l('Cambiar el paso', 'Change passage'), zone: l('Marcar una zona', 'Mark a zone'), route: l('Dibujar una ruta', 'Draw a route'), map: l('Mapa', 'Map'),
  playHint: l('Haz clic donde quieras empezar a jugar. Presiona Esc para cancelar.', 'Click where you want to start playing. Press Esc to cancel.'), routeHint: l('Haz clic en el mapa para trazar la ruta. Presiona Esc para terminar.', 'Click the map to draw the route. Press Esc to finish.'),
} satisfies Record<string, L>;
const views = new Map<string, { x: number; y: number; zoom: number; /** Para qué medidas se ajustó al mapa entero; se suelta al mover la vista. */ fit?: string }>();
const BITS: readonly [number, Dir][] = [[1, 'down'], [2, 'left'], [4, 'right'], [8, 'up']];
/** Un color por región, bien separados entre sí. */
export const regionColor = (n: number, a = 1) => `hsl(${(n * 137.5 + 200) % 360} 75% 45% / ${a})`;
let strokes = 0;

/** La casilla por donde empieza a caminar una ruta: la de quien se mueve; del jugador solo se sabe que está cerca. */
export function routeStart(p: Project, path: Path): XY | null {
  const m = p.maps[Number(path[1])], e = path[0] === 'maps' && path[2] === 'events' ? m?.events[Number(path[3])] : undefined, cmd = at(p, path.slice(0, -1)) as { target?: unknown } | undefined;
  if (!m || !e) return null;
  if (typeof cmd?.target === 'number') { const o = m.events.find(x => x.id === cmd.target); return o ? [o.x, o.y] : null; }
  return cmd?.target === 'player' && e.pages[Number(path[5])]?.priority === 'same' ? [e.x, Math.min(m.meta.height - 1, e.y + 1)] : [e.x, e.y];
}
function walk(start: XY, steps: readonly RouteStep[]): XY[] {
  const out: XY[] = [start];
  let dir: Dir = 'down';
  for (const s of steps) { if (s.m === 'turn') dir = s.dir; if (s.m === 'move') dir = s.dir; if (s.m === 'move' || s.m === 'forward') { const [x, y] = out.at(-1)!, [dx, dy] = DELTA[dir]; out.push([x + dx, y + dy]); } }
  return out;
}
/** El camino más corto por donde se puede pasar; si no lo hay, derecho. */
function pathTo(map: MapDoc, [ax, ay]: XY, [bx, by]: XY): Dir[] {
  const { meta } = map, w = meta.width, from = new Map<number, [number, Dir]>(), queue = [ay * w + ax], goal = by * w + bx;
  for (let q = 0; q < queue.length && !from.has(goal); q++) { const i = queue[q], x = i % w, y = Math.floor(i / w); for (const [, d] of BITS) { const n = (y + DELTA[d][1]) * w + x + DELTA[d][0]; if (edgeBlocked(meta, x, y, d) || from.has(n) || n === queue[0]) continue; from.set(n, [i, d]); queue.push(n); } }
  if (from.has(goal)) { const out: Dir[] = []; for (let i = goal; i !== queue[0];) { const [p, d] = from.get(i)!; out.unshift(d); i = p; } return out; }
  return [...Array.from({ length: Math.abs(bx - ax) }, (): Dir => (bx > ax ? 'right' : 'left')), ...Array.from({ length: Math.abs(by - ay) }, (): Dir => (by > ay ? 'down' : 'up'))];
}

export function MapCanvas() {
  const t = useT(), p = useProject(), w = useWork(), assetsAt = useStore(s => s.assetsAt), dir = useStore(s => s.dir), lang = useStore(s => s.lang);
  const map = p.maps[w.map], box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), top = useRef<HTMLCanvasElement>(null), [size, setSize] = useState<XY>([0, 0]), [, redraw] = useState(0), [hover, setHover] = useState<XY | null>(null), [space, setSpace] = useState(false);
  const drag = useRef<{ kind: 'pan' | 'stroke' | 'rect' | 'event'; from: XY; last: XY; key: string; value: number; px: XY; id?: number; base?: XY; done: Set<string> } | null>(null);
  const tile = p.data.graphics.tile, key = `${dir}|${w.map}`;
  const again = useRef(() => { redraw(n => n + 1); }).current, cache = useRef<MapCache>(null), arrived = useRef(0), shownAs = useRef<readonly unknown[]>([]);
  /** Un dibujo que llega tarde obliga a rehacer el mapa. */
  const landed = useRef(() => { arrived.current++; again(); }).current, image = (path: string) => imageNow(path, assetsAt, landed);

  // Medidas y vista
  useEffect(() => { const el = box.current!, ro = new ResizeObserver(() => { setSize([el.clientWidth, el.clientHeight]); }); ro.observe(el); return () => { ro.disconnect(); }; }, []);
  const fit = () => {
    if (!map || !size[0]) return;
    const z = Math.min((size[0] - 32) / (map.meta.width * tile), (size[1] - 32) / (map.meta.height * tile)), zoom = [...ZOOMS].reverse().find(q => q <= Math.min(4, z)) ?? ZOOMS[0];
    views.set(key, { fit: `${size.join()}/${map.meta.width},${map.meta.height}`, zoom, x: Math.round((size[0] - map.meta.width * tile * zoom) / 2), y: Math.round((size[1] - map.meta.height * tile * zoom) / 2) });
    setWork({ zoom });
  };
  const fitted = views.get(key)?.fit;
  if (map && size[0] && (!views.has(key) || (fitted && fitted !== `${size.join()}/${map.meta.width},${map.meta.height}`))) queueMicrotask(fit);
  const view = views.get(key) ?? { x: 0, y: 0, zoom: 1 };
  /** No deja que el mapa se vaya de la vista. */
  const place = (x: number, y: number, zoom: number) => {
    const lim = (v: number, span: number, room: number) => Math.round(Math.min(room - 48, Math.max(48 - span, v)));
    views.set(key, { zoom, x: lim(x, map.meta.width * tile * zoom, size[0]), y: lim(y, map.meta.height * tile * zoom, size[1]) });
    if (zoom !== work().zoom) setWork({ zoom }); else again();
  };
  const zoomAt = (zoom: number, cx = size[0] / 2, cy = size[1] / 2) => { const k = zoom / view.zoom; place(cx - (cx - view.x) * k, cy - (cy - view.y) * k, zoom); };
  // La barra de herramientas cambia el zoom desde afuera.
  useEffect(() => { if (map && w.zoom === 0) fit(); else if (map && w.zoom !== view.zoom && views.has(key)) zoomAt(w.zoom); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [w.zoom]);
  useEffect(() => { if (views.has(key)) setWork({ zoom: views.get(key)!.zoom }); }, [key]);
  const pinch = useRef(0);
  useEffect(() => {
    const el = box.current!, wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        pinch.current += e.deltaY;
        if (Math.abs(pinch.current) < 12) return;
        const i = ZOOMS.indexOf(view.zoom as (typeof ZOOMS)[number]) - Math.sign(pinch.current);
        pinch.current = 0;
        if (ZOOMS[i]) zoomAt(ZOOMS[i], e.clientX - r.left, e.clientY - r.top);
      } else place(view.x - (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX), view.y - (e.shiftKey && !e.deltaX ? 0 : e.deltaY), view.zoom);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => { el.removeEventListener('wheel', wheel); };
  });

  // Llevar a la vista lo que se elige desde otra parte
  const shown = useRef('');
  useEffect(() => {
    const id = `${w.map}/${w.cell?.join()}`;
    if (!w.cell || shown.current === id || !size[0] || !views.has(key)) return;
    shown.current = id;
    const px = tile * view.zoom, x = view.x + w.cell[0] * px, y = view.y + w.cell[1] * px;
    if (x < 0 || y < 0 || x + px > size[0] || y + px > size[1]) place(size[0] / 2 - (w.cell[0] + 0.5) * px, size[1] / 2 - (w.cell[1] + 0.5) * px, view.zoom);
  });

  const words = useMemo(() => new Describe(p, lang, w.map), [p, lang, w.map]);
  const cellAt = (e: { clientX: number; clientY: number }): XY => { const r = canvas.current!.getBoundingClientRect(), z = tile * view.zoom; return [Math.floor((e.clientX - r.left - view.x) / z), Math.floor((e.clientY - r.top - view.y) / z)]; };
  const inside = ([x, y]: XY) => !!map && x >= 0 && y >= 0 && x < map.meta.width && y < map.meta.height;
  /** El lado de la casilla más cerca del puntero. */
  const sideAt = (e: { clientX: number; clientY: number }): number => { const r = canvas.current!.getBoundingClientRect(), z = tile * view.zoom, fx = ((e.clientX - r.left - view.x) / z % 1 + 1) % 1, fy = ((e.clientY - r.top - view.y) / z % 1 + 1) % 1, d = [[1 - fy, 1], [fx, 2], [1 - fx, 4], [fy, 8]]; return d.sort((a, b) => a[0] - b[0])[0][1]; };

  // ---------- Dibujar ----------
  /** Un lienzo limpio, con la medida de la ventana y la vista ya puesta. */
  const sheet = (c: HTMLCanvasElement) => {
    const dpr = devicePixelRatio, [cw, ch] = size, z = view.zoom, u = 1 / z, ctx = c.getContext('2d')!;
    if (c.width !== Math.round(cw * dpr) || c.height !== Math.round(ch * dpr)) { c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr); }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height);
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(dpr * z, 0, 0, dpr * z, Math.round(view.x * dpr), Math.round(view.y * dpr));
    const frame = (x: number, y: number, fw: number, fh: number, color: string, line: number, out = 0) => { ctx.strokeStyle = color; ctx.lineWidth = line * u; ctx.strokeRect(x * tile - out * u, y * tile - out * u, fw * tile + 2 * out * u, fh * tile + 2 * out * u); };
    return { ctx, frame, u, z, dpr };
  };
  // El mapa
  useEffect(() => {
    const c = canvas.current;
    if (!c || !map || !size[0]) return;
    const ghost = drag.current?.kind === 'event' ? drag.current : null;
    // Solo si cambió algo de lo que muestra: mover el puntero no lo rehace.
    const state = [p, w, map, assetsAt, arrived.current, ...size, devicePixelRatio, view.x, view.y, view.zoom, ghost?.id, ...(ghost?.last ?? [])];
    if (state.length === shownAs.current.length && state.every((v, i) => v === shownAs.current[i])) return;
    shownAs.current = state;
    const { ctx, frame, u, z, dpr } = sheet(c), [cw, ch] = size, { width, height } = map.meta;
    ctx.fillStyle = '#0d0f12'; ctx.fillRect(0, 0, width * tile, height * tile);
    const span = (o: number, room: number, n: number): XY => [Math.max(0, Math.floor(-o / (tile * z))), Math.min(n, Math.ceil((room - o) / (tile * z)))], [x0, x1] = span(view.x, cw, width), [y0, y1] = span(view.y, ch, height);
    const sheets = sheetsOf(p, map.tiled, image), painting = w.mode === 'paint', tiles = cache.current ??= new MapCache();
    tiles.draw(map.tiled, sheets, { width: c.width, height: c.height, scale: dpr * z, x: Math.round(view.x * dpr), y: Math.round(view.y * dpr), tile, box: [x0, y0, x1, y1] }, i => (painting && i > w.layer ? 0.35 : 1));
    const lay = (from: HTMLCanvasElement) => { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(from, 0, 0); ctx.restore(); };
    lay(tiles.under);
    const spot = (e: { id: number; x: number; y: number }): XY => (ghost?.id === e.id ? ghost.last : [e.x, e.y]);
    ctx.globalAlpha = painting ? 0.5 : 1;
    const bare: XY[] = [];
    for (const e of byRow(map.events)) { const g = e.pages[e.id === w.event ? w.page : 0]?.graphic, [x, y] = spot(e); if (!drawGraphic(ctx, p, g, x, y, tile, sheets, image)) bare.push([x, y]); }
    ctx.globalAlpha = 1;
    lay(tiles.over);

    const cell = (x: number, y: number, color: string, pad = 0) => { ctx.fillStyle = color; ctx.fillRect(x * tile + pad, y * tile + pad, tile - 2 * pad, tile - 2 * pad); };
    const label = (s: string, x: number, y: number) => {
      ctx.save(); ctx.scale(u, u);
      const px = tile * z, big = Math.min(13, px * 0.6);
      if (big >= 7) { ctx.font = `600 ${big}px "IBM Plex Sans Variable", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgb(0 0 0 / .65)'; ctx.fillStyle = '#fff'; ctx.strokeText(s, (x + 0.5) * px, (y + 0.5) * px); ctx.fillText(s, (x + 0.5) * px, (y + 0.5) * px); }
      ctx.restore();
    };
    if (w.grid && tile * z >= 10) {
      ctx.strokeStyle = 'rgb(255 255 255 / .14)'; ctx.lineWidth = u; ctx.beginPath();
      for (let x = x0; x <= x1; x++) { ctx.moveTo(x * tile, y0 * tile); ctx.lineTo(x * tile, y1 * tile); }
      for (let y = y0; y <= y1; y++) { ctx.moveTo(x0 * tile, y * tile); ctx.lineTo(x1 * tile, y * tile); }
      ctx.stroke();
    }
    const ambient = w.mode === 'zones' && w.zone === 'ambient' ? ambientCells(map.meta.ambient) : null;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = y * width + x;
      if (w.mode === 'solid') {
        const m = map.meta.collision[i], b = Math.max(2 * u, tile / 8);
        if (m === 15) { cell(x, y, 'rgb(214 40 40 / .5)'); continue; }
        ctx.fillStyle = 'rgb(255 60 60 / .95)';
        if (m & 1) ctx.fillRect(x * tile, (y + 1) * tile - b, tile, b);
        if (m & 2) ctx.fillRect(x * tile, y * tile, b, tile);
        if (m & 4) ctx.fillRect((x + 1) * tile - b, y * tile, b, tile);
        if (m & 8) ctx.fillRect(x * tile, y * tile, tile, b);
      } else if (w.mode === 'zones') {
        if (ambient) { const a = ambient.get(i); if (a) cell(x, y, `${AMBIENTS[a].color}a0`); } else if (w.zone === 'region') { const r = map.meta.regions[i]; if (r) { cell(x, y, regionColor(r, 0.5)); label(String(r), x, y); } } else if ((w.zone === 'counter' ? map.meta.counter : map.meta.brush)?.[i]) cell(x, y, w.zone === 'counter' ? 'rgb(230 150 20 / .55)' : 'rgb(60 190 80 / .5)');
      }
    }
    if (w.mode === 'events' || w.aim) {
      for (const [x, y] of bare) cell(x, y, 'rgb(255 255 255 / .28)', tile / 8);
      for (const e of map.events) { const [x, y] = spot(e); frame(x, y, 1, 1, 'rgb(0 0 0 / .55)', 3, -1.5); frame(x, y, 1, 1, 'rgb(255 255 255 / .85)', 1, -1.5); }
      const s = p.manifest.start;
      if (s.map === w.map) { frame(s.x, s.y, 1, 1, '#fff', 4, 1); frame(s.x, s.y, 1, 1, '#d8420f', 2, 1); }
      if (w.cell) { frame(...w.cell, 1, 1, '#fff', 4, 2); frame(...w.cell, 1, 1, '#1488a6', 2, 2); }
    }
    // La ruta del comando abierto
    const route = w.aim?.kind === 'route' ? w.aim.path : w.cmd && (at(p, w.cmd.split('/')) as { t?: string } | undefined)?.t === 'route' ? [...w.cmd.split('/').map(k => (/^\d+$/.test(k) ? Number(k) : k)), 'steps'] : null, from = route && Number(route[1]) === w.map ? routeStart(p, route) : null;
    if (route && from) {
      const dots = walk(from, (at(p, route) ?? []) as RouteStep[]), mid = (q: XY): XY => [(q[0] + 0.5) * tile, (q[1] + 0.5) * tile];
      for (const [color, line] of [['#fff', 5], ['#1488a6', 3]] as const) { ctx.strokeStyle = color; ctx.lineWidth = line * u; ctx.lineJoin = 'round'; ctx.beginPath(); dots.forEach((q, i) => { if (i) ctx.lineTo(...mid(q)); else ctx.moveTo(...mid(q)); }); ctx.stroke(); }
      ctx.fillStyle = '#1488a6'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.arc(...mid(dots.at(-1)!), Math.max(5 * u, tile / 5), 0, 7); ctx.fill(); ctx.stroke();
    }
    frame(0, 0, width, height, 'rgb(128 134 140 / .6)', 1, 0.5);
  });
  // Lo que haría el próximo clic
  useEffect(() => {
    if (!top.current || !map || !size[0]) return;
    const { ctx, frame } = sheet(top.current), painting = w.mode === 'paint', d = drag.current;
    if (d?.kind === 'rect') { const [ax, ay] = d.from, [bx, by] = d.last; ctx.fillStyle = 'rgb(255 255 255 / .25)'; const rx = Math.min(ax, bx), ry = Math.min(ay, by), rw = Math.abs(ax - bx) + 1, rh = Math.abs(ay - by) + 1; ctx.fillRect(rx * tile, ry * tile, rw * tile, rh * tile); frame(rx, ry, rw, rh, '#fff', 1.5); } else if (hover && inside(hover) && !(d?.kind === 'event')) {
      const [x, y] = hover, b = w.brush;
      let bw = 1, bh = 1;
      if (painting && !w.aim && w.tool !== 'erase' && b) {
        const s = p.data.tilesets[b.set], img = s && image(s.image);
        if (s && img) {
          const one = [{ first: 1, count: s.count, cut: s, img }];
          ctx.globalAlpha = 0.75;
          if ('auto' in b) { const a = s.autotiles?.[b.auto]; if (a) drawTile(ctx, one, 1 + a.row * s.columns + a.col, x * tile, y * tile, tile); } else { if (w.tool === 'pen') [bw, bh] = [b.w, b.h]; for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) if (b.tiles[j * b.w + i] >= 0) drawTile(ctx, one, ((1 + b.tiles[j * b.w + i]) | (b.flip ?? 0)) >>> 0, (x + i) * tile, (y + j) * tile, tile); }
          ctx.globalAlpha = 1;
        }
      }
      frame(x, y, bw, bh, 'rgb(0 0 0 / .6)', 3); frame(x, y, bw, bh, '#fff', 1.5);
    }
  });

  // ---------- Editar ----------
  /** Aplica la herramienta a unas casillas, según el modo. */
  const apply = (cells: readonly XY[], origin: XY, strokeKey: string, value: number, erase: boolean) => {
    const m = mapNow(), s = work(), b = s.brush, ok = cells.filter(inside);
    if (!m || !ok.length) return;
    if (s.mode === 'solid') { change(T.solid, q => { const c = q.maps[s.map].meta; for (const [x, y] of ok) c.collision[y * c.width + x] = value; }, strokeKey); return; }
    if (s.mode === 'zones' && s.zone === 'ambient') { change(T.zone, q => { const m2 = q.maps[s.map]; setAmbient(m2, ok.map(([x, y]) => [y * m2.meta.width + x, erase ? '' : s.ambient] as const)); }, strokeKey); return; }
    if (s.mode === 'zones') { change(T.zone, q => { const c = q.maps[s.map].meta, k = s.zone === 'region' ? 'regions' : s.zone as 'counter' | 'brush'; c[k] ??= new Array<number>(c.width * c.height).fill(0); for (const [x, y] of ok) c[k][y * c.width + x] = erase ? 0 : value; }, strokeKey); return; }
    if (!erase && b && !m.tiled.tilesets.some(q => q.name === b.set)) change(T.paint, q => { const set = q.data.tilesets[b.set]; if (set) useTileset(q.maps[s.map], b.set, set); }, strokeKey);
    const { tiled } = mapNow()!, blobs = blobsOf(now(), tiled.tilesets.map(q => q.name), assetsAt, image);
    let out: Cell[];
    if (!erase && b && 'auto' in b) { const blob = blobs.find(q => q.set === b.set && q.index === b.auto); if (!blob) return; out = fitBlobs(tiled, blobs, s.layer, ok, blob); } else if (erase || !b || 'auto' in b) out = fitBlobs(tiled, blobs, s.layer, [], ok.map(([x, y]) => ({ x, y, gid: 0 })));
    else out = fitBlobs(tiled, blobs, s.layer, [], stampCells({ w: b.w, h: b.h, gids: b.tiles.map(n => { const gid = n < 0 ? 0 : gidOf(tiled, b.set, n); return gid ? (gid | (b.flip ?? 0)) >>> 0 : 0; }) }, ok, ...origin));
    change(erase ? T.erase : T.paint, q => { paint(q.maps[s.map], q.data.tilesets, s.layer, out); }, strokeKey);
  };
  /** Las casillas que toca un pincel de varios tiles al pasar por `cells`. */
  const spread = (cells: readonly XY[]): XY[] => { const { mode, brush: b, tool } = work(); return mode !== 'paint' || tool !== 'pen' || !b || 'auto' in b || (b.w === 1 && b.h === 1) ? [...cells] : cells.flatMap(([x, y]) => Array.from({ length: b.w * b.h }, (_, i): XY => [x + i % b.w, y + Math.floor(i / b.w)])); };
  const markSide = ([x, y]: XY, bit: number, on: boolean, strokeKey: string) => { change(T.solid, q => { const c = q.maps[work().map].meta, i = y * c.width + x; c.collision[i] = on ? c.collision[i] | bit : c.collision[i] & ~bit; }, strokeKey); };
  /** Toma del mapa el tile de arriba, y su capa. */
  const eyedrop = ([x, y]: XY) => {
    const m = map.tiled, i = y * m.width + x;
    if (w.mode === 'zones') { const a = w.zone === 'ambient' && ambientCells(map.meta.ambient).get(i); if (a) setWork({ ambient: a, tool: 'pen' }); if (w.zone === 'region' && map.meta.regions[i]) setWork({ region: map.meta.regions[i], tool: 'pen' }); return; }
    for (let k = m.layers.length - 1; k >= 0; k--) {
      const y1 = m.layers[k], q = y1.visible ? tileOf(m, y1.data[i]) : null;
      if (!q) continue;
      const auto = blobsOf(p, [q.set], assetsAt, image).find(b => String(terrainAt(m, [b], y1.data[i])).startsWith(`${b.set}/`));
      setWork({ layer: k, tool: 'pen', tileset: q.set, brush: auto ? { set: q.set, auto: auto.index } : { set: q.set, w: 1, h: 1, tiles: [q.tile], flip: (y1.data[i] & 0xe0000000) >>> 0 } });
      return;
    }
  };

  const down = (e: Pointer<HTMLDivElement>) => {
    if (!map) return;
    (document.activeElement as HTMLElement | null)?.blur(); box.current!.focus({ preventScroll: true });
    const c = cellAt(e), px: XY = [e.clientX, e.clientY], begin = (kind: NonNullable<typeof drag.current>['kind'], more: Partial<NonNullable<typeof drag.current>> = {}) => { drag.current = { kind, from: c, last: c, key: `!${++strokes}`, value: 0, px, done: new Set(), ...more }; box.current!.setPointerCapture(e.pointerId); again(); };
    if (e.button === 1 || (e.button === 0 && space)) { begin('pan', { base: [view.x, view.y] }); return; }
    if (!inside(c)) { if (e.button === 0 && !w.aim) { if (w.mode === 'events') setWork({ event: null, cell: null, cmd: null }); begin('pan', { base: [view.x, view.y] }); } return; }
    if (w.aim) {
      if (e.button !== 0) return;
      if (w.aim.kind === 'play') { playFrom(...c); return; }
      const { path } = w.aim, from = routeStart(p, path), steps = (at(p, path) ?? []) as RouteStep[];
      if (!from) return;
      const more = pathTo(map, walk(from, steps).at(-1)!, c).map((d): RouteStep => ({ m: 'move', dir: d }));
      change(T.route, q => { const owner = path.slice(0, -1).reduce<Record<string | number, unknown>>((o, k) => o[k] as Record<string, unknown>, q as unknown as Record<string, unknown>); owner.steps = [...steps, ...more]; });
      return;
    }
    if (w.mode === 'events') {
      const here = map.events.filter(q => q.x === c[0] && q.y === c[1]), i = here.findIndex(q => q.id === w.event), hit = here[e.button === 0 && i >= 0 && e.detail === 2 ? (i + 1) % here.length : Math.max(0, i)];
      if (hit) { if (hit.id !== w.event) pickEvent(hit.id); else setWork({ cell: c }); } else setWork({ event: null, cmd: null, cell: c });
      if (hit && e.button === 0) begin('event', { id: hit.id });
      return;
    }
    if (e.button === 2) { eyedrop(c); return; }
    if (e.button !== 0) return;
    const erase = w.tool === 'erase', i = c[1] * map.meta.width + c[0];
    if (w.mode === 'solid' && w.side && (w.tool === 'pen' || erase)) { const bit = sideAt(e), on = !erase && !(map.meta.collision[i] & bit); begin('stroke', { value: on ? 1 : 0 }); drag.current!.done.add(`${c.join()},${bit}`); markSide(c, bit, on, drag.current!.key); return; }
    const value = w.mode === 'solid' ? (erase || (w.tool === 'pen' && map.meta.collision[i] === 15) ? 0 : 15) : w.zone === 'region' ? w.region : 1;
    if (w.tool === 'rect') { begin('rect', { value }); return; }
    if (w.tool === 'fill') {
      const blobs = blobsOf(p, map.tiled.tilesets.map(q => q.name), assetsAt, image), { data } = map.tiled.layers[w.layer], painted = w.zone === 'ambient' ? ambientCells(map.meta.ambient) : null, zone = w.zone === 'region' ? map.meta.regions : w.zone === 'ambient' ? undefined : map.meta[w.zone];
      apply(floodOf(map.meta.width, map.meta.height, ...c, w.mode === 'paint' ? k => terrainAt(map.tiled, blobs, data[k]) : w.mode === 'solid' ? k => map.meta.collision[k] : k => painted?.get(k) ?? zone?.[k] ?? 0), c, `!${++strokes}`, w.mode === 'solid' ? (map.meta.collision[i] === 15 ? 0 : 15) : value, false);
      return;
    }
    begin('stroke', { value });
    apply(spread([c]), c, drag.current!.key, value, erase);
  };
  const move = (e: Pointer<HTMLDivElement>) => {
    if (!map) return;
    const c = cellAt(e), d = drag.current;
    if (!hover || hover[0] !== c[0] || hover[1] !== c[1]) setHover(c);
    if (!d) return;
    if (d.kind === 'pan') { place(d.base![0] + e.clientX - d.px[0], d.base![1] + e.clientY - d.px[1], view.zoom); return; }
    const erase = w.tool === 'erase';
    if (d.kind === 'stroke' && w.mode === 'solid' && w.side) { const bit = sideAt(e), id = `${c.join()},${bit}`; if (inside(c) && (c[0] !== d.last[0] || c[1] !== d.last[1]) && !d.done.has(id)) { d.done.add(id); d.last = c; markSide(c, bit, d.value === 1, d.key); } return; }
    if (c[0] === d.last[0] && c[1] === d.last[1]) return;
    if (d.kind === 'stroke') apply(spread(lineOf(...d.last, ...c)), d.from, d.key, d.value, erase);
    if (d.kind === 'event' && !inside(c)) return;
    d.last = c; again();
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.kind === 'rect') apply(rectOf(...d.from, ...d.last), [Math.min(d.from[0], d.last[0]), Math.min(d.from[1], d.last[1])], d.key, d.value, false);
    if (d?.kind === 'event' && (d.from[0] !== d.last[0] || d.from[1] !== d.last[1])) moveEvent(d.id!, ...d.last);
    again();
  };

  // ---------- Teclado y portapapeles ----------
  useEffect(() => {
    const typing = () => { const a = document.activeElement; return !!document.querySelector('dialog[open]') || (a instanceof HTMLElement && (a.matches('input, select, textarea') || !!a.closest('[data-cmd]'))); };
    const press = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open], :popover-open')) { if (work().aim) setWork({ aim: null }); else if (!typing()) setWork({ event: null, cell: null, cmd: null }); return; }
      if (typing() || e.metaKey || e.ctrlKey || e.altKey) return;
      const s = work(), k = e.key.toLowerCase();
      if (k === ' ') { if (document.activeElement === box.current) { e.preventDefault(); setSpace(true); } return; }
      const mode = ({ 1: 'events', 2: 'paint', 3: 'solid', 4: 'zones' } as Record<string, Mode | undefined>)[k], tool = ({ b: 'pen', r: 'rect', g: 'fill', e: 'erase' } as const)[k as 'b'];
      if (mode) setWork({ mode, aim: null }); else if (tool && s.mode !== 'events') setWork({ tool });
      else if (k === 'p') setWork({ aim: s.aim?.kind === 'play' ? null : { kind: 'play' } });
      else if (k === '+' || k === '-' || k === '=') { const i = ZOOMS.indexOf(s.zoom as (typeof ZOOMS)[number]) + (k === '-' ? -1 : 1); if (ZOOMS[i]) setWork({ zoom: ZOOMS[i] }); } else if (k === '0') setWork({ zoom: 0 });
      else if (s.mode === 'events' && (k === 'delete' || k === 'backspace') && s.event !== null) removeEvent(s.event);
      else if (s.mode === 'events' && document.activeElement === box.current && k.startsWith('arrow')) {
        const m = mapNow(), [dx, dy] = DELTA[k.slice(5) as Dir], [x, y] = s.cell ?? [-dx, -dy], nx = x + dx, ny = y + dy;
        e.preventDefault();
        if (!m || nx < 0 || ny < 0 || nx >= m.meta.width || ny >= m.meta.height) return;
        if (e.shiftKey && s.event !== null) moveEvent(s.event, nx, ny, `arrows${s.event}`); else { const hit = m.events.find(q => q.x === nx && q.y === ny); if (hit) pickEvent(hit.id); else setWork({ event: null, cmd: null, cell: [nx, ny] }); }
      }
    };
    const lift = (e: KeyboardEvent) => { if (e.key === ' ') setSpace(false); };
    const copy = (e: ClipboardEvent) => {
      const s = work(), m = mapNow(), ev = s.mode === 'events' && !typing() ? m?.events.find(q => q.id === s.event) : undefined;
      if (!ev || !m || String(getSelection())) return;
      e.preventDefault(); e.clipboardData?.setData('text/plain', copyEvent(now(), m, ev));
      if (e.type === 'cut') removeEvent(ev.id);
    };
    const paste = (e: ClipboardEvent) => { if (typing() || work().mode !== 'events') return; const clip = readClip(e.clipboardData?.getData('text/plain') ?? ''); if (clip?.tenfold === 'event') { e.preventDefault(); addPasted(clip, work().cell); } };
    addEventListener('keydown', press); addEventListener('keyup', lift); addEventListener('copy', copy); addEventListener('cut', copy); addEventListener('paste', paste);
    return () => { removeEventListener('keydown', press); removeEventListener('keyup', lift); removeEventListener('copy', copy); removeEventListener('cut', copy); removeEventListener('paste', paste); };
  }, []);

  const names = hover && inside(hover) ? map.events.filter(q => q.x === hover[0] && q.y === hover[1]).map(q => words.place(['maps', w.map, 'events', map.events.indexOf(q)]).split(' › ')[1]) : [];
  return (
    <div className="map-stage">
      <div ref={box} className="map-canvas" tabIndex={0} role="application" aria-label={map ? `${t(T.map)}: ${map.meta.name}` : t(T.map)} data-view={`${view.x},${view.y},${tile * view.zoom}`} data-hand={space || drag.current?.kind === 'pan' || undefined} data-aim={!!w.aim || w.mode !== 'events' || undefined}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => { if (!drag.current) setHover(null); }} onContextMenu={e => { e.preventDefault(); }}><canvas ref={canvas} /><canvas ref={top} /></div>
      {w.aim && <p className="stage-hint" role="status">{t(w.aim.kind === 'play' ? T.playHint : T.routeHint)}</p>}
      {hover && inside(hover) && <span className="stage-cell">{hover[0]}, {hover[1]}{names.length > 0 && <b>{names.join(', ')}</b>}</span>}
    </div>
  );
}
