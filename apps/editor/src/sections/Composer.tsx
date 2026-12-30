// El compositor: una canción por secciones, con sus acordes, su acompañamiento y una melodía. Suena con el mismo motor que la
// dibuja en el archivo, así que lo que se oye aquí es lo que se oye en el juego.
import { BUSES, CHORD, chordsOf, keyOf, KIT_OPTIONS, KITS, kitOf, l, MODES, newSection, NOTES, PARTS, SECTION_FIELDS, songErrors, STEPS, VOICE_FIELDS, VOICED, type Bus, type L, type Mode, type Part, type SongEntry } from '@tenfold-studio/core';
import { ArrowLeft, ArrowRight, ChevronRight, Copy, Eraser, Play, Plus, Repeat, Square, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Section } from 'tenfold-engine/audio/compose';
import { bufferOf, playBuffer, soundAt, stopSound, usePlaying } from '../lib/audio';
import { hearSong } from '../lib/songs';
import { S } from '../lib/strings';
import { change, notify, useStore } from '../lib/store';
import { useT } from '../ui/bits';
import { FieldSet, NumberBox } from '../ui/Form';
import { PianoRoll } from '../ui/PianoRoll';

const T = {
  song: l('La canción', 'The song'), all: l('Escuchar todo', 'Play it all'), one: l('Repetir la sección', 'Loop the section'), key: l('Tonalidad', 'Key'), mode: l('Escala', 'Scale'), tempo: l('Tempo', 'Tempo'), kit: l('Timbres', 'Sounds'), edit: l('Cambiar la canción', 'Change the song'),
  intro: l('Entrada', 'Intro'), introHelp: l('Suena una vez.', 'Plays once.'), loop: l('Bucle', 'Loop'), loopHelp: l('Se repite.', 'Repeats.'), add: { intro: l('Agregar una sección a la entrada', 'Add a section to the intro'), loop: l('Agregar una sección al bucle', 'Add a section to the loop') }, section: (n: number): L => l(`Sección ${n}`, `Section ${n}`), bars: (n: number): L => l(n === 1 ? '1 compás' : `${n} compases`, n === 1 ? '1 bar' : `${n} bars`),
  before: l('Mover antes', 'Move earlier'), after: l('Mover después', 'Move later'), chords: l('Acordes', 'Chords'), chordsHelp: l('Uno por compás. Primero van los que calzan con la tonalidad.', 'One per bar. The ones that fit the key come first.'), fit: l('Calzan con la tonalidad', 'Fit the key'), others: l('Otros', 'Others'), back: l('Acompañamiento', 'Backing'),
  stabs: l('Golpes de acorde', 'Chord stabs'), stabsHelp: l('Los 16 pasos del compás.', 'The bar’s 16 steps.'), melody: l('Melodía', 'Melody'), melodyHelp: l('Haz clic y arrastra para poner una nota; clic sobre una para quitarla. Las filas claras son las notas de la escala.', 'Click and drag to place a note; click one to remove it. The lighter rows are the notes of the scale.'), clear: l('Borrar la melodía', 'Clear the melody'),
  mix: l('Mezcla', 'Mix'), mixHelp: l('El volumen de cada parte, sobre el de los timbres elegidos.', 'The volume of each part, on top of the chosen sounds.'), voice: l('Cambiar un timbre', 'Change a sound'), part: l('Parte', 'Part'), own: l('Hacerlo mío', 'Make it mine'), ownHelp: l('Parte del timbre elegido y deja cambiarlo entero.', 'Starts from the chosen sound and lets you change all of it.'), giveBack: l('Volver al timbre de siempre', 'Back to the usual sound'), silent: l('Este juego de timbres no la usa.', 'This set of sounds doesn’t use it.'),
  bad: l('Hay un acorde o un compás mal escrito: arréglalo para escucharla.', 'A chord or a bar is written wrong: fix it to listen.'), file: l('El archivo de la canción se actualiza solo al guardar o al jugar.', 'The song’s file is updated on its own when you save or play.'), working: l('Dibujando…', 'Rendering…'),
};
const KINDS = ['', 'm', '7', 'm7', 'dim', 'sus4'], ALL = NOTES.flatMap(n => KINDS.map(k => n + k));
type PartName = 'intro' | 'loop';
interface At { part: PartName; i: number }

export function Composer({ id, song, stale }: { id: string; song: SongEntry; stale: boolean }) {
  const t = useT(), focus = useStore(s => s.focus), [picked, setPicked] = useState<At>({ part: 'loop', i: 0 }), [how, setHow] = useState<'all' | 'one' | null>(null), [busy, setBusy] = useState(false), playing = usePlaying(s => s.id === `song:${id}`), [voice, setVoice] = useState<Part>('lead');
  const at: At = song[picked.part][picked.i] ? picked : { part: 'loop', i: Math.min(picked.i, Math.max(0, song.loop.length - 1)) }, section = song[at.part][at.i] as Section | undefined, base = ['data', 'audio', 'songs', id], here = [...base, at.part, at.i], bad = songErrors(song).length > 0, { root, mode } = keyOf(song.key), bar = 60 / song.bpm / 4 * STEPS;
  const edit = (fn: (s: SongEntry) => void, key?: string, name: L = T.edit) => { change(name, p => { fn(p.data.audio.songs[id]); }, key && (key.startsWith('!') ? key : `song/${id}/${key}`)); }, tune = (fn: (s: Section) => void, key?: string, name?: L) => { edit(s => { fn(s[at.part][at.i]); }, key && (key.startsWith('!') ? key : `${at.part}/${at.i}/${key}`), name); };
  // Un problema de la lista lleva a su sección.
  useEffect(() => { const m = new RegExp(`^data/audio/songs/${id}/(intro|loop)/(\\d+)`).exec(focus ?? ''); if (m) setPicked({ part: m[1] as PartName, i: Number(m[2]) }); }, [focus, id]);

  // ---------- Escuchar ----------
  const wanted = useRef<'all' | 'one' | null>(null), turn = useRef(0);
  const start = useCallback(async (what: 'all' | 'one', s: SongEntry, one: Section | undefined, keep: boolean) => {
    const mine = ++turn.current;
    setBusy(true);
    try {
      const made = await hearSong(id, what === 'one' && one ? { ...s, intro: [], loop: [one] } : s);
      if (mine !== turn.current || wanted.current !== what) return;
      // Un cambio mientras suena sigue donde iba, sin volver al principio.
      playBuffer(bufferOf(made), { id: `song:${id}`, loop: [made.loopStart, made.loopEnd], at: keep ? Math.min(soundAt(), made.loopEnd - 0.05) : 0 });
    } catch (e) { if (mine === turn.current) { notify({ es: String(e), en: String(e) }, 'error'); wanted.current = null; setHow(null); } } finally { if (mine === turn.current) setBusy(false); }
  }, [id]);
  const stop = useCallback(() => { turn.current++; wanted.current = null; setHow(null); setBusy(false); stopSound(); }, []);
  const toggle = (what: 'all' | 'one') => { if (how === what) { stop(); return; } if (bad) { notify(T.bad, 'error'); return; } wanted.current = what; setHow(what); void start(what, song, section, false); };
  useEffect(() => stop, [stop]);
  // Otro sonido del editor corta la canción.
  const was = useRef(false);
  useEffect(() => { if (was.current && !playing && !busy) stop(); was.current = playing; }, [playing, busy, stop]);
  const sounding = JSON.stringify({ ...song, made: undefined, ...(how === 'one' ? { intro: [], loop: [section] } : {}) }), last = useRef(sounding);
  useEffect(() => {
    if (last.current === sounding) return;
    last.current = sounding;
    if (!wanted.current || bad) return;
    const wait = setTimeout(() => { if (wanted.current) void start(wanted.current, song, section, true); }, 350);
    return () => { clearTimeout(wait); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sounding]);
  /** El compás y el paso donde va lo que suena, contados desde el comienzo de la canción. */
  const startBar = (a: At) => [...song.intro, ...song.loop].slice(0, a.part === 'intro' ? a.i : song.intro.length + a.i).reduce((n, s) => n + s.bars, 0);
  const headRef = useRef<() => number>(() => -1);
  headRef.current = () => { if (!playing || !section) return -1; const step = soundAt() / bar * STEPS - (how === 'one' ? 0 : startBar(at) * STEPS); return step >= 0 && step < section.bars * STEPS ? step : -1; };
  const head = useCallback(() => headRef.current(), []);
  const [live, setLive] = useState(-1);
  useEffect(() => { if (!playing || how !== 'all') { setLive(-1); return; } const tick = setInterval(() => { let b = soundAt() / bar; setLive([...song.intro, ...song.loop].findIndex(s => (b -= s.bars) < 0)); }, 120); return () => { clearInterval(tick); }; }, [playing, how, bar, song]);

  // ---------- Secciones ----------
  const add = (part: PartName) => { const like = song[part].at(-1) ?? (part === 'intro' ? undefined : song.loop[0]); edit(s => { s[part].push(newSection(s.key, like)); }, undefined, T.add[part]); setPicked({ part, i: song[part].length }); };
  const shift = (by: number) => { edit(s => { const x = s[at.part]; [x[at.i], x[at.i + by]] = [x[at.i + by], x[at.i]]; }, undefined, T.section(at.i + 1)); setPicked({ ...at, i: at.i + by }); };
  const copy = () => { edit(s => { s[at.part].splice(at.i + 1, 0, structuredClone(song[at.part][at.i])); }, undefined, S.copy); setPicked({ ...at, i: at.i + 1 }); };
  const drop = () => { edit(s => { s[at.part].splice(at.i, 1); }, undefined, S.del); setPicked({ ...at, i: Math.max(0, at.i - 1) }); };
  const total = song.intro.length;
  const strip = (part: PartName) => (
    <div className="song-part" data-part={part}>
      <h3>{t(T[part])} <span className="muted">{t(part === 'intro' ? T.introHelp : T.loopHelp)}</span></h3>
      <div className="song-strip">{song[part].map((s, i) => <button key={i} type="button" aria-pressed={at.part === part && at.i === i} data-live={live === (part === 'loop' ? total : 0) + i || undefined} style={{ flexGrow: s.bars }} onClick={() => { setPicked({ part, i }); }}><strong>{t(T.section(i + 1))}</strong><span>{t(T.bars(s.bars))}</span></button>)}<button type="button" className="icon" title={t(T.add[part])} aria-label={t(T.add[part])} onClick={() => { add(part); }}><Plus size={16} /></button></div>
    </div>
  );
  const fits = chordsOf(song.key), chords = section ? Array.from({ length: section.bars }, (_, b) => section.chords[b % Math.max(1, section.chords.length)] ?? fits[0]) : [];
  const stabs = (section?.stabs ?? '').padEnd(STEPS, '.'), kit = KITS[song.kit] ?? KITS.chip, own = song.voices?.[voice];
  const tool = (label: L, icon: React.ReactNode, run: () => void, off = false) => <button type="button" className="icon" title={t(label)} aria-label={t(label)} disabled={off} onClick={run}>{icon}</button>;
  return (
    <>
      <section>
        <div className="song-top">
          <button type="button" className="primary" onClick={() => { toggle('all'); }}>{how === 'all' ? <Square size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}{t(how === 'all' ? S.stop : T.all)}</button>
          <button type="button" aria-pressed={how === 'one'} onClick={() => { toggle('one'); }}>{how === 'one' ? <Square size={14} fill="currentColor" /> : <Repeat size={14} />}{t(how === 'one' ? S.stop : T.one)}</button>
          <span className="muted" role="status">{busy ? t(T.working) : ''}</span>
        </div>
        <div className="song-facts">
          <div className="mini"><label htmlFor="song-bpm">{t(T.tempo)}</label><NumberBox id="song-bpm" field={{ kind: 'number', label: T.tempo, int: true, min: 40, max: 240 }} value={song.bpm} onValue={n => { if (n) edit(s => { s.bpm = n; }, 'bpm', T.tempo); }} /></div>
          <label className="mini">{t(T.key)}<select value={NOTES[root]} onChange={e => { edit(s => { s.key = `${e.target.value} ${mode}`; }, undefined, T.key); }}>{NOTES.map(n => <option key={n} value={n}>{n}</option>)}</select></label>
          <label className="mini">{t(T.mode)}<select value={mode} onChange={e => { edit(s => { s.key = `${NOTES[root]} ${e.target.value}`; }, undefined, T.mode); }}>{(Object.keys(MODES) as Mode[]).map(m => <option key={m} value={m}>{t(MODES[m].label)}</option>)}</select></label>
          <label className="mini">{t(T.kit)}<select value={song.kit} onChange={e => { edit(s => { s.kit = e.target.value as SongEntry['kit']; }, undefined, T.kit); }}>{KIT_OPTIONS.map(o => <option key={o.value} value={o.value}>{t(o.label)}</option>)}</select></label>
        </div>
        <p className="help">{t(kit.help)}{stale && ` ${t(T.file)}`}</p>
      </section>
      <section><div className="song-map">{strip('intro')}{strip('loop')}</div></section>
      {section && <>
        <section>
          <div className="group-head"><h3>{t(T[at.part])}, {t(T.section(at.i + 1)).toLowerCase()}</h3>{tool(T.before, <ArrowLeft size={14} />, () => { shift(-1); }, at.i === 0)}{tool(T.after, <ArrowRight size={14} />, () => { shift(1); }, at.i >= song[at.part].length - 1)}{tool(S.copy, <Copy size={14} />, copy)}{tool(S.del, <Trash2 size={14} />, drop, at.part === 'loop' && song.loop.length < 2)}</div>
          <h4>{t(T.chords)}</h4><p className="help">{t(T.chordsHelp)}</p>
          <div className="chord-row">{chords.map((c, b) => <select key={b} aria-label={`${t(T.chords)} ${b + 1}`} aria-invalid={!CHORD.test(c)} value={c} onChange={e => { const next = chords.with(b, e.target.value); tune(s => { s.chords = next; }, undefined, T.chords); }}><optgroup label={t(T.fit)}>{fits.map(x => <option key={x} value={x}>{x}</option>)}</optgroup><optgroup label={t(T.others)}>{[...new Set([...(fits.includes(c) || ALL.includes(c) ? [] : [c]), ...ALL.filter(x => !fits.includes(x))])].map(x => <option key={x} value={x}>{x}</option>)}</optgroup></select>)}</div>
        </section>
        <section>
          <div className="group-head"><h3>{t(T.melody)}</h3>{tool(T.clear, <Eraser size={14} />, () => { tune(s => { delete s.lead; }, undefined, T.clear); }, !section.lead)}</div>
          <p className="help">{t(T.melodyHelp)}</p>
          <PianoRoll key={`${at.part}/${at.i}`} bars={section.bars} lead={section.lead} chords={chords} scale={song.key} playing={playing} head={head} onLead={(bars, key) => { tune(s => { if (bars.some(x => /[A-G]/.test(x))) s.lead = bars; else delete s.lead; }, key, T.melody); }} />
        </section>
        <section><h3>{t(T.back)}</h3><div className="grid"><FieldSet fields={SECTION_FIELDS} path={here} /></div>
          <h4>{t(T.stabs)}</h4><p className="help">{t(T.stabsHelp)}</p>
          <div className="stabs" role="group" aria-label={t(T.stabs)}>{[...stabs].slice(0, STEPS).map((ch, i) => <button key={i} type="button" aria-pressed={ch === 'x'} aria-label={`${t(T.stabs)} ${i + 1}`} onClick={() => { const next = [...stabs].with(i, ch === 'x' ? '.' : 'x').join(''); tune(s => { if (next.includes('x')) s.stabs = next; else delete s.stabs; }, undefined, T.stabs); }} />)}</div>
        </section>
      </>}
      <section><h3>{t(T.mix)}</h3><p className="help">{t(T.mixHelp)}</p>
        <div className="mixer">{BUSES.map((b: Bus) => { const g = song.mix?.[b] ?? 1; return <label key={b} data-off={g === 0 || undefined}><span>{t(PARTS[b])}</span><input type="range" min={0} max={2} step={0.05} value={g} onChange={e => { const n = Number(e.target.value); edit(s => { const m = { ...s.mix }; if (n === 1) delete m[b]; else m[b] = n; if (Object.keys(m).length) s.mix = m; else delete s.mix; }, `mix/${b}`, T.mix); }} /><span className="num">{Math.round(g * 100)} %</span></label>; })}</div>
        <details><summary><ChevronRight size={14} />{t(T.voice)}{song.voices && Object.keys(song.voices).length > 0 && <span className="dot" />}</summary>
          <div className="stack">
            <span className="inline-row"><label className="mini">{t(T.part)}<select value={voice} onChange={e => { setVoice(e.target.value as Part); }}>{VOICED.map(v => <option key={v} value={v}>{t(PARTS[v])}{song.voices?.[v] ? ' •' : ''}</option>)}</select></label></span>
            {own ? <><div className="grid"><FieldSet fields={VOICE_FIELDS} path={[...base, 'voices', voice]} /></div><button type="button" className="quiet start" onClick={() => { edit(s => { delete s.voices![voice]; if (!Object.keys(s.voices!).length) delete s.voices; }, undefined, T.giveBack); }}>{t(T.giveBack)}</button></>
              : <><p className="help">{t(kit.kit.voices[voice] ? T.ownHelp : T.silent)}</p><button type="button" className="start" onClick={() => { const from = structuredClone(kitOf(song).voices[voice] ?? { wave: 'pulse' as const, gain: 0.1 }); edit(s => { (s.voices ??= {})[voice] = from; }, undefined, T.voice); }}>{t(T.own)}</button></>}
          </div></details>
      </section>
    </>
  );
}
