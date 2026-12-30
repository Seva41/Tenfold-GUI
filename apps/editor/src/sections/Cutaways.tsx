// Cinemáticas: la escena, su línea de tiempo (dibujos con principio y fin, sucesos en un instante) y el que está elegido.
import { CUES, CUTAWAY_FIELDS, CUTAWAY_KITS, cutawaySpan, l, leadOf, moveExpr, newCue, newShape, NEW_STAMP, SHAPES, type CutawayCue, type CutawayEntry, type CutawayShape, type Field, type Fields, type CutawayKitId, type L, type ShapeKind } from '@tenfold-studio/core';
import { Eye, Pause, Play, Plus, SkipBack, X } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent as Drag } from 'react';
import { playFile } from '../lib/audio';
import { S } from '../lib/strings';
import { change, notify, useStore } from '../lib/store';
import { fieldsIn, put } from '../lib/values';
import { now } from '../lib/work';
import { Icon, MapPicture, useProject, useT } from '../ui/bits';
import { RowTools } from '../ui/Commands';
import { CutawayStage } from '../ui/CutawayStage';
import { FieldSet, NumberBox } from '../ui/Form';
import { Picker, type Choice } from '../ui/Picker';
import { Preview } from '../ui/Preview';
import { Records } from '../ui/Records';
import { StampEditor } from '../ui/StampEditor';

const T = {
  fresh: l('Cinemática nueva', 'New cinematic'), none: l('Todavía no hay cinemáticas. Son escenas cortas sobre un mapa, con efectos, movimientos y sonidos. Para mostrar una desde un evento, usa el comando «Mostrar una cinemática».', 'No cinematics yet. A cinematic is a short scene over a map, with effects, movement and sound. To show one from an event, use the “Play a cinematic” command.'),
  scene: l('Escena', 'Scene'), camera: l('Posición de la cámara', 'Camera position'), cameraHelp: l('Haz clic en el mapa para mover la cámara. El recuadro indica lo que se verá en pantalla.', 'Click the map to move the camera. The frame shows what will be visible on screen.'),
  blocks: l('Eventos que se rompen', 'Events that break apart'), blocksHelp: l('Se quedan en su lugar hasta ese segundo y luego se rompen en pedazos.', 'They stay in place until that second, then break into pieces.'), addBlock: l('Agregar un evento', 'Add an event'),
  game: l('En el juego', 'In the game'), see: l('Ver en el juego', 'Preview in game'), add: l('Agregar', 'Add'), what: l('Agregar a la cinemática', 'Add to the cinematic'), kits: l('Efectos prediseñados', 'Preset effects'), shapes: l('Dibujos', 'Shapes'), cues: l('Acciones', 'Cues'),
  time: l('Segundo', 'Second'), start: l('Ir al principio', 'Go to the start'), play: l('Reproducir', 'Play'), pause: l('Pausar', 'Pause'), timeline: l('Línea de tiempo', 'Timeline'), at: l('Ocurre en', 'Happens at'), move: l('Mover en el tiempo', 'Move in time'), place: l('Mover en la escena', 'Move in the scene'), drop: l('Quitar de la cinemática', 'Remove from the cinematic'), order: l('Cambiar el orden', 'Change the order'),
  empty: l('Elige un momento en la línea de tiempo y agrega un dibujo o una acción.', 'Choose a point on the timeline and add a shape or a cue.'), choose: l('Elige una fila para editarla. Arrastra su barra para moverla en el tiempo, o sus bordes para cambiar la duración.', 'Select a row to edit it. Drag its bar to move it in time, or its edges to change how long it lasts.'),
  hint: l('Haz clic en la escena para colocarlo.', 'Click the scene to position it.'), whoHint: l('Haz clic en el personaje dentro de la escena.', 'Click the character in the scene.'), stuck: l('La posición usa una fórmula que no empieza con un número. Edítala directamente en sus campos.', 'The position uses a formula that doesn’t start with a number. Edit it in its fields instead.'),
  colors: l('Colores', 'Colors'), light: l('Claro', 'Light'), mid: l('Medio', 'Medium'), dark: l('Oscuro', 'Dark'), edge: l('Borde', 'Edge'), only: l('Color', 'Color'), core: l('Centro', 'Core'), values: l('Posición y forma', 'Position and shape'), stamp: l('Dibujo', 'Drawing'),
  vars: l('Cada valor puede ser un número o una fórmula con estas variables: t, segundos desde el inicio de la escena; u, segundos desde que aparece el dibujo; p, avance de 0 a 1; k, número de copia; n, total de copias.', 'Each value can be a number or a formula with these variables: t, seconds since the scene started; u, seconds since the shape appeared; p, progress from 0 to 1; k, copy number; n, total copies.'),
  copies: (n: number): L => l(`${n} copias`, `${n} copies`), unnamed: (n: number): L => l(`Evento ${n}`, `Event ${n}`),
};
type Pick = { of: 'shapes' | 'cues'; i: number };
const SHAPE_FIELDS = fieldsIn(CUTAWAY_FIELDS.shapes), STEP = 0.05, snap = (n: number) => Math.round(Math.round(n / STEP) * STEP * 100) / 100;
const rgb = (label: L): Field => ({ kind: 'color', format: 'rgb', label, init: [255, 255, 255] });
const TONES: Fields = { 0: rgb(T.light), 1: rgb(T.mid), 2: rgb(T.dark) };
const colorsOf = (k: ShapeKind): Fields => (k === 'rock' ? { ...TONES, 3: { ...rgb(T.edge), optional: true } } : SHAPES[k].colors === 3 ? TONES : SHAPES[k].colors === 2 ? { 0: rgb(T.only), 1: rgb(T.core) } : SHAPES[k].colors ? { 0: rgb(T.only) } : {});
const CHOICES: readonly Choice[] = [
  ...Object.entries(CUTAWAY_KITS).map(([id, k]) => ({ id: `kits/${id}`, label: k.label, icon: k.icon, group: T.kits })), ...Object.entries(SHAPES).map(([id, s]) => ({ id: `shapes/${id}`, label: s.label, icon: s.icon, group: T.shapes })), ...Object.entries(CUES).map(([id, c]) => ({ id: `cues/${id}`, label: c.label, icon: c.icon, group: T.cues })),
];
let strokes = 0;

function Director({ id }: { id: string }) {
  const p = useProject(), t = useT(), e = p.data.cutaways[id], assetsAt = useStore(s => s.assetsAt), focus = useStore(s => s.focus), [second, setSecond] = useState(0), [playing, setPlaying] = useState(false), [pick, setPick] = useState<Pick | null>(null), [adding, setAdding] = useState(false), stroke = useRef(''), clock = useRef(0);
  const span = cutawaySpan(e), tile = p.data.graphics.tile, base = ['data', 'cutaways', id] as const, sel = pick && e[pick.of][pick.i] ? pick : null, shape = sel?.of === 'shapes' ? e.shapes[sel.i] : null, cue = sel?.of === 'cues' ? e.cues[sel.i] : null, live = useRef(e);
  live.current = e;
  // Un problema o una búsqueda puede apuntar a una fila.
  useEffect(() => { const m = focus?.startsWith(`data/cutaways/${id}/`) ? /\/(shapes|cues)\/(\d+)/.exec(focus.slice(`data/cutaways/${id}`.length)) : null; if (m) setPick({ of: m[1] as Pick['of'], i: Number(m[2]) }); }, [focus, id]);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now(), frame = requestAnimationFrame(function tick(time) {
      const cur = live.current, from = clock.current;
      let to = from + Math.min(0.1, (time - last) / 1000);
      last = time;
      for (const c of cur.cues) if (c.do === 'sound' && c.at >= from && c.at < to) { const file = now().data.audio.sfx[c.name]; if (file) void playFile(file, assetsAt, { id: `cut/${c.name}` }); }
      if (to >= Math.max(0.5, cur.end)) to = 0;
      clock.current = to; setSecond(to);
      frame = requestAnimationFrame(tick);
    });
    return () => { cancelAnimationFrame(frame); };
  }, [playing, assetsAt]);
  const seek = (n: number) => { const v = Math.max(0, Math.min(span, n)); clock.current = v; setSecond(v); };
  const edit = (label: L, fn: (c: CutawayEntry) => void, key?: string) => { change(label, q => { fn(q.data.cutaways[id]); }, key); };

  const add = (choice: string) => {
    const [of, kind] = choice.split('/'), at = snap(Math.min(second, e.end)), [vx, vy] = e.view.map(Math.round), near = (p.maps[e.map]?.events ?? []).map(x => [x.x, x.y] as const).sort((a, b) => Math.hypot(a[0] * tile - vx, a[1] * tile - vy) - Math.hypot(b[0] * tile - vx, b[1] * tile - vy))[0] ?? [Math.floor(vx / tile), Math.floor(vy / tile)] as const;
    const made = of === 'kits' ? CUTAWAY_KITS[kind as CutawayKitId].make(at, vx, vy) : of === 'shapes' ? { shapes: [newShape(kind as ShapeKind, at, [vx, vy], e.end)], cues: [] } : { shapes: [], cues: [newCue(kind as CutawayCue['do'], at, near)] };
    edit(T.add, c => { c.shapes.push(...made.shapes as CutawayShape[]); c.cues.push(...made.cues as CutawayCue[]); c.end = Math.max(c.end, ...made.shapes.map(s => s.to)); });
    setPick(made.shapes.length ? { of: 'shapes', i: e.shapes.length } : { of: 'cues', i: e.cues.length });
    setPlaying(false);
  };

  /** Clic en la escena: mueve lo elegido hasta ahí. */
  const place = (x: number, y: number, start: boolean) => {
    if (start) { stroke.current = `!cut${++strokes}`; setPlaying(false); }
    if (cue && 'who' in cue) { edit(T.place, c => { (c.cues[sel!.i] as { who: [number, number] }).who = [Math.floor(x / tile), Math.floor(y / tile)]; }, stroke.current); return; }
    if (!shape) return;
    const nx = moveExpr(shape.values.x, x), ny = moveExpr(shape.values.y, y);
    if (nx === null || ny === null) { if (start) notify(T.stuck, 'error'); return; }
    const ox = leadOf(shape.values.x), oy = leadOf(shape.values.y);
    edit(T.place, c => { const v = c.shapes[sel!.i].values; v.x = nx; v.y = ny; if (typeof v.x2 === 'number' && typeof v.y2 === 'number' && ox !== null && oy !== null) { v.x2 += x - ox; v.y2 += y - oy; } }, stroke.current);
  };
  const mark = shape ? [leadOf(shape.values.x) ?? NaN, leadOf(shape.values.y) ?? NaN] as const : cue && 'who' in cue ? [(cue.who[0] + 0.5) * tile, (cue.who[1] + 0.5) * tile] as const : null;

  /** Arrastrar una barra (o uno de sus bordes) por la línea de tiempo. */
  const drag = (ev: Drag<HTMLElement>, w: Pick, part: 'from' | 'to' | 'all') => {
    const track = ev.currentTarget.closest('.cut-track')!.getBoundingClientRect(), x0 = ev.clientX, key = `!cut${++strokes}`, was = w.of === 'shapes' ? [e.shapes[w.i].from, e.shapes[w.i].to] : [e.cues[w.i].at, e.cues[w.i].at];
    ev.stopPropagation(); ev.preventDefault();
    setPick(w); setPlaying(false);
    const move = (m: PointerEvent) => {
      const d = (m.clientX - x0) / track.width * span;
      if (Math.abs(m.clientX - x0) < 2) return;
      edit(T.move, c => {
        if (w.of === 'cues') { c.cues[w.i].at = Math.max(0, snap(was[0] + d)); return; }
        const s = c.shapes[w.i], len = was[1] - was[0];
        if (part === 'from') s.from = Math.max(0, Math.min(snap(was[0] + d), Math.round((s.to - STEP) * 100) / 100)); else if (part === 'to') s.to = Math.max(Math.round((s.from + STEP) * 100) / 100, snap(was[1] + d)); else { s.from = Math.max(0, snap(was[0] + d)); s.to = Math.round((s.from + len) * 100) / 100; }
      }, key);
    }, end = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', end);
  };
  const scrub = (ev: Drag<HTMLElement>) => { const r = ev.currentTarget.getBoundingClientRect(); seek((ev.clientX - r.left) / r.width * span); };
  const shift = (w: Pick, by: number) => { edit(T.order, c => { const list = c[w.of] as unknown[]; [list[w.i], list[w.i + by]] = [list[w.i + by], list[w.i]]; }); setPick({ of: w.of, i: w.i + by }); };
  const tools = (w: Pick) => <RowTools first={w.i === 0} last={w.i === e[w.of].length - 1} onShift={by => { shift(w, by); }} onDrop={() => { edit(T.drop, c => { c[w.of].splice(w.i, 1); }); setPick(null); }} onCopy={() => { edit(S.copy, c => { (c[w.of] as unknown[]).splice(w.i + 1, 0, structuredClone(e[w.of][w.i])); }); setPick({ of: w.of, i: w.i + 1 }); }} />;
  const left = (n: number) => `${n / span * 100}%`, is = (w: Pick) => sel?.of === w.of && sel.i === w.i, marks = Array.from({ length: Math.floor(span / (span > 12 ? 2 : 1)) + 1 }, (_, i) => i * (span > 12 ? 2 : 1));
  const row = (w: Pick, icon: string, name: string, bar: React.ReactNode) => <li key={`${w.of}${w.i}`} data-on={is(w) || undefined}><button type="button" aria-pressed={is(w)} onClick={() => { setPick(w); }}><Icon name={icon} /><span>{name}</span></button><div className="cut-track" onPointerDown={() => { setPick(w); }}>{bar}</div></li>;
  return (
    <div className="director">
      <CutawayStage entry={e} t={second} playing={playing} mark={mark && Number.isFinite(mark[0]) && Number.isFinite(mark[1]) ? mark : null} onSpot={shape || (cue && 'who' in cue) ? place : undefined} />
      <div className="cut-bar">
        <button type="button" className="icon" title={t(T.start)} aria-label={t(T.start)} onClick={() => { seek(0); }}><SkipBack size={16} /></button>
        <button type="button" className="icon" title={t(playing ? T.pause : T.play)} aria-label={t(playing ? T.pause : T.play)} onClick={() => { setPlaying(x => !x); }}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
        <input type="range" min={0} max={span} step={STEP} value={second} aria-label={t(T.time)} onChange={ev => { setPlaying(false); seek(Number(ev.target.value)); }} /><span className="num">{second.toFixed(2)} s</span>
        <button type="button" onClick={() => { setAdding(true); }}><Plus size={14} />{t(T.add)}</button>
      </div>
      {!e.shapes.length && !e.cues.length ? <p className="empty">{t(T.empty)}</p> : (
        <div className="cut-lines" role="group" aria-label={t(T.timeline)}>
          <div className="cut-ruler"><span /><div onPointerDown={ev => { ev.currentTarget.setPointerCapture(ev.pointerId); setPlaying(false); scrub(ev); }} onPointerMove={ev => { if (ev.buttons & 1) scrub(ev); }}>{marks.map(n => <i key={n} data-end={n > span * 0.97 || undefined} style={{ left: left(n) }}>{n}</i>)}<b style={{ left: left(second) }} /></div></div>
          <ul>
            {e.shapes.map((s, i) => row({ of: 'shapes', i }, SHAPES[s.kind].icon, `${t(SHAPES[s.kind].label)}${(s.count ?? 1) > 1 ? ` (${t(T.copies(s.count!))})` : ''}`, <span className="cut-shape" style={{ left: left(s.from), width: left(s.to - s.from) }} onPointerDown={ev => { drag(ev, { of: 'shapes', i }, 'all'); }}><i onPointerDown={ev => { drag(ev, { of: 'shapes', i }, 'from'); }} /><i onPointerDown={ev => { drag(ev, { of: 'shapes', i }, 'to'); }} /></span>))}
            {e.cues.map((c, i) => row({ of: 'cues', i }, CUES[c.do].icon, t(CUES[c.do].label), <span className="cut-cue" style={{ left: left(c.at) }} onPointerDown={ev => { drag(ev, { of: 'cues', i }, 'all'); }} />))}
          </ul>
          <div className="cut-head" aria-hidden><span /><div><b style={{ left: left(second) }} /></div></div>
        </div>
      )}
      {!sel && (e.shapes.length > 0 || e.cues.length > 0) && <p className="help">{t(T.choose)}</p>}
      {shape && <section className="cut-form" key={`s${sel!.i}`}>
        <div className="cmd-head"><strong>{t(SHAPES[shape.kind].label)}</strong>{tools(sel!)}</div><p className="help">{t(T.hint)}</p>
        <div className="grid"><FieldSet fields={SHAPE_FIELDS} path={[...base, 'shapes', sel!.i]} /></div>
        {shape.kind === 'stamp' ? <><h4>{t(T.stamp)}</h4>{shape.stamp ? <StampEditor path={[...base, 'shapes', sel!.i, 'stamp']} value={shape.stamp} /> : <button type="button" className="quiet" onClick={() => { put([...base, 'shapes', sel!.i, 'stamp'], NEW_STAMP(), T.stamp); }}><Plus size={14} />{t(S.add)}</button>}</> : <><h4>{t(T.colors)}</h4><div className="grid"><FieldSet fields={colorsOf(shape.kind)} path={[...base, 'shapes', sel!.i, 'colors']} /></div></>}
        <h4>{t(T.values)}</h4><p className="help">{t(T.vars)}</p><div className="grid"><FieldSet fields={SHAPES[shape.kind].fields} path={[...base, 'shapes', sel!.i, 'values']} /></div>
      </section>}
      {cue && <section className="cut-form" key={`c${sel!.i}`}>
        <div className="cmd-head"><strong>{t(CUES[cue.do].label)}</strong>{tools(sel!)}</div>{'who' in cue && <p className="help">{t(T.whoHint)}</p>}
        <div className="grid"><div className="field"><label htmlFor="cue-at">{t(T.at)}</label><NumberBox id="cue-at" field={{ kind: 'number', label: T.at, unit: 's', min: 0, step: STEP }} value={cue.at} onValue={n => { if (n !== undefined) put([...base, 'cues', sel!.i, 'at'], n, T.at); }} /></div><FieldSet fields={CUES[cue.do].fields} path={[...base, 'cues', sel!.i]} /></div>
      </section>}
      {adding && <Picker title={T.what} choices={CHOICES} onPick={add} onClose={() => { setAdding(false); }} />}
    </div>
  );
}

function Blocks({ id }: { id: string }) {
  const p = useProject(), t = useT(), e = p.data.cutaways[id], events = p.maps[e.map]?.events ?? [], on = e.blocks ?? [], nameOf = (n: number) => events.find(x => x.id === n)?.name || t(T.unnamed(n));
  const set = (next: number[]) => { change(T.blocks, q => { const c = q.data.cutaways[id]; if (next.length) { c.blocks = next; c.breakAt ??= Math.min(1, c.end); } else { delete c.blocks; delete c.breakAt; } }); };
  return (
    <div className="stack">
      <div className="chips">{on.map(n => <span className="chip" key={n}>{nameOf(n)}<button type="button" aria-label={`${t(S.remove)} ${nameOf(n)}`} onClick={() => { set(on.filter(x => x !== n)); }}><X size={12} /></button></span>)}
        <select value="" aria-label={t(T.addBlock)} onChange={ev => { if (ev.target.value) set([...on, Number(ev.target.value)]); }}><option value="">{t(T.addBlock)}</option>{events.filter(x => !on.includes(x.id)).map(x => <option key={x.id} value={x.id}>{nameOf(x.id)}</option>)}</select></div>
      {on.length > 0 && <div className="grid"><FieldSet fields={CUTAWAY_FIELDS} path={['data', 'cutaways', id]} only={['breakAt']} /></div>}
    </div>
  );
}

function Beside({ id }: { id: string }) {
  const p = useProject(), t = useT(), e = p.data.cutaways[id], m = p.maps[e.map]?.meta, tile = p.data.graphics.tile, zoom = p.data.options.map.zoom ?? 3, [seen, setSeen] = useState(false);
  const w = p.manifest.screen.width / zoom / tile, h = p.manifest.screen.height / zoom / tile;
  return (
    <>
      <section><h3>{t(T.game)}</h3>{seen ? <Preview show={{ kind: 'cutaway', id }} label={t(T.game)} /> : <button type="button" className="start" onClick={() => { setSeen(true); }}><Eye size={14} />{t(T.see)}</button>}</section>
      {m && <section><h3>{t(T.camera)}</h3><p className="help">{t(T.cameraHelp)}</p><div className="cut-camera"><MapPicture id={e.map} label={m.name} onCell={(x, y) => { put(['data', 'cutaways', id, 'view'], [(x + 0.5) * tile, (y + 0.5) * tile], T.camera); }} />
        <span style={{ left: `${(e.view[0] / tile - w / 2) / m.width * 100}%`, top: `${(e.view[1] / tile - h / 2) / m.height * 100}%`, width: `${w / m.width * 100}%`, height: `${h / m.height * 100}%` }} /></div></section>}
    </>
  );
}

export function Cutaways() {
  return <Records doc="cutaways" words={{ fresh: T.fresh, none: T.none }} skip={['shapes', 'breakAt']} side={id => <Beside key={id} id={id} />} parts={[{ body: id => <Director key={id} id={id} /> }, { title: T.scene, fields: ['map', 'end', 'view', 'gloom', 'size'] }, { title: T.blocks, help: T.blocksHelp, body: id => <Blocks id={id} /> }]} />;
}
