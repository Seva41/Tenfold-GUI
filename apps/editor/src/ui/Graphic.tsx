// Elegir cómo se ve un evento: nada, un personaje de las hojas del proyecto o un tile del mapa. Una hoja nueva se trae de aquí.
import { gidOf, l, slug, tileOf, useTileset, type CharacterArt, type L, type Path } from '@tenfold-studio/core';
import type { Dir, Graphic } from 'tenfold-engine/events/dsl';
import { ImagePlus } from 'lucide-react';
import { useState } from 'react';
import { loadImage } from '../lib/draw';
import { bring, change, useStore } from '../lib/store';
import { S } from '../lib/strings';
import { at, put } from '../lib/values';
import { Character, Dialog, DIR_ICONS, useProject, useT } from './bits';
import { SheetView } from './SheetView';

const T = {
  none: l('Sin gráfico', 'No graphic'), title: l('¿Cómo se ve?', 'What does it look like?'), chars: l('Personajes y objetos', 'Characters and objects'), tiles: l('Un tile del mapa', 'A map tile'), bring: l('Traer una hoja de personajes…', 'Import a character sheet…'), added: l('Agregar personajes', 'Add characters'),
  sheetHelp: (w: number, h: number, per: number): L => l(`Cada fila es un personaje: ${per} cuadros por dirección (abajo, izquierda, derecha, arriba), de ${w} × ${h} px. Se cambia en los gráficos del proyecto.`, `Each row is a character: ${per} frames per direction (down, left, right, up), ${w} × ${h} px each.`),
  tile: l('Tile', 'Tile'),
};
/** Suma los personajes de una hoja: uno por fila y por bloque a lo ancho. */
export async function addSheet(): Promise<string | undefined> {
  const file = (await bring('image', 'characters'))?.[0], { project, assetsAt } = useStore.getState(), img = file && await loadImage(file, assetsAt);
  if (!project || !file || !img) return undefined;
  const { frame, layout, characters } = project.data.graphics, per = (layout.framesPerDir ?? 3) * 4, blocks = Math.max(1, Math.floor(img.width / (frame.w * per))), rows = Math.max(1, Math.floor(img.height / frame.h)), base = slug(file.split('/').pop()!.replace(/\.\w+$/, ''), 'personaje'), made: Record<string, CharacterArt> = {};
  for (let row = 0; row < rows; row++) for (let block = 0; block < blocks; block++) {
    let n = Object.keys(made).length + 1, id = rows * blocks === 1 ? base : `${base}-${n}`;
    while (characters[id] || made[id]) id = `${base}-${++n}`;
    made[id] = { image: file, row, ...(block ? { block } : {}) };
  }
  change(T.added, p => { Object.assign(p.data.graphics.characters, made); });
  return Object.keys(made)[0];
}

export function GraphicButton({ path, label }: { path: Path; label: L }) {
  const p = useProject(), t = useT(), g = at(p, path) as Graphic, [open, setOpen] = useState(false), map = p.maps[Number(path[1])];
  const tile = g.kind === 'tile' && map ? tileOf(map.tiled, g.gid) : null;
  return (
    <>
      <button type="button" className="graphic" onClick={() => { setOpen(true); }}>
        {g.kind === 'char' ? <Character id={g.key} dir={g.dir} size={48} /> : tile ? <SheetView set={tile.set} only={tile.tile} size={48} /> : <span className="no-graphic" />}
        <span>{g.kind === 'char' ? g.key : tile ? `${t(T.tile)} ${tile.tile}` : t(T.none)}</span>
      </button>
      {open && <GraphicDialog path={path} label={label} onClose={() => { setOpen(false); }} />}
    </>
  );
}
function GraphicDialog({ path, label, onClose }: { path: Path; label: L; onClose: () => void }) {
  const p = useProject(), t = useT(), g = at(p, path) as Graphic, map = p.maps[Number(path[1])], sets = map?.tiled.tilesets.map(s => s.name) ?? [], [tab, setTab] = useState<'chars' | 'tiles'>(g.kind === 'tile' ? 'tiles' : 'chars'), cur = g.kind === 'tile' && map ? tileOf(map.tiled, g.gid) : null, [set, setSet] = useState(cur?.set ?? sets[0] ?? '');
  const { characters, frame, layout } = p.data.graphics, dir: Dir = g.kind === 'char' ? g.dir : 'down', pick = (v: Graphic) => { put(path, v, label); };
  return (
    <Dialog title={t(T.title)} wide onClose={onClose}>
      <div className="tabs" role="tablist">{(['chars', 'tiles'] as const).map(k => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setTab(k); }}>{t(T[k])}</button>)}</div>
      {tab === 'chars' ? (
        <>
          <div className="char-grid">
            <button type="button" aria-pressed={g.kind === 'none'} onClick={() => { pick({ kind: 'none' }); }}><span className="no-graphic" /><span>{t(T.none)}</span></button>
            {Object.keys(characters).map(id => <button key={id} type="button" aria-pressed={g.kind === 'char' && g.key === id} onClick={() => { pick({ kind: 'char', key: id, dir }); }} onDoubleClick={onClose}><Character id={id} dir={dir} size={48} /><span>{id}</span></button>)}
          </div>
          <p className="help">{t(T.sheetHelp(frame.w, frame.h, layout.framesPerDir ?? 3))}</p>
        </>
      ) : (
        <>
          <select aria-label={t(T.tiles)} value={set} onChange={e => { setSet(e.target.value); }}>{Object.keys(p.data.tilesets).map(id => <option key={id} value={id}>{p.data.tilesets[id].name}</option>)}</select>
          <div className="sheet-scroll"><SheetView set={set} selection={cur?.set === set ? { tile: cur.tile, w: 1, h: 1 } : null} onSelect={r => { change(S.changeField(label), q => { const m = q.maps[Number(path[1])]; useTileset(m, set, q.data.tilesets[set]); (at(q, path.slice(0, -1)) as Record<string, unknown>).graphic = { kind: 'tile', gid: gidOf(m.tiled, set, r.tile) }; }); }} /></div>
        </>
      )}
      <div className="actions">
        {tab === 'chars' && <><span className="segments" role="radiogroup">{(['up', 'down', 'left', 'right'] as const).map(d => { const D = DIR_ICONS[d]; return <button key={d} type="button" role="radio" disabled={g.kind !== 'char'} aria-checked={g.kind === 'char' && g.dir === d} aria-label={d} onClick={() => { if (g.kind === 'char') pick({ ...g, dir: d }); }}><D size={14} /></button>; })}</span>
          <button type="button" className="start" onClick={() => { void addSheet().then(id => { if (id) pick({ kind: 'char', key: id, dir }); }); }}><ImagePlus size={14} />{t(T.bring)}</button></>}
        <button type="button" className="primary" onClick={onClose}>{t(S.done)}</button>
      </div>
    </Dialog>
  );
}
