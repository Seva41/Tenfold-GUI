// Tilesets: cada hoja con lo que hereda una casilla al pintar con sus tiles, y sus pinceles automáticos.
import { AMBIENT_KINDS, AMBIENTS, BLOB_COLS, BLOB_ROWS, l, mapIds, recutTileset, setTileProps, sliceSheet, slug, type L, type TileProps, type TilesetEntry } from '@tenfold-studio/core';
import { ImagePlus, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { loadImage } from '../lib/draw';
import { S } from '../lib/strings';
import { bring, change, useStore } from '../lib/store';
import { choicesOf, put } from '../lib/values';
import { now, setWork, useWork } from '../lib/work';
import { useProject, useT } from '../ui/bits';
import { SheetView, type Pick } from '../ui/SheetView';
import { Side } from '../ui/Side';

const T = {
  title: l('Tilesets', 'Tilesets'), fresh: l('Importar un tileset', 'Import a tileset'), none: l('Importa una imagen con tus tiles para empezar.', 'Import an image with your tiles to get started.'), drop: l('Borrar el tileset', 'Delete the tileset'), inUse: (n: number): L => l(n === 1 ? 'Se usa en 1 mapa. Quítalo de ahí primero.' : `Se usa en ${n} mapas. Quítalo de ellos primero.`, n === 1 ? 'It’s used in 1 map. Remove it there first.' : `It’s used in ${n} maps. Remove it there first.`),
  name: l('Nombre', 'Name'), image: l('Imagen', 'Image'), tile: l('Tamaño del tile', 'Tile size'), margin: l('Margen de la hoja', 'Sheet margin'), spacing: l('Espacio entre tiles', 'Space between tiles'), cut: l('Cambiar la hoja', 'Change the sheet'), sheet: l('Hoja', 'Sheet'), other: l('Las casillas de este proyecto tienen otro tamaño, así que los tiles se ajustarán.', 'This project uses a different tile size, so these tiles will be scaled to fit.'),
  picked: (n: number): L => l(n === 1 ? 'Tile elegido' : `${n} tiles elegidos`, n === 1 ? 'Selected tile' : `${n} tiles selected`), pick: l('Elige uno o más tiles para cambiar sus propiedades. Los mapas se actualizan, menos las casillas que cambiaste a mano.', 'Select one or more tiles to change their properties. Maps are updated, except for tiles you changed by hand.'),
  props: l('Propiedades del tile', 'Tile properties'), solid: l('Paso', 'Passage'), solids: { any: l('No cambia', 'No effect'), block: l('Bloquea', 'Blocks'), pass: l('Permite el paso', 'Allows passage'), some: l('Algunos lados', 'Some sides') }, passHelp: l('«Permite el paso» tiene prioridad sobre las capas de abajo. Sirve, por ejemplo, para un puente sobre el agua.', '“Allows passage” overrides the layers below. You can use it for a bridge over water, for example.'),
  sides: { 8: l('Arriba', 'Top'), 1: l('Abajo', 'Bottom'), 2: l('Izquierda', 'Left'), 4: l('Derecha', 'Right') }, counter: l('Es un mostrador', 'Is a counter'), brush: l('Es maleza', 'Is tall grass'), above: l('Se dibuja sobre los personajes', 'Drawn over the characters'), region: l('Región', 'Region'), noRegion: l('Ninguna', 'None'), ambient: l('Ambiente', 'Ambience'),
  autos: l('Pinceles automáticos', 'Automatic brushes'), autoHelp: l('Eligen automáticamente la pieza que coincide con las de alrededor. Usan una plantilla de 47 piezas en 10 × 5 tiles. Elige su esquina superior izquierda y agrégala.', 'They choose the piece that matches the ones around it. They use a 47-piece template of 10 × 5 tiles. Select its top left corner and add it.'), addAuto: l('Agregar desde el tile elegido', 'Add from the selected tile'), auto: l('Pincel', 'Brush'), ground: l('Fondo', 'Background'), clear: l('Transparente', 'Transparent'), corner: l('Color de la esquina', 'Corner color'), noFit: l('No hay espacio para 10 × 5 tiles desde ahí.', 'There’s no room for 10 × 5 tiles from there.'),
};

async function bringTileset() {
  const file = (await bring('image', 'tiles'))?.[0], { assetsAt } = useStore.getState(), img = file && await loadImage(file, assetsAt);
  if (!file || !img) return;
  const p = now(), tile = p.data.graphics.tile, title = file.split('/').pop()!.replace(/\.\w+$/, ''), base = slug(title, 'tileset');
  let id = base;
  for (let n = 2; p.data.tilesets[id]; n++) id = `${base}-${n}`;
  change(T.fresh, q => { q.data.tilesets[id] = { name: title, image: file, tile, ...sliceSheet(img.width, img.height, tile), props: {} }; });
  setWork({ tileset: id });
}

/** El color del primer píxel de un tile: el fondo de las hojas que no usan transparencia. */
function cornerOf(img: HTMLImageElement, x: number, y: number): [number, number, number] {
  const c = document.createElement('canvas'), ctx = c.getContext('2d')!;
  c.width = c.height = 1; ctx.drawImage(img, -x, -y);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
}

function Behaviour({ id, tiles }: { id: string; tiles: readonly number[] }) {
  const t = useT(), s = useProject().data.tilesets[id], all = tiles.map(n => s.props[n] ?? {}), one = <K extends keyof TileProps>(k: K): TileProps[K] | 'mixed' => (all.every(q => q[k] === all[0][k]) ? all[0][k] : 'mixed');
  const set = (name: L, patch: Partial<TileProps>) => { const p = now(); change(name, q => { setTileProps(q, p, id, tiles, patch); }, `props/${id}/${tiles.join()}/${Object.keys(patch).join()}`); };
  const solid = one('solid'), kind = solid === undefined ? 'any' : solid === 15 ? 'block' : solid === 0 ? 'pass' : 'some', bits = typeof solid === 'number' ? solid : 0;
  const flag = (k: 'counter' | 'brush' | 'above') => <div className="field" data-kind="bool" data-wide key={k}><div className="field-head"><label htmlFor={`tp-${k}`}>{t(T[k])}</label></div><input id={`tp-${k}`} type="checkbox" role="switch" checked={one(k) === true} onChange={e => { set(T[k], { [k]: e.target.checked || undefined }); }} /></div>;
  return (
    <div className="grid">
      <div className="field" data-wide><div className="field-head"><label>{t(T.solid)}</label></div>
        <span className="segments wide" role="radiogroup" aria-label={t(T.solid)}>{([['any', undefined], ['block', 15], ['pass', 0], ['some', bits && bits !== 15 ? bits : 8]] as const).map(([k, v]) => <button key={k} type="button" role="radio" aria-checked={solid !== 'mixed' && kind === k} onClick={() => { set(T.solid, { solid: v }); }}>{t(T.solids[k])}</button>)}</span>
        {solid !== 'mixed' && kind === 'some' && <span className="sides">{([8, 1, 2, 4] as const).map(b => <label key={b}><input type="checkbox" role="switch" checked={!!(bits & b)} onChange={() => { set(T.solid, { solid: bits ^ b }); }} />{t(T.sides[b])}</label>)}</span>}
        <p className="help">{t(T.passHelp)}</p></div>
      {flag('above')}{flag('counter')}{flag('brush')}
      <div className="field"><div className="field-head"><label htmlFor="tp-region">{t(T.region)}</label></div><input id="tp-region" inputMode="numeric" value={typeof one('region') === 'number' ? String(one('region')) : ''} placeholder={t(T.noRegion)} onChange={e => { const n = Math.round(Number(e.target.value)); if (e.target.value === '') set(T.region, { region: undefined }); else if (n >= 1 && n <= 255) set(T.region, { region: n }); }} /></div>
      <div className="field"><div className="field-head"><label htmlFor="tp-ambient">{t(T.ambient)}</label></div><select id="tp-ambient" value={one('ambient') === 'mixed' ? '' : one('ambient') ?? ''} onChange={e => { set(T.ambient, { ambient: e.target.value || undefined }); }}><option value="">{t(S.none)}</option>{AMBIENT_KINDS.map(k => <option key={k} value={k}>{t(AMBIENTS[k].label)}</option>)}</select></div>
    </div>
  );
}

function Cut({ id, s }: { id: string; s: TilesetEntry }) {
  const t = useT(), p = useProject(), assets = useStore(x => x.assets), at = useStore(x => x.assetsAt), [draft, setDraft] = useState({ tile: '', margin: '', spacing: '' });
  useEffect(() => { setDraft({ tile: String(s.tile), margin: String(s.margin ?? 0), spacing: String(s.spacing ?? 0) }); }, [s.tile, s.margin, s.spacing]);
  const apply = async (image = s.image) => {
    const img = await loadImage(image, at), n = (v: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(v)) || 0)), tile = n(draft.tile, 4, 256), margin = n(draft.margin, 0, 64), spacing = n(draft.spacing, 0, 64);
    if (!img || (image === s.image && tile === s.tile && margin === (s.margin ?? 0) && spacing === (s.spacing ?? 0))) { setDraft({ tile: String(s.tile), margin: String(s.margin ?? 0), spacing: String(s.spacing ?? 0) }); return; }
    change(T.cut, q => { recutTileset(q, id, { image, tile, ...sliceSheet(img.width, img.height, tile, margin, spacing), ...(margin ? { margin } : {}), ...(spacing ? { spacing } : {}) }); });
  };
  const box = (k: 'tile' | 'margin' | 'spacing') => <div className="field"><div className="field-head"><label htmlFor={`cut-${k}`}>{t(T[k])}</label></div><span className="number"><input id={`cut-${k}`} inputMode="numeric" value={draft[k]} onChange={e => { setDraft({ ...draft, [k]: e.target.value }); }} onBlur={() => { void apply(); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} /><span className="unit">px</span></span></div>;
  return (
    <div className="grid">
      <div className="field" data-wide><div className="field-head"><label htmlFor="set-name">{t(T.name)}</label></div><input id="set-name" value={s.name} onChange={e => { put(['data', 'tilesets', id, 'name'], e.target.value, T.name); }} /></div>
      <div className="field" data-wide><div className="field-head"><label htmlFor="set-image">{t(T.image)}</label></div><select id="set-image" value={s.image} onChange={e => { void apply(e.target.value); }}>{[...new Set([s.image, ...choicesOf(p, 'image', assets)])].map(f => <option key={f} value={f}>{f}</option>)}</select></div>
      {box('tile')}{box('margin')}{box('spacing')}
      {s.tile !== p.data.graphics.tile && <p className="help" data-wide>{t(T.other)}</p>}
    </div>
  );
}

function Autos({ id, s, pick }: { id: string; s: TilesetEntry; pick: Pick | null }) {
  const t = useT(), at = useStore(x => x.assetsAt), list = s.autotiles ?? [], col = pick ? pick.tile % s.columns : 0, row = pick ? Math.floor(pick.tile / s.columns) : 0, fits = !!pick && col + BLOB_COLS <= s.columns && (row + BLOB_ROWS) * s.columns <= s.count;
  const set = (next: typeof list) => { change(T.autos, q => { if (next.length) q.data.tilesets[id].autotiles = next; else delete q.data.tilesets[id].autotiles; }, `autos/${id}/${next.length}`); };
  const background = async (i: number, on: boolean) => { const a = list[i], img = await loadImage(s.image, at), step = s.tile + (s.spacing ?? 0), m = s.margin ?? 0; set(list.map((x, k) => { if (k !== i) return x; const { background: _, ...rest } = x; return on && img ? { ...rest, background: cornerOf(img, m + a.col * step, m + a.row * step) } : rest; })); };
  return (
    <section>
      <h3>{t(T.autos)}</h3><p className="help">{t(T.autoHelp)}</p>
      <ul className="auto-list">{list.map((a, i) => <li key={i}><SheetView set={id} only={a.row * s.columns + a.col} size={28} /><input aria-label={t(T.name)} value={a.name} onChange={e => { set(list.map((x, k) => (k === i ? { ...x, name: e.target.value } : x))); }} /><select aria-label={t(T.ground)} title={t(T.ground)} value={a.background ? 'corner' : 'clear'} onChange={e => { void background(i, e.target.value === 'corner'); }}><option value="clear">{t(T.clear)}</option><option value="corner">{t(T.corner)}</option></select><button type="button" className="icon" aria-label={`${t(S.remove)} ${a.name}`} onClick={() => { set(list.filter((_, k) => k !== i)); }}><Trash2 size={14} /></button></li>)}</ul>
      <button type="button" disabled={!fits} onClick={() => { set([...list, { name: `${t(T.auto)} ${list.length + 1}`, col, row }]); }}><Plus size={14} />{t(T.addAuto)}</button>
      {pick && !fits && <p className="help">{t(T.noFit)}</p>}
    </section>
  );
}

export function Tilesets() {
  const t = useT(), p = useProject(), chosen = useWork(s => s.tileset), ids = Object.keys(p.data.tilesets), id = p.data.tilesets[chosen] ? chosen : ids[0], s = p.data.tilesets[id] as TilesetEntry | undefined, [pick, setPick] = useState<Pick | null>(null), uses = mapIds(p).filter(m => p.maps[m].tiled.tilesets.some(r => r.name === id)).length;
  useEffect(() => { setPick(null); }, [id, s?.columns]);
  const tiles = pick && s ? Array.from({ length: pick.w * pick.h }, (_, i) => pick.tile + Math.floor(i / pick.w) * s.columns + i % pick.w).filter(n => n < s.count) : [], room = s ? Math.max(24, Math.min(48, Math.floor(640 / s.columns / 8) * 8)) : 32;
  return (
    <div className="work">
      <div className="map-list">
        <div className="list-head"><h2>{t(T.title)}</h2><button type="button" className="icon" title={t(T.fresh)} aria-label={t(T.fresh)} onClick={() => { void bringTileset(); }}><ImagePlus size={16} strokeWidth={1.6} /></button></div>
        <div className="list-body"><ul>{ids.map(k => <li key={k}><button type="button" aria-current={k === id || undefined} onClick={() => { setWork({ tileset: k }); }}><span>{p.data.tilesets[k].name}</span><span className="muted num">{p.data.tilesets[k].count}</span></button></li>)}</ul></div>
        {s && <div className="list-tools"><button type="button" className="icon" title={uses ? t(T.inUse(uses)) : t(T.drop)} aria-label={t(T.drop)} disabled={uses > 0} onClick={() => { change(T.drop, q => { delete q.data.tilesets[id]; }); }}><Trash2 size={16} strokeWidth={1.6} /></button></div>}
      </div>
      {s ? <div className="stage sheet-stage"><SheetView key={id} set={id} size={room} marks selection={pick} onSelect={setPick} /></div> : <div className="stage none"><p>{t(T.none)}</p><button type="button" onClick={() => { void bringTileset(); }}><ImagePlus size={14} />{t(T.fresh)}</button></div>}
      {s && <Side><h2>{t(tiles.length ? T.picked(tiles.length) : T.props)}</h2>{tiles.length ? <Behaviour id={id} tiles={tiles} /> : <p className="muted">{t(T.pick)}</p>}<Autos id={id} s={s} pick={pick} /><section><h3>{t(T.sheet)}</h3><Cut key={id} id={id} s={s} /></section></Side>}
    </div>
  );
}
