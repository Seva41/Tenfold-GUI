// Los dibujos con nombre: personajes de las hojas, caras y íconos. Aquí se trae una hoja, se corta y se corrige lo que quedó mal.
import { addArt, battleIcons, CHARACTER_FIELDS, goodId, GRAPHICS_FIELDS, idsOf, IMAGE_FIELDS, l, renameId, sliceArt, slug, usesOf, type CharacterArt, type ImageArt, type L, type Path } from '@tenfold-studio/core';
import { ImagePlus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { characterArt } from '../lib/draw';
import { S } from '../lib/strings';
import { bring, change, notify, useStore } from '../lib/store';
import { choicesOf } from '../lib/values';
import { now, pickEntry, useWork } from '../lib/work';
import { ArtButton, ArtImage, useImage } from '../ui/Art';
import { Character, Dialog, Sprite, useProject, useT } from '../ui/bits';
import { FieldSet } from '../ui/Form';
import { addSheet } from '../ui/Graphic';
import { Side } from '../ui/Side';
import { Uses, usesText } from '../ui/Uses';

type Kind = 'characters' | 'faces' | 'icons';
const KINDS = { characters: 'character', faces: 'face', icons: 'icon' } as const;
const T = {
  names: { characters: l('Personajes del mapa', 'Map characters'), faces: l('Caras', 'Faces'), icons: l('Íconos', 'Icons') } satisfies Record<Kind, L>, measures: l('Medidas de las hojas', 'Sheet measurements'),
  measuresHelp: l('Cada personaje ocupa una fila de la hoja, con sus cuadros de caminar hacia abajo, izquierda, derecha y arriba, en ese orden.', 'Each character takes up one row of the sheet, with its walking frames facing down, left, right and up, in that order.'),
  add: { characters: l('Importar una hoja de personajes', 'Import a character sheet'), faces: l('Agregar caras', 'Add faces'), icons: l('Agregar íconos', 'Add icons') } satisfies Record<Kind, L>, drop: l('Borrar el dibujo', 'Delete the artwork'), where: l('Dónde se usa', 'Where it’s used'), id: l('Nombre', 'Name'), badId: l('Usa solo letras, números y guiones. El nombre no puede estar repetido.', 'Use only letters, numbers and hyphens. The name must be unique.'),
  row: l('Haz clic en la fila del personaje.', 'Click the character’s row.'), missing: l('Íconos del combate', 'Battle icons'), missingHelp: l('Son opcionales. Si falta uno, el combate muestra texto en su lugar. Elige uno para asignarle una imagen.', 'These are optional. If one is missing, battles show text instead. Choose one to give it an image.'),
  image: l('Imagen', 'Image'), bring: l('Importar una imagen…', 'Import an image…'), w: l('Ancho de cada uno', 'Width of each'), h: l('Alto de cada uno', 'Height of each'), cut: (n: number): L => l(n === 1 ? 'Agregar 1' : `Agregar ${n}`, n === 1 ? 'Add 1' : `Add ${n}`), cutHelp: l('La hoja se divide en partes iguales. Después puedes cambiar el nombre o el recorte de cada una.', 'The sheet is split into equal parts. You can change the name or crop of each one afterwards.'),
  ask: (n: string, uses: number): L => l(`«${n}» se usa en ${uses} ${uses === 1 ? 'lugar' : 'lugares'}. ¿Borrarlo de todos modos?`, `“${n}” is used in ${uses} ${uses === 1 ? 'place' : 'places'}. Delete it anyway?`), none: l('Elige un dibujo de la lista o importa una hoja.', 'Choose artwork from the list or import a sheet.'), rename: l('Cambiar el nombre de un dibujo', 'Rename artwork'),
};

/** Traer una imagen y cortarla en caras o íconos. */
function Slice({ kind, onClose }: { kind: 'faces' | 'icons'; onClose: () => void }) {
  const p = useProject(), t = useT(), assets = useStore(s => s.assets), files = choicesOf(p, 'image', assets), [image, setImage] = useState(''), img = useImage(image || undefined), start = p.data.graphics.tile, [w, setW] = useState(String(start)), [h, setH] = useState(String(start));
  // Una imagen chica o de medida rara suele ser un solo dibujo.
  useEffect(() => { if (img && (img.width % Number(w) || img.height % Number(h))) { setW(String(img.width)); setH(String(img.height)); } }, [img]); // eslint-disable-line react-hooks/exhaustive-deps
  const W = Math.round(Number(w)) || 0, H = Math.round(Number(h)) || 0, parts = img && W >= 4 && H >= 4 ? sliceArt(image, img.width, img.height, W, H) : [], scale = img ? Math.max(1, Math.min(6, Math.floor(Math.min(560 / img.width, 280 / img.height)))) : 1;
  const add = () => { let ids: string[] = []; change(T.add[kind], q => { ids = addArt(q, kind, slug(image.split('/').pop()!.replace(/\.\w+$/, ''), kind), parts); }); if (ids[0]) pickEntry('graphics', `${kind}/${ids[0]}`); onClose(); };
  return (
    <Dialog title={t(T.add[kind])} wide onClose={onClose}>
      <div className="art-pick"><select aria-label={t(T.image)} value={image} onChange={e => { setImage(e.target.value); }}><option value="">{t(S.choose)}</option>{files.map(f => <option key={f} value={f}>{f}</option>)}</select><button type="button" onClick={() => { void bring('image', kind).then(r => { if (r?.[0]) setImage(r[0]); }); }}><ImagePlus size={14} />{t(T.bring)}</button></div>
      {img && <><div className="art-stage"><span className="art-sheet" style={{ width: img.width * scale, height: img.height * scale }}><ArtImage art={{ image }} still />{parts.length <= 400 && parts.map((a, i) => <i key={i} style={{ left: a.x! * scale, top: a.y! * scale, width: a.w! * scale, height: a.h! * scale }} />)}</span></div>
        <div className="art-tools"><label className="mini">{t(T.w)}<input inputMode="numeric" value={w} onChange={e => { setW(e.target.value); }} /></label><label className="mini">{t(T.h)}<input inputMode="numeric" value={h} onChange={e => { setH(e.target.value); }} /></label></div></>}
      <p className="help">{t(T.cutHelp)}</p>
      <div className="actions"><button type="button" onClick={onClose}>{t(S.cancel)}</button><button type="button" className="primary" disabled={!parts.length} onClick={add}>{t(T.cut(parts.length))}</button></div>
    </Dialog>
  );
}

/** La hoja entera, para elegir la fila (y el bloque) de un personaje. */
function RowPick({ id, art }: { id: string; art: CharacterArt }) {
  const p = useProject(), t = useT(), img = useImage(art.image), { frame, layout } = p.data.graphics, w = frame.w * (layout.framesPerDir ?? 3) * (layout.dirOrder?.length ?? 4), h = frame.h;
  if (!img) return null;
  const scale = Math.max(1, Math.min(4, Math.floor(560 / img.width))), rows = Math.floor(img.height / h), blocks = Math.max(1, Math.floor(img.width / w));
  return <div><p className="help">{t(T.row)}</p><div className="art-stage"><span className="art-sheet" style={{ width: img.width * scale, height: img.height * scale }}><ArtImage art={{ image: art.image }} still />{Array.from({ length: rows * blocks }, (_, i) => { const row = Math.floor(i / blocks), block = i % blocks, on = row === art.row && block === (art.block ?? 0); return <button key={i} type="button" aria-pressed={on} aria-label={`${t(CHARACTER_FIELDS.row.label)} ${row + 1}${blocks > 1 ? `, ${block + 1}` : ''}`} style={{ left: block * w * scale, top: row * h * scale, width: w * scale, height: h * scale }} onClick={() => { change(S.changeField(CHARACTER_FIELDS.row.label), q => { const c = q.data.graphics.characters[id]; c.row = row; if (block) c.block = block; else delete c.block; }); }} />; })}</span></div></div>;
}

export function Art() {
  const p = useProject(), t = useT(), g = p.data.graphics, picked = useWork(s => s.picked.graphics) ?? '', focus = useStore(s => s.focus), [cutting, setCutting] = useState<'faces' | 'icons' | null>(null), [k0, ...restId] = picked.split('/'), kind = k0 in KINDS ? k0 as Kind : null, id = restId.join('/'), art = kind && g[kind][id] as CharacterArt | ImageArt | undefined, ref = kind ? KINDS[kind] : 'icon';
  const [name, setName] = useState(id), absent = battleIcons(p).filter(x => !g.icons[x]), measures = !art;
  useEffect(() => { setName(id); }, [id]);
  const pick = (x: string) => { pickEntry('graphics', x); if (focus) useStore.setState({ focus: null }); };
  const rename = () => { const to = name.trim(); if (!kind || to === id) { setName(id); return; } if (!goodId(to) || idsOf(now(), ref).includes(to)) { notify(T.badId, 'error'); setName(id); return; } pickEntry('graphics', `${kind}/${to}`); change(T.rename, q => { renameId(q, ref, id, to); }); };
  const drop = () => { if (!kind) return; const uses = usesOf(p, ref, id).length; if (uses && !window.confirm(t(T.ask(id, uses)))) return; const ids = Object.keys(g[kind]), i = ids.indexOf(id), next = ids[i + 1] ?? ids[i - 1]; change(T.drop, q => { delete q.data.graphics[kind][id]; }); pickEntry('graphics', next ? `${kind}/${next}` : ''); };
  const add = (k: Kind) => { if (k !== 'characters') setCutting(k); else void addSheet().then(x => { if (x) pick(`characters/${x}`); }); };
  const base: Path = kind ? ['data', 'graphics', kind, id] : ['data', 'graphics'];
  return (
    <div className="work">
      <div className="map-list">
        <div className="list-body">
          <ul className="first"><li><button type="button" className="entry" aria-current={measures || undefined} onClick={() => { pick(''); }}><span>{t(T.measures)}</span></button></li></ul>
          {(Object.keys(KINDS) as Kind[]).map(k => <section key={k}><div className="group-head"><h3>{t(T.names[k])}</h3><button type="button" className="icon" title={t(T.add[k])} aria-label={t(T.add[k])} onClick={() => { add(k); }}><ImagePlus size={14} /></button></div><ul>{Object.keys(g[k]).map(x => <li key={x}><button type="button" className="entry" aria-current={(kind === k && x === id) || undefined} onClick={() => { pick(`${k}/${x}`); }}><Sprite art={k === 'characters' ? characterArt(p, x) : g[k][x] as ImageArt} size={24} /><span>{x}</span></button></li>)}</ul></section>)}
        </div>
        <div className="list-tools"><button type="button" className="icon" title={t(T.drop)} aria-label={t(T.drop)} disabled={!art} onClick={drop}><Trash2 size={16} strokeWidth={1.6} /></button></div>
      </div>
      <div className="entry-form">
        {art && kind ? <>
          <div className="entry-head">{kind === 'characters' ? <Character id={id} size={48} /> : <Sprite art={art as ImageArt} size={48} />}<div><input className="event-name" aria-label={t(T.id)} spellCheck={false} value={name} onChange={e => { setName(e.target.value); }} onBlur={rename} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setName(id); }} /></div></div>
          <section>{kind === 'characters' ? <><div className="grid"><FieldSet fields={CHARACTER_FIELDS} path={base} skip={['row', 'block']} /></div><RowPick id={id} art={art as CharacterArt} /></> : <div className="grid"><div className="field"><ArtButton path={base} label={T.image} to={kind} /></div></div>}</section>
        </> : <>
          <section><h3>{t(T.measures)}</h3><p className="help">{t(T.measuresHelp)}</p><div className="grid"><FieldSet fields={GRAPHICS_FIELDS} path={base} skip={Object.keys(KINDS)} /></div></section>
          {absent.length > 0 && <section><h3>{t(T.missing)}</h3><p className="help">{t(T.missingHelp)}</p><div className="chips">{absent.map(x => <IconChip key={x} id={x} />)}</div></section>}
        </>}
      </div>
      {art && kind && <Side name="data-width" start={340} min={280}><section><h3>{t(T.where)}</h3><Uses kind={ref} id={id} />{!usesOf(p, ref, id).length && <p className="muted">{t(usesText(0))}</p>}</section></Side>}
      {cutting && <Slice kind={cutting} onClose={() => { setCutting(null); }} />}
    </div>
  );
}
/** Un ícono que falta: al elegirlo, se crea con el primer dibujo que haya y queda abierto para corregirlo. */
function IconChip({ id }: { id: string }) {
  const p = useProject(), assets = useStore(s => s.assets), t = useT(), file = choicesOf(p, 'image', assets)[0], first = (Object.values(p.data.graphics.icons)[0] as ImageArt | undefined) ?? (file ? { image: file } : undefined);
  const make = (art: ImageArt) => { change(S.changeField(GRAPHICS_FIELDS.icons.label), q => { q.data.graphics.icons[id] = { ...art }; }); pickEntry('graphics', `icons/${id}`); };
  return <button type="button" className="chip" title={t(IMAGE_FIELDS.image.label)} onClick={() => { if (first) make(first); else void bring('image', 'icons').then(r => { if (r?.[0]) make({ image: r[0] }); }); }}><ImagePlus size={14} />{id}</button>;
}
