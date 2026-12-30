// Sonido: las pistas (archivos o canciones del compositor), los efectos, qué suena en cada momento y las zonas.
import { AUDIO_FIELDS, BATTLE_SOUNDS, freeId, goodId, idsOf, isStale, l, loopPoints, MENU_SOUNDS, renameId, SONG_TEMPLATES, SOUND_NAMES, usesOf, WORLD_SOUNDS, type Field, type L } from '@tenfold-studio/core';
import { Copy, FileMusic, Music, Pencil, Play, Plus, Square, Trash2, Upload, Volume2, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { loadSound, playFile, stopSound, usePlaying } from '../lib/audio';
import { S, SECTION_TABS } from '../lib/strings';
import { bring, change, notify, useStore, type SoundTab } from '../lib/store';
import { fieldsIn, put } from '../lib/values';
import { now, pickEntry, useWork } from '../lib/work';
import { Dialog, useProject, useT } from '../ui/bits';
import { RowTools } from '../ui/Commands';
import { FieldSet, RefSelect } from '../ui/Form';
import { Group } from '../ui/Group';
import { Tabs } from '../ui/Records';
import { Uses, usesText } from '../ui/Uses';
import { Wave } from '../ui/Wave';
import { Composer } from './Composer';

const TABS = SECTION_TABS.sound;
type Kind = 'music' | 'sfx';
const FILE: Field = { kind: 'ref', ref: 'audioFile', label: l('Archivo', 'File') };
const T = {
  compose: l('Componer una canción', 'Compose a song'), import: { music: l('Importar música', 'Import music'), sfx: l('Importar efectos', 'Import sound effects') } satisfies Record<Kind, L>, drop: l('Borrar', 'Delete'), rename: l('Cambiar el nombre de un sonido', 'Rename a sound'), copy: l('Duplicar la canción', 'Duplicate the song'),
  none: { music: l('Todavía no hay música. Si falta una pista, el motor toca una melodía sencilla en su lugar.', 'No music yet. If a track is missing, the engine plays a simple tune instead.'), sfx: l('Todavía no hay efectos. Mientras tanto se usan los del motor.', 'No sound effects yet. The engine’s own sounds are used in the meantime.') } satisfies Record<Kind, L>,
  ask: (n: string, uses: number): L => l(`«${n}» se usa en ${uses} ${uses === 1 ? 'lugar' : 'lugares'}. ¿Borrarlo de todos modos?`, `“${n}” is used in ${uses} ${uses === 1 ? 'place' : 'places'}. Delete it anyway?`), name: l('Nombre', 'Name'), loop: l('Repetir solo una parte', 'Loop only part of the track'), loopHelp: l('La pista suena desde el principio y, al llegar al final del bucle, vuelve al inicio del bucle. Arrastra los bordes para ajustarlo.', 'The track plays from the start. When it reaches the end of the loop, it goes back to where the loop begins. Drag the edges to adjust it.'),
  unreadable: l('No se pudo leer el archivo de audio.', 'The audio file couldn’t be read.'), sound: l('Sonido', 'Sound'), pick: l('Punto de partida', 'Starting point'), create: l('Crear la canción', 'Create the song'), aliases: l('Nombres alternativos', 'Alternative names'),
  aliasHelp: l('Útil para mapas hechos en otro programa. Si el nombre de un sonido coincide con la expresión de la izquierda, suena el efecto de la derecha. Se usa la primera coincidencia.', 'Useful for maps made in another program. If a sound’s name matches the expression on the left, the effect on the right plays. The first match is used.'), pattern: l('Expresión', 'Expression'), badPattern: l('Esta expresión tiene un error.', 'This expression has an error.'), test: l('Probar un nombre', 'Test a name'), plays: (n: string): L => l(`Suena «${n}»`, `Plays “${n}”`), silent: l('Sin coincidencias.', 'No match.'),
  menus: l('En los menús', 'In menus'), world: l('En el mapa', 'On the map'), battle: l('En combate', 'In battle'), own: l('Otros', 'Others'), soundsHelp: l('Si no eliges uno, suena el efecto con el mismo nombre. Si no existe, suena el del motor.', 'If you don’t choose one, the sound effect with the same name plays. If there isn’t one, the engine’s sound plays.'), byEngine: l('El del motor', 'The engine’s'), cuesHelp: l('Si no eliges una pista, sigue sonando la música actual.', 'If you don’t choose a track, the current music keeps playing.'),
  zones: l('Listas de pistas', 'Track lists'), zonesHelp: l('Una zona es un grupo de pistas que se alternan. Cada vez que el jugador entra, suena la siguiente. En un mapa se elige igual que una pista. Si el jugador vuelve pronto, la música sigue donde quedó.', 'A zone is a group of tracks that take turns. Each time the player enters, the next one plays. On a map, you choose a zone the same way as a track. If the player comes back soon, the music picks up where it left off.'), freshZone: l('Zona nueva', 'New zone'), noZones: l('Todavía no hay zonas.', 'No zones yet.'), tracks: l('Pistas', 'Tracks'), more: l('Más', 'More'),
};

/** Escuchar o detener un efecto o una pista. */
export function PlayButton({ path, id, gain = 1, loop, label }: { path: string | undefined; id: string; gain?: number; loop?: [number, number]; label: string }) {
  const t = useT(), at = useStore(s => s.assetsAt), on = usePlaying(s => s.id === id), name = `${t(on ? S.stop : S.listen)}: ${label}`;
  return <button type="button" className="icon" disabled={!path} title={t(on ? S.stop : S.listen)} aria-label={name} onClick={() => { if (on) stopSound(); else void playFile(path!, at, { id, gain, ...(loop ? { loop } : {}) }).then(ok => { if (ok === false) notify(T.unreadable, 'error'); }); }}>{on ? <Square size={14} fill="currentColor" /> : <Play size={14} />}</button>;
}

const pick = (kind: Kind, id: string) => { pickEntry('audio', id && `${kind}/${id}`); };
/** Trae archivos: cada uno queda con el nombre que traía. */
async function importSounds(kind: Kind) {
  const files = await bring('audio', kind, true);
  if (!files?.length) return;
  let first = '';
  change(T.import[kind], p => { for (const f of files) { const id = freeId(idsOf(p, kind), f.split('/').pop()!.replace(/\.\w+$/, ''), kind); first ||= id; if (kind === 'music') p.data.audio.music[id] = { url: f, gain: 1 }; else p.data.audio.sfx[id] = f; } });
  pick(kind, first);
}

function NewSong({ onClose }: { onClose: () => void }) {
  const t = useT(), [id, setId] = useState(SONG_TEMPLATES[0].id), [name, setName] = useState(''), chosen = SONG_TEMPLATES.find(x => x.id === id)!;
  const add = () => { let nid = ''; change(T.compose, p => { nid = freeId(idsOf(p, 'music'), name.trim() || t(chosen.label), 'song'); const song = structuredClone(chosen.song); p.data.audio.songs[nid] = song; p.data.audio.music[nid] = { url: `music/${nid}.ogg`, gain: 1, ...loopPoints(song) }; }); pick('music', nid); onClose(); };
  return (
    <Dialog title={t(T.compose)} onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); add(); }}>
        <div className="field"><label htmlFor="song-name">{t(T.name)}</label><input id="song-name" value={name} placeholder={t(chosen.label)} onChange={e => { setName(e.target.value); }} /></div>
        <div className="field"><label>{t(T.pick)}</label><div className="toggles" role="radiogroup" aria-label={t(T.pick)}>{SONG_TEMPLATES.map(x => <button key={x.id} type="button" role="radio" aria-checked={x.id === id} onClick={() => { setId(x.id); }}>{t(x.label)}</button>)}</div></div>
        <div className="actions"><button type="button" onClick={onClose}>{t(S.cancel)}</button><button type="submit" className="primary">{t(T.create)}</button></div>
      </form>
    </Dialog>
  );
}

function NameInput({ kind, id }: { kind: Kind; id: string }) {
  const t = useT(), [name, setName] = useState(id);
  useEffect(() => { setName(id); }, [id]);
  const done = () => { const to = name.trim(); if (to === id) { setName(id); return; } if (!goodId(to) || idsOf(now(), kind).includes(to)) { notify(S.badId, 'error'); setName(id); return; } pick(kind, to); change(T.rename, p => { renameId(p, kind, id, to); }); };
  return <input className="event-name" aria-label={t(T.name)} spellCheck={false} value={name} onChange={e => { setName(e.target.value); }} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setName(id); }} />;
}

/** Una pista que viene de un archivo: su onda, su volumen y qué parte se repite. */
function TrackForm({ id }: { id: string }) {
  const t = useT(), p = useProject(), at = useStore(s => s.assetsAt), track = p.data.audio.music[id], base = ['data', 'audio', 'music', id], [buffer, setBuffer] = useState<AudioBuffer | null | 'bad'>(null);
  useEffect(() => { let live = true; setBuffer(null); if (track.url) void loadSound(track.url, at).then(b => { if (live) setBuffer(b ?? 'bad'); }); return () => { live = false; }; }, [track.url, at]);
  const loop: [number, number] | null = track.loopEnd ? [track.loopStart ?? 0, track.loopEnd] : null, ready = buffer && buffer !== 'bad' ? buffer : null;
  const setLoop = (next: [number, number] | null, key?: string) => { change(T.loop, q => { const m = q.data.audio.music[id]; if (next) [m.loopStart, m.loopEnd] = next; else { delete m.loopStart; delete m.loopEnd; } }, key); };
  return (
    <>
      <section>
        {ready && <Wave id={`music:${id}`} buffer={ready} gain={track.gain} loop={loop} onLoop={setLoop} />}
        {buffer === 'bad' && <p className="empty">{t(T.unreadable)}</p>}
        <div className="grid"><FieldSet fields={fieldsIn(AUDIO_FIELDS.music)} path={base} only={['url', 'gain']} /></div>
      </section>
      <section>
        <label className="switch"><input type="checkbox" role="switch" checked={!!loop} disabled={!ready && !loop} onChange={e => { setLoop(e.target.checked ? [0, Math.round((ready?.duration ?? 1) * 1000) / 1000] : null); }} />{t(T.loop)}</label>
        {loop && <><p className="help">{t(T.loopHelp)}</p><div className="grid"><FieldSet fields={fieldsIn(AUDIO_FIELDS.music)} path={base} only={['loopStart', 'loopEnd']} /></div></>}
      </section>
    </>
  );
}

function Aliases() {
  const t = useT(), list = useProject().data.audio.sfxAliases, [name, setName] = useState(''), set = (next: typeof list, key?: string) => { put(['data', 'audio', 'sfxAliases'], next, T.aliases, key); };
  const works = (re: string) => { try { return new RegExp(re, 'i'); } catch { return null; } }, hit = name && list.find(([re]) => works(re)?.test(name));
  return (
    <section><h3>{t(T.aliases)}</h3><p className="help">{t(T.aliasHelp)}</p>
      <div className="rows">
        {list.map(([re, to], i) => <div className="alias" key={i}><input aria-label={t(T.pattern)} spellCheck={false} value={re} aria-invalid={!works(re)} title={works(re) ? undefined : t(T.badPattern)} onChange={e => { set(list.with(i, [e.target.value, to]), `alias/${i}`); }} /><RefSelect kind="sfx" value={to} label={t(TABS.sfx)} onValue={v => { set(list.with(i, [re, v])); }} /><RowTools first={i === 0} last={i === list.length - 1} onShift={by => { const next = [...list]; [next[i], next[i + by]] = [next[i + by], next[i]]; set(next); }} onDrop={() => { set(list.toSpliced(i, 1)); }} /></div>)}
        <button type="button" className="quiet" onClick={() => { set([...list, ['', '']]); }}><Plus size={14} />{t(S.add)}</button>
      </div>
      {list.length > 0 && <label className="mini alias-test">{t(T.test)}<input value={name} onChange={e => { setName(e.target.value); }} />{name && <span>{t(hit ? T.plays(hit[1]) : T.silent)}</span>}</label>}
    </section>
  );
}

function Library({ kind }: { kind: Kind }) {
  const t = useT(), p = useProject(), a = p.data.audio, picked = useWork(s => s.picked.audio) ?? '', ids = Object.keys(a[kind]), [making, setMaking] = useState(false), [open, ...rest] = picked.split('/'), want = open === kind ? rest.join('/') : '', aliases = kind === 'sfx' && want === '~', id = aliases ? undefined : ids.includes(want) ? want : ids[0] as string | undefined, song = kind === 'music' && id ? a.songs[id] : undefined;
  useEffect(() => stopSound, [id]);
  const drop = () => { if (!id) return; const uses = usesOf(p, kind, id).length, i = ids.indexOf(id); if (uses && !window.confirm(t(T.ask(id, uses)))) return; change(T.drop, q => { delete q.data.audio[kind][id]; if (kind === 'music') delete q.data.audio.songs[id]; }); pick(kind, ids[i + 1] ?? ids[i - 1] ?? ''); };
  const copy = () => { if (!id || !song) return; let to = ''; change(T.copy, q => { to = freeId(idsOf(q, 'music'), id, 'song'); const { made: _, ...rest2 } = structuredClone(song); q.data.audio.songs[to] = rest2; q.data.audio.music[to] = { ...a.music[id], url: `music/${to}.ogg` }; }); pick('music', to); };
  const tool = (label: L, icon: ReactNode, run: () => void, off = false) => <button type="button" className="icon" title={t(label)} aria-label={t(label)} disabled={off} onClick={run}>{icon}</button>;
  return (
    <div className="work">
      <div className="map-list">
        <div className="list-body">
          <ul>{ids.map(x => <li key={x}><button type="button" className="entry" aria-current={x === id || undefined} onClick={() => { pick(kind, x); }}>{kind === 'sfx' ? <Volume2 size={14} /> : a.songs[x] ? <Music size={14} /> : <FileMusic size={14} />}<span>{x}</span></button></li>)}</ul>
          {kind === 'sfx' && <ul className="first"><li><button type="button" className="entry" aria-current={aliases || undefined} onClick={() => { pick('sfx', '~'); }}><span>{t(T.aliases)}</span>{a.sfxAliases.length > 0 && <span className="muted num">{a.sfxAliases.length}</span>}</button></li></ul>}
        </div>
        <div className="list-tools">{kind === 'music' && tool(T.compose, <Pencil size={16} strokeWidth={1.6} />, () => { setMaking(true); })}{tool(T.import[kind], <Upload size={16} strokeWidth={1.6} />, () => { void importSounds(kind); })}{kind === 'music' && tool(T.copy, <Copy size={16} strokeWidth={1.6} />, copy, !song)}{tool(T.drop, <Trash2 size={16} strokeWidth={1.6} />, drop, !id)}</div>
      </div>
      {aliases ? <div className="entry-form"><Aliases /></div> : !id ? <div className="stage none"><p>{t(T.none[kind])}</p><span className="inline-row">{kind === 'music' && <button type="button" onClick={() => { setMaking(true); }}><Pencil size={14} />{t(T.compose)}</button>}<button type="button" onClick={() => { void importSounds(kind); }}><Upload size={14} />{t(T.import[kind])}</button></span></div>
        : <div className="entry-form" key={`${kind}/${id}`}>
          <div className="entry-head"><div><NameInput kind={kind} id={id} /></div>{!song && <PlayButton path={kind === 'music' ? a.music[id].url : a.sfx[id]} id={`${kind}:${id}`} label={id} {...(kind === 'music' ? { gain: a.music[id].gain, ...(a.music[id].loopEnd ? { loop: [a.music[id].loopStart ?? 0, a.music[id].loopEnd] as [number, number] } : {}) } : {})} />}</div>
          {song ? <Composer id={id} song={song} stale={isStale(song)} /> : kind === 'music' ? <TrackForm id={id} /> : <section><div className="grid"><FieldSet fields={{ [id]: FILE }} path={['data', 'audio', 'sfx']} /></div></section>}
          <section><h3>{t(S.where)}</h3><Uses kind={kind} id={id} />{!usesOf(p, kind, id).length && <p className="muted">{t(usesText(0))}</p>}</section>
        </div>}
      {making && <NewSong onClose={() => { setMaking(false); }} />}
    </div>
  );
}

function Moments() {
  const t = useT(), a = useProject().data.audio, extra = Object.keys(a.ui).filter(k => !SOUND_NAMES[k]);
  const row = (k: string, name: string) => <li key={k}><span>{name}</span><RefSelectEngine id={k} /><PlayButton path={a.sfx[a.ui[k] ?? k]} id={`ui:${k}`} label={name} />{!SOUND_NAMES[k] && <button type="button" className="icon" aria-label={`${t(S.remove)} ${k}`} onClick={() => { put(['data', 'audio', 'ui', k], undefined, T.own); }}><X size={14} /></button>}</li>;
  const table = (names: Readonly<Record<string, L>>) => <ul className="sound-rows">{Object.entries(names).map(([k, n]) => row(k, t(n)))}</ul>;
  return (
    <div className="page-scroll">
      <Group title={AUDIO_FIELDS.cues.label} help={T.cuesHelp}><div className="grid"><FieldSet fields={fieldsIn(AUDIO_FIELDS.cues)} path={['data', 'audio', 'cues']} /></div></Group>
      <Group title={T.menus} help={T.soundsHelp}>{table(MENU_SOUNDS)}</Group>
      <Group title={T.world}>{table(WORLD_SOUNDS)}</Group>
      <Group title={T.battle}>{table(BATTLE_SOUNDS)}{extra.length > 0 && <ul className="sound-rows">{extra.map(k => row(k, k))}</ul>}</Group>
      <Group title={AUDIO_FIELDS.volume.label}><div className="grid"><FieldSet fields={fieldsIn(AUDIO_FIELDS.volume)} path={['data', 'audio', 'volume']} /></div></Group>
    </div>
  );
}
function RefSelectEngine({ id }: { id: string }) {
  const t = useT(), { ui, sfx } = useProject().data.audio, value = ui[id] ?? '', name = SOUND_NAMES[id] ? t(SOUND_NAMES[id]) : id;
  return <select aria-label={name} value={value} onChange={e => { put(['data', 'audio', 'ui', id], e.target.value || undefined, TABS.moments); }}><option value="">{sfx[id] ? id : t(T.byEngine)}</option>{value && !sfx[value] && <option value={value}>{value} ({t(S.missing)})</option>}{Object.keys(sfx).map(k => <option key={k} value={k}>{k}</option>)}</select>;
}

function Zones() {
  const t = useT(), { zones, music } = useProject().data.audio, ids = Object.keys(zones);
  const rename = (from: string, el: HTMLInputElement) => { const to = el.value.trim(); if (to === from) return; if (!goodId(to) || idsOf(now(), 'music').includes(to)) { notify(S.badId, 'error'); el.value = from; return; } change(T.rename, p => { renameId(p, 'music', from, to); }); };
  const add = () => { change(T.freshZone, p => { const id = freeId(idsOf(p, 'music'), t(T.freshZone), 'zone'); p.data.audio.zones[id] = Object.keys(music).slice(0, 1); }); };
  const drop = (id: string) => { const uses = usesOf(now(), 'music', id).length; if (!uses || window.confirm(t(T.ask(id, uses)))) change(T.drop, p => { delete p.data.audio.zones[id]; }); };
  return (
    <div className="page-scroll">
      <Group title={T.zones} help={T.zonesHelp}><div className="rows">
        {!ids.length && <p className="empty">{t(T.noZones)}</p>}
        {ids.map(id => <div className="list-row" key={id}><div className="grid"><label className="mini">{t(T.name)}<input defaultValue={id} spellCheck={false} onBlur={e => { rename(id, e.currentTarget); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></label><FieldSet fields={{ [id]: { kind: 'refs', ref: 'music', label: T.tracks } }} path={['data', 'audio', 'zones']} /></div><button type="button" className="icon" title={t(T.drop)} aria-label={`${t(T.drop)}: ${id}`} onClick={() => { drop(id); }}><Trash2 size={14} /></button></div>)}
        <button type="button" onClick={add}><Plus size={14} />{t(T.freshZone)}</button>
      </div></Group>
      <Group title={T.more}><div className="grid"><FieldSet fields={AUDIO_FIELDS} path={['data', 'audio']} only={['zoneAliases', 'preloadZones']} /></div></Group>
    </div>
  );
}

export function Sound() {
  const at = useStore(s => s.tab), tab: SoundTab = at in TABS ? at as SoundTab : 'music';
  useEffect(() => stopSound, [tab]);
  return (
    <>
      <Tabs tabs={TABS} tab={tab} onTab={k => { useStore.setState({ tab: k, focus: null }); }} />
      {tab === 'music' || tab === 'sfx' ? <Library key={tab} kind={tab} /> : tab === 'moments' ? <Moments /> : <Zones />}
    </>
  );
}
