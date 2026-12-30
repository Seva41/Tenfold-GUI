// Los paneles del mapa: sus datos, una casilla vacía, las capas y los tiles para pintar, por dónde se pasa y las zonas.
import { addLayer, AMBIENT_KINDS, AMBIENTS, setWeather, WEATHERS, type AmbientKind, dropTileset, EVENT_TEMPLATES, inherited, isAbove, l, layerName, META_FIELDS, moveLayer, removeLayer, setAbove, type L, type TemplateId } from '@tenfold-studio/core';
import { ArrowDown, ArrowUp, Eye, EyeOff, Flag, Play, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { blobsOf, imageNow } from '../lib/draw';
import { S } from '../lib/strings';
import { change, useStore } from '../lib/store';
import { addEvent, playFrom, setWork, startHere, useWork } from '../lib/work';
import { Icon, useProject, useT } from '../ui/bits';
import { FieldSet } from '../ui/Form';
import { regionColor } from '../ui/MapCanvas';
import { Preview } from '../ui/Preview';
import { SheetView } from '../ui/SheetView';
import { SizeDialog } from './Maps';

const T = {
  map: l('Datos del mapa', 'Map settings'), size: l('Medidas', 'Size'), resize: l('Cambiar…', 'Change…'), sets: l('Tilesets del mapa', 'Map tilesets'), dropSet: l('Quitar el tileset del mapa', 'Remove the tileset from the map'),
  tip: l('Haz clic en una casilla para agregar un evento o empezar a jugar desde ahí.', 'Click a tile to add an event or start playing from there.'),
  cell: (x: number, y: number): L => l(`Casilla ${x}, ${y}`, `Tile ${x}, ${y}`), here: l('Jugar desde aquí', 'Play from here'), start: l('Usar como punto de inicio', 'Set as starting point'), isStart: l('Punto de inicio de la partida', 'Starting point of the game'), fresh: l('Agregar un evento', 'Add an event'),
  layers: l('Capas', 'Layers'), layer: l('Capa', 'Layer'), addLayer: l('Agregar una capa', 'Add a layer'), show: l('Mostrar u ocultar', 'Show or hide'), opacity: l('Opacidad', 'Opacity'), above: l('Se dibuja sobre los personajes', 'Drawn over the characters'), hidden: l('Las capas ocultas tampoco se ven en el juego.', 'Hidden layers don’t appear in the game either.'),
  tiles: l('Tiles', 'Tiles'), autos: l('Pinceles automáticos', 'Automatic brushes'), pick: l('Arrastra para elegir varios tiles. Con clic derecho en el mapa copias el que está ahí.', 'Drag to select several tiles. Right-click the map to pick up the tile there.'), edit: l('Editar el tileset', 'Edit the tileset'), noSet: l('El proyecto no tiene tilesets.', 'The project has no tilesets.'),
  solid: l('Paso', 'Passage'), solidHelp: l('Las casillas en rojo bloquean el paso. Cada una usa lo que define su tileset, pero aquí puedes cambiarla.', 'Red tiles can’t be walked on. Each one uses the passage set in its tileset, but you can change it here.'), whole: l('Casilla entera', 'Whole tile'), oneSide: l('Un lado', 'One side'), sideHelp: l('Haz clic cerca de un borde para bloquearlo o abrirlo. Sirve para barandas y desniveles.', 'Click near an edge to block or open it. Useful for railings and ledges.'), reset: l('Restablecer según el tileset', 'Reset to the tileset’s values'),
  zones: l('Zonas', 'Zones'), kinds: { region: l('Regiones', 'Regions'), counter: l('Mostradores', 'Counters'), brush: l('Maleza', 'Tall grass'), ambient: l('Ambiente', 'Ambience') }, zoneHelp: { ambient: l('Efectos animados como agua, hojas o mariposas. Vienen del tileset, pero aquí puedes cambiarlos.', 'Animated effects such as water, leaves or butterflies. They come from the tileset, but you can change them here.'), region: l('Asigna un número a cada zona para limitar dónde hay combates al azar.', 'Give each area a number to limit where random battles happen.'), counter: l('Permiten hablar con alguien que está al otro lado.', 'Let the player talk to someone on the other side.'), brush: l('Los combates al azar son más frecuentes en la maleza.', 'Random battles are more frequent in tall grass.') },
  region: l('Región', 'Region'), ice: (n: number): L => l(`La región ${n} es hielo. Los personajes se deslizan al pisarla.`, `Region ${n} is ice. Characters slide when they step on it.`), battles: l('Combates al azar', 'Random battles'), kind: l('Qué pintar', 'What to paint'), weather: l('Clima', 'Weather'), clouds: l('Sombras de nubes', 'Cloud shadows'), clear: l('Despejado', 'Clear'), seeIt: l('Ver el mapa en el juego', 'Preview the map in the game'),
};

export function MapPanel() {
  const t = useT(), p = useProject(), id = useWork(s => s.map), m = p.maps[id], [sizing, setSizing] = useState(false);
  return (
    <>
      <h2>{t(T.map)}</h2>
      <p className="muted">{t(T.tip)}</p>
      <div className="grid">
        <FieldSet fields={META_FIELDS} path={['maps', id, 'meta']} />
        <div className="field" data-wide><div className="field-head"><label>{t(T.size)}</label></div><span className="inline-row"><span className="num">{m.meta.width} × {m.meta.height}</span><button type="button" onClick={() => { setSizing(true); }}>{t(T.resize)}</button></span></div>
        <div className="field" data-wide><div className="field-head"><label>{t(T.sets)}</label></div><ul className="plain-list">{m.tiled.tilesets.map(s => <li key={s.name}><button type="button" className="link" onClick={() => { setWork({ view: 'tilesets', tileset: s.name }); }}>{p.data.tilesets[s.name]?.name ?? s.name}</button><button type="button" className="icon" title={t(T.dropSet)} aria-label={`${t(T.dropSet)}: ${s.name}`} onClick={() => { change(T.dropSet, q => { dropTileset(q, q.maps[id], s.name); }); }}><Trash2 size={14} /></button></li>)}</ul></div>
      </div>
      {sizing && <SizeDialog id={id} onClose={() => { setSizing(false); }} />}
    </>
  );
}

export function CellPanel() {
  const t = useT(), p = useProject(), { map, cell } = useWork(), [x, y] = cell!, s = p.manifest.start, here = s.map === map && s.x === x && s.y === y;
  return (
    <>
      <h2>{t(T.cell(x, y))}</h2>
      <div className="stack"><button type="button" onClick={() => { playFrom(x, y); }}><Play size={14} strokeWidth={1.6} />{t(T.here)}</button><button type="button" disabled={here} onClick={() => { startHere(x, y); }}><Flag size={14} strokeWidth={1.6} />{t(here ? T.isStart : T.start)}</button></div>
      <h3>{t(T.fresh)}</h3>
      <ul className="templates">{(Object.keys(EVENT_TEMPLATES) as TemplateId[]).map(id => { const e = EVENT_TEMPLATES[id]; return <li key={id}><button type="button" data-template={id} onClick={() => { addEvent(id, x, y); }}><Icon name={e.icon} /><span><strong>{t(e.label)}</strong><span className="muted">{t(e.help)}</span></span></button></li>; })}</ul>
    </>
  );
}

function Layers() {
  const t = useT(), p = useProject(), { map, layer } = useWork(), { layers } = p.maps[map].tiled, y = layers[layer], sets = p.data.tilesets;
  const edit = (name: L, fn: (q: typeof y) => void, key?: string) => { change(name, q => { fn(q.maps[map].tiled.layers[layer]); }, key && `layer/${map}/${layer}/${key}`); };
  const [name, setName] = useState(y?.name ?? '');
  useEffect(() => { setName(y?.name ?? ''); }, [y?.name]);
  const shift = (by: number) => { change(T.layers, q => { moveLayer(q.maps[map], sets, layer, layer + by); }); setWork({ layer: layer + by }); };
  return (
    <section>
      <div className="list-head"><h2>{t(T.layers)}</h2>
        <button type="button" className="icon" aria-label={t(S.up)} title={t(S.up)} disabled={layer >= layers.length - 1} onClick={() => { shift(1); }}><ArrowUp size={14} /></button><button type="button" className="icon" aria-label={t(S.down)} title={t(S.down)} disabled={layer <= 0} onClick={() => { shift(-1); }}><ArrowDown size={14} /></button>
        <button type="button" className="icon" aria-label={t(S.del)} title={t(S.del)} disabled={layers.length < 2} onClick={() => { change(T.layers, q => { removeLayer(q.maps[map], sets, layer); }); }}><Trash2 size={14} /></button>
        <button type="button" className="icon" aria-label={t(T.addLayer)} title={t(T.addLayer)} onClick={() => { let to = 0; change(T.addLayer, q => { to = addLayer(q.maps[map], t(T.layer), layer); }); setWork({ layer: to }); }}><Plus size={16} strokeWidth={1.6} /></button></div>
      <ul className="layers">{layers.map((q, i) => ({ q, i })).reverse().map(({ q, i }) => (
        <li key={q.id} data-on={i === layer || undefined}><button type="button" className="layer" aria-pressed={i === layer} onClick={() => { setWork({ layer: i }); }}><span>{q.name}</span>{isAbove(q) && <ArrowUp size={12} aria-label={t(T.above)} />}</button><button type="button" className="icon" aria-pressed={!q.visible} aria-label={`${t(T.show)}: ${q.name}`} title={t(T.show)} onClick={() => { change(T.show, r => { r.maps[map].tiled.layers[i].visible = !q.visible; }); }}>{q.visible ? <Eye size={14} /> : <EyeOff size={14} />}</button></li>
      ))}</ul>
      {y && <div className="grid layer-form">
        <div className="field"><div className="field-head"><label htmlFor="layer-name">{t(META_FIELDS.name.label)}</label></div><input id="layer-name" value={name} onChange={e => { setName(e.target.value); }} onBlur={() => { if (name.trim() && name !== y.name) edit(S.rename, q => { q.name = layerName(p.maps[map].tiled, name, layer); }); else setName(y.name); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></div>
        <div className="field"><div className="field-head"><label htmlFor="layer-alpha">{t(T.opacity)}</label></div><input id="layer-alpha" type="range" min={0} max={1} step={0.05} value={y.opacity} onChange={e => { edit(T.opacity, q => { q.opacity = Number(e.target.value); }, 'opacity'); }} /></div>
        <div className="field" data-kind="bool" data-wide><div className="field-head"><label htmlFor="layer-above">{t(T.above)}</label></div><input id="layer-above" type="checkbox" role="switch" checked={isAbove(y)} onChange={e => { const on = e.target.checked; edit(T.above, q => { setAbove(q, on); }); }} /></div>
        {!y.visible && <p className="help" data-wide>{t(T.hidden)}</p>}
      </div>}
    </section>
  );
}

export function PaintPanel() {
  // Los tiles de la paleta se achican para que la hoja quepa a lo ancho, hasta donde se distinguen.
  const holder = useRef<HTMLDivElement>(null), [room, setRoom] = useState(0);
  useEffect(() => { const el = holder.current; if (!el) return; const ro = new ResizeObserver(() => { setRoom(el.clientWidth); }); ro.observe(el); return () => { ro.disconnect(); }; }, []);
  const t = useT(), p = useProject(), w = useWork(), at = useStore(s => s.assetsAt), [, redraw] = useState(0), ids = Object.keys(p.data.tilesets), used = p.maps[w.map].tiled.tilesets.map(s => s.name), set = p.data.tilesets[w.tileset] ? w.tileset : used.find(s => p.data.tilesets[s]) ?? ids[0], s = p.data.tilesets[set], b = w.brush;
  const autos = s ? blobsOf(p, [set], at, path => imageNow(path, at, () => { redraw(n => n + 1); })) : [];
  return (
    <>
      <Layers />
      <section ref={holder}>
        <div className="list-head"><h2>{t(T.tiles)}</h2>{s && <button type="button" className="quiet" onClick={() => { setWork({ view: 'tilesets', tileset: set }); }}>{t(T.edit)}</button>}</div>
        {!s ? <p className="empty">{t(T.noSet)} <button type="button" className="link" onClick={() => { setWork({ view: 'tilesets' }); }}>{t(S.add)}</button></p> : <>
          {ids.length > 1 && <select aria-label={t(T.tiles)} value={set} onChange={e => { setWork({ tileset: e.target.value }); }}>{ids.map(id => <option key={id} value={id}>{p.data.tilesets[id].name}</option>)}</select>}
          {autos.length > 0 && <><h3>{t(T.autos)}</h3><div className="autos">{autos.map(a => <button key={a.index} type="button" aria-pressed={!!b && 'auto' in b && b.set === set && b.auto === a.index} onClick={() => { setWork({ brush: { set, auto: a.index }, tool: w.tool === 'erase' ? 'pen' : w.tool }); }}><SheetView set={set} only={a.row * a.columns + a.col} size={24} />{s.autotiles![a.index].name}</button>)}</div></>}
          <div className="sheet-scroll"><SheetView set={set} size={Math.max(20, Math.min(40, Math.floor((room || 320) / s.columns)))} selection={b && !('auto' in b) && b.set === set && b.tiles[0] >= 0 ? { tile: b.tiles[0], w: b.w, h: b.h } : null} onSelect={r => { setWork({ tool: w.tool === 'erase' ? 'pen' : w.tool, brush: { set, w: r.w, h: r.h, tiles: Array.from({ length: r.w * r.h }, (_, i) => { const n = r.tile + Math.floor(i / r.w) * s.columns + i % r.w; return n < s.count ? n : -1; }) } }); }} /></div>
          <p className="help">{t(T.pick)}</p>
        </>}
      </section>
    </>
  );
}

export function SolidPanel() {
  const t = useT(), { side, map } = useWork();
  return (
    <>
      <h2>{t(T.solid)}</h2><p className="muted">{t(T.solidHelp)}</p>
      <span className="segments wide" role="radiogroup">{([false, true] as const).map(v => <button key={String(v)} type="button" role="radio" aria-checked={side === v} onClick={() => { setWork({ side: v }); }}>{t(v ? T.oneSide : T.whole)}</button>)}</span>
      {side && <p className="help">{t(T.sideHelp)}</p>}
      <button type="button" onClick={() => { const p = useStore.getState().project!, { tiled } = p.maps[map], next = p.maps[map].meta.collision.map((_, i) => inherited(p.data.tilesets, tiled, i).solid); change(T.reset, q => { q.maps[map].meta.collision = next; }); }}>{t(T.reset)}</button>
    </>
  );
}

function AmbientZone({ map }: { map: number }) {
  const t = useT(), m = useProject().maps[map], kind = useWork(s => s.ambient), { weather, clouds } = m.meta.ambient ?? {}, [seen, setSeen] = useState(false);
  return (
    <>
      <div className="ambients" role="radiogroup" aria-label={t(T.kind)}>{AMBIENT_KINDS.map((k: AmbientKind) => <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => { setWork({ ambient: k }); }}><i style={{ background: AMBIENTS[k].color }} /><span><strong>{t(AMBIENTS[k].label)}</strong><span className="muted">{t(AMBIENTS[k].help)}</span></span></button>)}</div>
      <div className="grid">
        <div className="field"><label htmlFor="map-weather">{t(T.weather)}</label><select id="map-weather" value={weather ?? ''} onChange={e => { const v = e.target.value as NonNullable<typeof weather> | ''; change(T.weather, q => { setWeather(q.maps[map], { weather: v }); }); }}><option value="">{t(T.clear)}</option>{WEATHERS.map(w => <option key={w.value} value={w.value}>{t(w.label)}</option>)}</select></div>
        <div className="field" data-kind="bool"><div className="field-head"><label htmlFor="map-clouds">{t(T.clouds)}</label></div><input id="map-clouds" type="checkbox" role="switch" checked={!!clouds} onChange={e => { const on = e.target.checked; change(T.clouds, q => { setWeather(q.maps[map], { clouds: on }); }); }} /></div>
      </div>
      {seen ? <Preview show={{ kind: 'map', map }} label={t(T.seeIt)} /> : <button type="button" className="start" onClick={() => { setSeen(true); }}><Eye size={14} />{t(T.seeIt)}</button>}
    </>
  );
}

export function ZonesPanel() {
  const t = useT(), p = useProject(), { zone, region, map } = useWork(), ice = p.data.options.map.iceRegion ?? 9, used = new Set(p.maps[map].meta.regions), shown = [...new Set([...Array.from({ length: 12 }, (_, i) => i + 1), ...used, region])].filter(n => n > 0).sort((a, b) => a - b);
  return (
    <>
      <h2>{t(T.zones)}</h2>
      <span className="segments wide" role="radiogroup">{(['region', 'ambient', 'counter', 'brush'] as const).map(z => <button key={z} type="button" role="radio" aria-checked={zone === z} onClick={() => { setWork({ zone: z }); }}>{t(T.kinds[z])}</button>)}</span>
      <p className="muted">{t(T.zoneHelp[zone])}</p>
      {zone === 'ambient' && <AmbientZone map={map} />}
      {zone === 'region' && <>
        <div className="regions" role="radiogroup" aria-label={t(T.region)}>{shown.map(n => <button key={n} type="button" role="radio" aria-checked={region === n} aria-label={`${t(T.region)} ${n}`} onClick={() => { setWork({ region: n }); }}><i style={{ background: regionColor(n) }} />{n}</button>)}</div>
        <div className="field"><label htmlFor="region-n">{t(T.region)}</label><input id="region-n" inputMode="numeric" value={region} onChange={e => { const n = Math.round(Number(e.target.value)); if (n >= 1 && n <= 255) setWork({ region: n }); }} /></div>
        <p className="help">{t(T.ice(ice))}</p>
        <div className="grid"><FieldSet fields={{ encounters: META_FIELDS.encounters, encounterStep: META_FIELDS.encounterStep, level: META_FIELDS.level }} path={['maps', map, 'meta']} /></div>
      </>}
    </>
  );
}
