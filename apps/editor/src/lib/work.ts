// En qué está quien trabaja sobre un mapa: qué mapa, con qué herramienta, qué evento y qué comando tiene abiertos. No es parte
// del proyecto, así que no se deshace; lo que cambia el proyecto pasa por `change`.
import { copyMap, createMap, DOCS, l, mapIds, type AmbientKind, type DocName, type Trial, pasteEvent, freeCell, placeTemplate, usesOf, type Clip, type MapDoc, type NewMap, type Path, type Project, type TemplateId } from '@tenfold-studio/core';
import type { Dir } from 'tenfold-engine/events/dsl';
import { create } from 'zustand';
import { SECTIONS } from './strings';
import { change, go, play, useStore, type InterfaceTab, type SectionId, type SoundTab } from './store';

export type Mode = 'events' | 'paint' | 'solid' | 'zones';
export type Tool = 'pen' | 'rect' | 'fill' | 'erase';
/** Tiles elegidos en un tileset (`flip`: los bits de volteo, si se tomaron del mapa), o uno de sus pinceles automáticos. */
export type Brush = { set: string; w: number; h: number; tiles: readonly number[]; flip?: number } | { set: string; auto: number };
/** El próximo clic en el mapa no edita: elige una casilla o dibuja una ruta. */
export type Aim = { kind: 'play' } | { kind: 'route'; path: Path };

interface Work {
  view: 'maps' | 'tilesets';
  map: number; mode: Mode; tool: Tool;
  layer: number; brush: Brush | null;
  side: boolean; zone: 'region' | 'counter' | 'brush' | 'ambient'; region: number; ambient: AmbientKind;
  zoom: number; grid: boolean;
  /** Casilla elegida, evento elegido (por su número), página y comando abierto (su ruta). */
  cell: [number, number] | null; event: number | null; page: number; cmd: string | null;
  aim: Aim | null;
  tileset: string;
  /** La ficha abierta de cada documento (en los gráficos, `characters/…`). */
  picked: Partial<Record<DocName, string>>;
  /** Lo que se prueba en el simulador. */
  trial: Trial | null; fights: number;
}
export const ZOOMS = [0.25, 0.5, 1, 1.5, 2, 3, 4, 6, 8] as const;
const start: Work = { view: 'maps', map: 0, mode: 'events', tool: 'pen', layer: 0, brush: null, side: false, zone: 'region', region: 1, ambient: 'water', zoom: 0, grid: true, cell: null, event: null, page: 0, cmd: null, aim: null, tileset: '', picked: {}, trial: null, fights: 1000 };
export const useWork = create<Work>(() => start);
export const setWork = useWork.setState, work = useWork.getState;

// Otro proyecto empieza de cero; si el mapa o el evento abiertos desaparecen (al deshacer, por ejemplo), se sueltan.
useStore.subscribe((s, before) => {
  if (s.project === before.project) return;
  if (!s.project || s.dir !== before.dir || !before.project) { setWork({ ...start, map: s.project?.manifest.start.map ?? 0 }); if (!s.project) return; }
  const w = work(), m = s.project.maps[w.map];
  if (!m) { const ids = mapIds(s.project); setWork({ map: ids.includes(s.project.manifest.start.map) ? s.project.manifest.start.map : ids[0] ?? 0, event: null, cell: null, cmd: null, layer: 0, aim: null }); return; }
  const e = w.event === null ? undefined : m.events.find(x => x.id === w.event);
  if (w.event !== null && !e) setWork({ event: null, cmd: null, aim: null });
  else if (e && w.page >= e.pages.length) setWork({ page: e.pages.length - 1, cmd: null, aim: null });
  if (w.layer >= m.tiled.layers.length) setWork({ layer: m.tiled.layers.length - 1 });
});

export const now = (): Project => useStore.getState().project!;
export const mapNow = (): MapDoc | undefined => now()?.maps[work().map];

export const openMap = (map: number) => { if (map !== work().map) setWork({ map, event: null, cell: null, cmd: null, page: 0, layer: 0, aim: null }); setWork({ view: 'maps' }); };
export const pickEvent = (id: number | null, page = 0) => { const e = mapNow()?.events.find(x => x.id === id); setWork({ mode: 'events', event: e ? id : null, page, cmd: null, aim: null, cell: e ? [e.x, e.y] : null }); };

export const pickEntry = (doc: DocName, id: string) => { setWork(w => ({ picked: { ...w.picked, [doc]: id } })); };
const DATA: readonly SectionId[] = ['actors', 'battle', 'items'];
/** En qué pestaña de Interfaz y de Sonido está cada dato. */
const interfaceTab = (path: Path): InterfaceTab => (path[1] === 'interface' ? (path[2] === undefined || path[2] === 'theme' ? 'look' : 'menus') : path[1] === 'world' ? 'menus' : path[1] as InterfaceTab);
const soundTab = (k: unknown): SoundTab => (k === 'sfx' || k === 'sfxAliases' ? 'sfx' : k === 'cues' || k === 'ui' || k === 'volume' ? 'moments' : k === 'zones' || k === 'zoneAliases' || k === 'preloadZones' ? 'zones' : 'music');

const has = (v: unknown, k: string): boolean => !!v && typeof v === 'object' && typeof (v as Record<string, unknown>)[k] === 'string';
/** Lleva a cualquier lugar del proyecto: el mapa, el evento, su página y el comando, o el campo de un ajuste. */
export function reveal(path: Path, cell?: { x: number; y: number }) {
  const p = now(), focus = path.join('/');
  const command = () => { let o: unknown = p, last: string | null = null; path.forEach((k, i) => { o = (o as Record<string | number, unknown> | undefined)?.[k]; if (typeof k === 'number' && has(o, 't')) last = path.slice(0, i + 1).join('/'); }); return last; };
  if (path[0] === 'maps') {
    go('maps', { focus });
    if (path[1] === undefined) return true;
    openMap(Number(path[1]));
    const e = path[2] === 'events' ? p.maps[Number(path[1])]?.events[Number(path[3])] : undefined;
    if (e) { pickEvent(e.id, path[4] === 'pages' ? Number(path[5]) : 0); setWork({ cmd: command() }); } else setWork({ mode: path[2] === 'tiled' ? 'paint' : 'events', event: null, cell: cell ? [cell.x, cell.y] : null });
  } else if (path[0] === 'data' && path[1] === 'common') { go('story', { focus, tab: 'common', pick: String(path[2] ?? '') }); setWork({ cmd: command() }); }
  else if (path[0] === 'data' && path[1] === 'tilesets') { go('maps', { focus }); setWork({ view: 'tilesets', ...(path[2] === undefined ? {} : { tileset: String(path[2]) }) }); }
  else if (path[0] === 'data' && SECTIONS.interface.docs.includes(path[1] as DocName)) { if (path[1] === 'tutorials' && path[2] !== undefined) pickEntry('tutorials', String(path[2])); go('interface', { focus, tab: interfaceTab(path) }); }
  else if (path[0] === 'data' && path[1] === 'audio') { const tab = soundTab(path[2]); if (path[3] !== undefined && (tab === 'music' || tab === 'sfx')) pickEntry('audio', `${tab}/${path[3]}`); go('sound', { focus, tab }); }
  else if (path[0] === 'data' && path[1] === 'cutaways') { if (path[2] !== undefined) pickEntry('cutaways', String(path[2])); go('cutaways', { focus }); }
  else if (path[0] === 'data' && path[1] === 'options') go('settings', { focus, tab: path[2] === 'keys' ? 'keys' : 'options' });
  else if (path[0] === 'plugins') go('plugins', { focus, pick: String(path[1] ?? '') });
  else if (path[0] === 'manifest') go('settings', { focus, tab: 'game' });
  else if (path[0] === 'data') {
    const doc = path[1] as DocName, section = DATA.find(k => SECTIONS[k].docs.includes(doc));
    if (!section) return false;
    if (path[2] !== undefined && (DOCS[doc].shape === 'many' || (doc === 'graphics' && path[3] !== undefined))) pickEntry(doc, doc === 'graphics' ? `${path[2]}/${path[3]}` : String(path[2]));
    go(section, { focus, tab: doc });
  } else return false;
  return true;
}

// ---------- Acciones ----------

const L = {
  newMap: l('Crear un mapa', 'Create a map'), copyMap: l('Duplicar un mapa', 'Duplicate a map'), dropMap: l('Borrar un mapa', 'Delete a map'), newEvent: l('Crear un evento', 'Create an event'), paste: l('Pegar un evento', 'Paste an event'), drop: l('Borrar un evento', 'Delete an event'),
  move: l('Mover un evento', 'Move an event'), start: l('Cambiar el punto de inicio', 'Change the starting point'),
};
export function addMap(o: NewMap) { let id = 0; change(L.newMap, p => { id = createMap(p, o); }); openMap(id); }
export function duplicateMap(id: number, name: string) { const from = now().maps[id]; let to = 0; change(L.copyMap, p => { to = copyMap(p, from, name); }); openMap(to); }
export const removeMap = (id: number) => { change(L.dropMap, p => { delete p.maps[id]; }); };
/** Cuántos lugares llevan a un mapa (la partida nueva también cuenta). */
export const mapUses = (id: number) => usesOf(now(), 'map', String(id)).filter(x => !(x[0] === 'maps' && x[1] === id)).length;

export function addEvent(template: TemplateId, x: number, y: number) {
  const { map } = work();
  let index = 0, focus: Path | undefined;
  change(L.newEvent, p => { ({ index, focus } = placeTemplate(p, map, x, y, template, p.manifest.language)); });
  pickEvent(now().maps[map].events[index].id);
  if (focus) setWork({ cmd: ['maps', map, 'events', index, ...focus].join('/') });
}
export function addPasted(clip: Extract<Clip, { tenfold: 'event' }>, at: [number, number] | null) {
  const { map } = work(), m = mapNow();
  if (!m) return;
  const [x, y] = freeCell(m, ...(at ?? [clip.event.x, clip.event.y]));
  let index = 0;
  change(L.paste, p => { index = pasteEvent(p, map, x, y, clip); });
  pickEvent(now().maps[map].events[index].id);
}
export function removeEvent(id: number) { const { map } = work(); change(L.drop, p => { p.maps[map].events = p.maps[map].events.filter(e => e.id !== id); }); }
export function moveEvent(id: number, x: number, y: number, key?: string) {
  const { map } = work();
  change(L.move, p => { const e = p.maps[map].events.find(q => q.id === id); if (e) { e.x = x; e.y = y; } }, key);
  setWork({ cell: [x, y] });
}
export function startHere(x: number, y: number) { const { map } = work(); change(L.start, p => { Object.assign(p.manifest.start, { map, x, y }); }); }
export function playFrom(x: number, y: number, dir: Dir = 'down') { setWork({ aim: null }); void play({ map: work().map, x, y, dir }); }
