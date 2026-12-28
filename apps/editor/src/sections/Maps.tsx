// Mapas: la lista a la izquierda, el mapa al centro y a la derecha lo que corresponde a lo que se está haciendo.
import { addImported, l, lostEvents, mapIds, resizeMap, shiftMap, START_LAYERS, type L } from '@tenfold-gui/core';
import { Copy, Download, Grid3x3, Map as MapIcon, Minus, MoveDown, MoveUp, PaintBucket, Pencil, Play, Plus, Eraser, Settings2, Square, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { S } from '../lib/strings';
import { bringTiled, change, useStore } from '../lib/store';
import { addMap, duplicateMap, mapUses, openMap, removeMap, setWork, useWork, ZOOMS, type Mode, type Tool } from '../lib/work';
import { Dialog, useProject, useT } from '../ui/bits';
import { MapCanvas } from '../ui/MapCanvas';
import { SheetView } from '../ui/SheetView';
import { EventPanel } from './EventPanel';
import { CellPanel, MapPanel, PaintPanel, SolidPanel, ZonesPanel } from './MapPanels';
import { Tilesets } from './Tilesets';

const T = {
  maps: l('Mapas', 'Maps'), tilesets: l('Tilesets', 'Tilesets'), fresh: l('Mapa nuevo', 'New map'), bring: l('Traer mapas de Tiled', 'Import Tiled maps'), settings: l('Datos del mapa', 'Map settings'), none: l('Todavía no hay mapas.', 'No maps yet.'), copyOf: (n: string): L => l(`${n} (copia)`, `${n} (copy)`),
  modes: { events: l('Eventos', 'Events'), paint: l('Pintar', 'Paint'), solid: l('Paso', 'Passage'), zones: l('Zonas', 'Zones') } satisfies Record<Mode, L>, mode: l('Qué se edita', 'What to edit'),
  tools: { pen: l('Lápiz', 'Pencil'), rect: l('Rectángulo', 'Rectangle'), fill: l('Rellenar', 'Fill'), erase: l('Borrador', 'Eraser') } satisfies Record<Tool, L>, tool: l('Herramienta', 'Tool'),
  grid: l('Cuadrícula', 'Grid'), zoom: l('Zoom', 'Zoom'), out: l('Alejar', 'Zoom out'), in: l('Acercar', 'Zoom in'), fit: l('Ver todo el mapa', 'Fit the whole map'), here: l('Jugar desde aquí', 'Play from here'),
  name: l('Nombre', 'Name'), width: l('Ancho, en casillas', 'Width, in tiles'), height: l('Alto, en casillas', 'Height, in tiles'), tileset: l('Tileset', 'Tileset'), fill: l('Con qué empieza el suelo', 'What the ground starts with'), folder: l('Carpeta', 'Folder'), create: l('Crear el mapa', 'Create the map'),
  drop: (n: string): L => l(`¿Borrar «${n}»?`, `Delete “${n}”?`), dropText: (uses: number, events: number): L => l(`${events ? `Tiene ${events} ${events === 1 ? 'evento' : 'eventos'}. ` : ''}${uses ? `${uses} ${uses === 1 ? 'lugar del juego lleva' : 'lugares del juego llevan'} aquí y quedarán sin destino. ` : ''}Se puede deshacer.`, `${events ? `It has ${events} ${events === 1 ? 'event' : 'events'}. ` : ''}${uses ? `${uses} ${uses === 1 ? 'place in the game leads' : 'places in the game lead'} here and will have no destination. ` : ''}You can undo this.`),
  brought: (n: number): L => l(n === 1 ? 'Llegó 1 mapa' : `Llegaron ${n} mapas`, n === 1 ? '1 map arrived' : `${n} maps arrived`), order: l('Ordenar los mapas', 'Sort the maps'),
  size: l('Cambiar las medidas', 'Change the size'), anchor: l('Dónde queda lo que ya hay', 'Where the current content goes'), lost: (n: number): L => l(n === 1 ? 'Un evento queda afuera y se borra.' : `${n} eventos quedan afuera y se borran.`, n === 1 ? 'One event falls outside and is deleted.' : `${n} events fall outside and are deleted.`), apply: l('Cambiar', 'Change'),
};
const TOOL_ICONS: Record<Tool, ReactNode> = { pen: <Pencil size={16} strokeWidth={1.6} />, rect: <Square size={16} strokeWidth={1.6} />, fill: <PaintBucket size={16} strokeWidth={1.6} />, erase: <Eraser size={16} strokeWidth={1.6} /> };
const TOOL_KEYS: Record<Tool, string> = { pen: 'B', rect: 'R', fill: 'G', erase: 'E' };
const clampSize = (s: string) => Math.min(500, Math.max(1, Math.round(Number(s)) || 1));

function NewMapDialog({ onClose }: { onClose: () => void }) {
  const t = useT(), p = useProject(), sets = Object.keys(p.data.tilesets), [name, setName] = useState(''), [w, setW] = useState('24'), [h, setH] = useState('16'), [set, setSet] = useState(sets[0] ?? ''), [fill, setFill] = useState(0), [folder, setFolder] = useState('');
  const folders = [...new Set(Object.values(p.maps).map(m => m.meta.folder).filter(f => !!f))] as string[];
  return (
    <Dialog title={t(T.fresh)} wide onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); onClose(); addMap({ name: name.trim() || t(T.fresh), width: clampSize(w), height: clampSize(h), tileset: set, layers: START_LAYERS[p.manifest.language], fill, ...(folder.trim() ? { folder: folder.trim() } : {}) }); }}>
        <div className="grid">
          <div className="field" data-wide><label htmlFor="map-name">{t(T.name)}</label><input id="map-name" autoFocus value={name} onChange={e => { setName(e.target.value); }} /></div>
          <div className="field"><label htmlFor="map-w">{t(T.width)}</label><input id="map-w" inputMode="numeric" value={w} onChange={e => { setW(e.target.value); }} /></div>
          <div className="field"><label htmlFor="map-h">{t(T.height)}</label><input id="map-h" inputMode="numeric" value={h} onChange={e => { setH(e.target.value); }} /></div>
          <div className="field"><label htmlFor="map-set">{t(T.tileset)}</label><select id="map-set" value={set} onChange={e => { setSet(e.target.value); setFill(0); }}>{sets.map(id => <option key={id} value={id}>{p.data.tilesets[id].name}</option>)}</select></div>
          <div className="field"><label htmlFor="map-folder">{t(T.folder)}</label><input id="map-folder" list="map-folders" value={folder} onChange={e => { setFolder(e.target.value); }} /><datalist id="map-folders">{folders.map(f => <option key={f} value={f} />)}</datalist></div>
          {set && <div className="field" data-wide><label>{t(T.fill)}</label><div className="sheet-scroll short"><SheetView set={set} size={28} selection={{ tile: fill, w: 1, h: 1 }} onSelect={s => { setFill(s.tile); }} /></div></div>}
        </div>
        <div className="actions"><button type="button" onClick={onClose}>{t(S.cancel)}</button><button type="submit" className="primary">{t(T.create)}</button></div>
      </form>
    </Dialog>
  );
}

export function SizeDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const t = useT(), m = useProject().maps[id], [w, setW] = useState(String(m.meta.width)), [h, setH] = useState(String(m.meta.height)), [ax, setAx] = useState(0), [ay, setAy] = useState(0);
  const W = clampSize(w), H = clampSize(h), dx = Math.round((W - m.meta.width) * ax / 2), dy = Math.round((H - m.meta.height) * ay / 2), lost = lostEvents(m, W, H, dx, dy).length;
  return (
    <Dialog title={t(T.size)} onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); onClose(); change(T.size, p => { resizeMap(p, id, W, H, dx, dy); }); setWork({ cell: null, zoom: 0 }); }}>
        <div className="grid"><div className="field"><label htmlFor="size-w">{t(T.width)}</label><input id="size-w" autoFocus inputMode="numeric" value={w} onChange={e => { setW(e.target.value); }} /></div><div className="field"><label htmlFor="size-h">{t(T.height)}</label><input id="size-h" inputMode="numeric" value={h} onChange={e => { setH(e.target.value); }} /></div></div>
        <div className="field"><label>{t(T.anchor)}</label><div className="anchor" role="radiogroup" aria-label={t(T.anchor)}>{[0, 1, 2].flatMap(y => [0, 1, 2].map(x => <button key={`${x}${y}`} type="button" role="radio" aria-checked={ax === x && ay === y} aria-label={`${x + 1}, ${y + 1}`} onClick={() => { setAx(x); setAy(y); }} />))}</div></div>
        {lost > 0 && <p className="warning">{t(T.lost(lost))}</p>}
        <div className="actions"><button type="button" onClick={onClose}>{t(S.cancel)}</button><button type="submit" className="primary">{t(T.apply)}</button></div>
      </form>
    </Dialog>
  );
}

function MapList() {
  const t = useT(), p = useProject(), current = useWork(s => s.map), [making, setMaking] = useState(false), [dropping, setDropping] = useState(false), [notes, setNotes] = useState<{ n: number; list: L[] } | null>(null), ids = mapIds(p), m = p.maps[current];
  const folders = [...new Set(ids.map(id => p.maps[id].meta.folder ?? ''))].sort((a, b) => Number(!!a) - Number(!!b) || a.localeCompare(b));
  const bring = () => { void bringTiled().then(maps => { if (!maps?.length) return; let added: number[] = []; change(T.bring, q => { added = addImported(q, maps); }); openMap(added[0]); setNotes({ n: added.length, list: maps.flatMap(x => x.notes) }); }); };
  const tool = (label: L, icon: ReactNode, run: () => void, off = !m) => <button type="button" className="icon" title={t(label)} aria-label={t(label)} disabled={off} onClick={run}>{icon}</button>;
  return (
    <div className="map-list">
      <div className="list-head"><h2>{t(T.maps)}</h2>{tool(T.bring, <Download size={16} strokeWidth={1.6} />, bring, false)}{tool(T.fresh, <Plus size={16} strokeWidth={1.6} />, () => { setMaking(true); }, false)}</div>
      <div className="list-body">
        {!ids.length && <p className="empty">{t(T.none)}</p>}
        {folders.map(f => <section key={f}>{f && <h3>{f}</h3>}<ul>{ids.filter(id => (p.maps[id].meta.folder ?? '') === f).map(id => <li key={id}><button type="button" aria-current={id === current || undefined} onClick={() => { openMap(id); }}><span>{p.maps[id].meta.name || id}</span><span className="muted num">{p.maps[id].meta.width}×{p.maps[id].meta.height}</span></button></li>)}</ul></section>)}
      </div>
      <div className="list-tools">
        {tool(T.settings, <Settings2 size={16} strokeWidth={1.6} />, () => { setWork({ mode: 'events', event: null, cell: null, cmd: null, aim: null }); })}{tool(S.up, <MoveUp size={16} strokeWidth={1.6} />, () => { change(T.order, q => { shiftMap(q, current, -1); }); })}{tool(S.down, <MoveDown size={16} strokeWidth={1.6} />, () => { change(T.order, q => { shiftMap(q, current, 1); }); })}
        {tool(S.copy, <Copy size={16} strokeWidth={1.6} />, () => { duplicateMap(current, t(T.copyOf(m.meta.name))); })}{tool(S.del, <Trash2 size={16} strokeWidth={1.6} />, () => { setDropping(true); })}
      </div>
      {making && <NewMapDialog onClose={() => { setMaking(false); }} />}
      {dropping && m && <Dialog title={t(T.drop(m.meta.name))} onClose={() => { setDropping(false); }}><p>{t(T.dropText(mapUses(current), m.events.length))}</p><div className="actions"><button type="button" onClick={() => { setDropping(false); }}>{t(S.cancel)}</button><button type="button" className="primary" onClick={() => { setDropping(false); removeMap(current); }}>{t(S.del)}</button></div></Dialog>}
      {notes && notes.list.length > 0 && <Dialog title={t(T.brought(notes.n))} onClose={() => { setNotes(null); }}><ul className="notes">{notes.list.map((n, i) => <li key={i}>{t(n)}</li>)}</ul><div className="actions"><button type="button" className="primary" onClick={() => { setNotes(null); }}>{t(S.done)}</button></div></Dialog>}
    </div>
  );
}

function Toolbar() {
  const t = useT(), w = useWork(), i = ZOOMS.indexOf(w.zoom as (typeof ZOOMS)[number]);
  return (
    <div className="stage-bar">
      <span className="segments wide" role="radiogroup" aria-label={t(T.mode)}>{(Object.keys(T.modes) as Mode[]).map((m, k) => <button key={m} type="button" role="radio" aria-checked={w.mode === m} title={`${t(T.modes[m])} (${k + 1})`} onClick={() => { setWork({ mode: m, aim: null }); }}>{t(T.modes[m])}</button>)}</span>
      {w.mode !== 'events' && <span className="segments" role="radiogroup" aria-label={t(T.tool)}>{(Object.keys(TOOL_ICONS) as Tool[]).map(k => <button key={k} type="button" role="radio" aria-checked={w.tool === k} aria-label={t(T.tools[k])} title={`${t(T.tools[k])} (${TOOL_KEYS[k]})`} onClick={() => { setWork({ tool: k }); }}>{TOOL_ICONS[k]}</button>)}</span>}
      <span className="gap" />
      <button type="button" className="icon" aria-pressed={w.grid} title={t(T.grid)} aria-label={t(T.grid)} onClick={() => { setWork({ grid: !w.grid }); }}><Grid3x3 size={16} strokeWidth={1.6} /></button>
      <span className="zoom"><button type="button" className="icon" aria-label={t(T.out)} title={`${t(T.out)} (−)`} disabled={i <= 0} onClick={() => { setWork({ zoom: ZOOMS[i - 1] }); }}><Minus size={14} /></button><button type="button" className="quiet num" title={`${t(T.fit)} (0)`} onClick={() => { setWork({ zoom: 0 }); }}>{Math.round((w.zoom || 1) * 100)}%</button><button type="button" className="icon" aria-label={t(T.in)} title={`${t(T.in)} (+)`} disabled={i >= ZOOMS.length - 1} onClick={() => { setWork({ zoom: ZOOMS[i + 1] }); }}><Plus size={14} /></button></span>
      <button type="button" className="here" aria-pressed={w.aim?.kind === 'play'} title={`${t(T.here)} (P)`} onClick={() => { setWork({ aim: w.aim?.kind === 'play' ? null : { kind: 'play' } }); }}><Play size={14} strokeWidth={1.6} /><span>{t(T.here)}</span></button>
    </div>
  );
}

const SIDE = 'side-width', [MIN, MAX] = [320, 760];
/** El panel de la derecha, que se ensancha arrastrando su borde. */
export function Side({ children }: { children: ReactNode }) {
  const [width, setWidth] = useState(() => Math.min(MAX, Math.max(MIN, Number(localStorage.getItem(SIDE)) || 380)));
  return (
    <aside className="side-panel" style={{ width }}>
      <span className="grip" onPointerDown={e => { e.preventDefault(); const x = e.clientX, el = e.currentTarget; el.setPointerCapture(e.pointerId); el.onpointermove = m => { setWidth(Math.min(MAX, Math.max(MIN, width + x - m.clientX))); }; el.onpointerup = m => { el.onpointermove = el.onpointerup = null; localStorage.setItem(SIDE, String(Math.min(MAX, Math.max(MIN, width + x - m.clientX)))); }; }} />
      <div className="side-body">{children}</div>
    </aside>
  );
}

export function Maps() {
  const t = useT(), p = useProject(), w = useWork(), m = p.maps[w.map], event = m?.events.findIndex(e => e.id === w.event) ?? -1;
  const tabs = <div className="tabs view-tabs" role="tablist">{(['maps', 'tilesets'] as const).map(v => <button key={v} type="button" role="tab" aria-selected={w.view === v} onClick={() => { setWork({ view: v, aim: null }); useStore.setState({ focus: null }); }}>{t(T[v])}</button>)}</div>;
  if (w.view === 'tilesets') return <><div className="work-head">{tabs}</div><Tilesets /></>;
  return (
    <>
      <div className="work-head">{tabs}</div>
      <div className="work">
        <MapList />
        {m ? <div className="stage"><Toolbar /><MapCanvas /></div> : <div className="stage none"><MapIcon size={24} strokeWidth={1.4} /><p>{t(T.none)}</p></div>}
        {m && <Side key={w.mode === 'events' ? `${w.map}/${w.event ?? ''}` : w.mode}>{w.mode === 'paint' ? <PaintPanel /> : w.mode === 'solid' ? <SolidPanel /> : w.mode === 'zones' ? <ZonesPanel /> : event >= 0 ? <EventPanel index={event} /> : w.cell ? <CellPanel /> : <MapPanel />}</Side>}
      </div>
    </>
  );
}
