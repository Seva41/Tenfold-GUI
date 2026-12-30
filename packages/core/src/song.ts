// Canciones escritas en el compositor: lo que guarda `audio.songs`, sus timbres de fábrica y las plantillas para empezar. El
// sonido lo hace el motor (`audio/compose`); aquí solo hay datos y cuentas, sin nada que suene.
//
// Una canción lleva el mismo id que su pista de `audio.music`: al dibujarla en un archivo se actualizan la dirección y los
// puntos del bucle de esa pista. `made` es la huella de lo que se dibujó: si no coincide, el archivo quedó viejo.
import type { BassStyle, DrumStyle, Kit, Section, Song } from 'tenfold-engine/audio/compose';
import { noteMidi, type Drum, type Voice, type Wave } from 'tenfold-engine/audio/synth';
import type { AudioData } from './project';
import { f, l, type FieldsOf, type L, type Option } from './fields';

export type Bus = keyof Kit['mix'];
export type Part = keyof Kit['voices'];
export type KitId = 'chip' | 'soft' | 'epic' | 'rock' | 'lofi';
export interface SongEntry {
  bpm: number;
  /** Tónica y modo (`A minor`): de ahí salen la escala y la segunda voz. */
  key: string;
  kit: KitId;
  /** Volumen de cada parte respecto del timbre elegido (1: igual). */
  mix?: Partial<Record<Bus, number>>;
  /** Timbres cambiados a mano, sobre los del kit. */
  voices?: Partial<Record<Part, Partial<Voice>>>;
  intro: Section[];
  loop: Section[];
  /** Huella de lo último que se dibujó en el archivo. */
  made?: string;
}

const opt = <T extends string>(value: T, es: string, en: string): Option & { value: T } => ({ value, label: l(es, en) });

// ---------- Teoría ----------

export const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
export const MODES = {
  major: { label: l('Mayor', 'Major'), steps: [0, 2, 4, 5, 7, 9, 11], chords: ['', 'm', 'm', '', '', 'm', 'dim'] },
  minor: { label: l('Menor', 'Minor'), steps: [0, 2, 3, 5, 7, 8, 10], chords: ['m', 'dim', '', 'm', 'm', '', ''] },
  dorian: { label: l('Dórico', 'Dorian'), steps: [0, 2, 3, 5, 7, 9, 10], chords: ['m', 'm', '', '', 'm', 'dim', ''] },
  phrygian: { label: l('Frigio', 'Phrygian'), steps: [0, 1, 3, 5, 7, 8, 10], chords: ['m', '', '', 'm', 'dim', '', 'm'] },
  mixolydian: { label: l('Mixolidio', 'Mixolydian'), steps: [0, 2, 4, 5, 7, 9, 10], chords: ['', 'm', 'dim', '', 'm', 'm', ''] },
} as const satisfies Record<string, { label: L; steps: readonly number[]; chords: readonly string[] }>;
export type Mode = keyof typeof MODES;

const FLAT: Record<string, string> = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' };
export function keyOf(key: string): { root: number; mode: Mode } {
  const [note = '', mode = ''] = key.split(' '), root = NOTES.indexOf((FLAT[note] ?? note) as typeof NOTES[number]);
  return { root: Math.max(0, root), mode: mode in MODES ? mode as Mode : 'major' };
}
export const scaleOf = (key: string): string[] => { const { root, mode } = keyOf(key); return MODES[mode].steps.map(s => NOTES[(root + s) % 12]); };
/** Los siete acordes que calzan con la tonalidad. */
export const chordsOf = (key: string): string[] => { const { mode } = keyOf(key); return scaleOf(key).map((n, i) => n + MODES[mode].chords[i]); };
export const CHORD = /^([A-G][#b]?)(m|dim|sus4|7|m7)?$/;

// ---------- Melodía: un compás son 16 pasos ----------

export const STEPS = 16;
/** Una nota de la melodía: paso donde empieza, cuántos dura y su altura MIDI. */
export interface Note { step: number; len: number; midi: number }
export const noteName = (midi: number): string => `${NOTES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
const NOTE = /^[A-G][#b]?-?\d$/;

/** Las notas de un compás. Lo que no se entiende cuenta como silencio. */
export function notesOf(bar: string): Note[] {
  const out: Note[] = [];
  bar.trim().split(/\s+/).slice(0, STEPS).forEach((s, i) => {
    const last = out.at(-1);
    if (s === '-') { if (last && last.step + last.len === i) last.len++; } else if (NOTE.test(s)) out.push({ step: i, len: 1, midi: noteMidi(s) });
  });
  return out;
}
export function barOf(notes: readonly Note[]): string {
  const out = new Array<string>(STEPS).fill('.');
  for (const n of [...notes].sort((a, b) => a.step - b.step)) for (let i = 0; i < n.len && n.step + i < STEPS; i++) out[n.step + i] = i ? '-' : noteName(n.midi);
  return out.join(' ');
}
export const EMPTY_BAR = barOf([]);
/** Pone una nota en un compás. La melodía es de una sola voz: lo que pisa se corta o se va. */
export function putNote(bar: string, n: Note): string {
  const end = Math.min(STEPS, n.step + Math.max(1, n.len)), out: Note[] = [];
  for (const o of notesOf(bar)) {
    if (o.step + o.len <= n.step || o.step >= end) out.push(o);
    else if (o.step < n.step) out.push({ ...o, len: n.step - o.step });
  }
  return barOf([...out, { step: n.step, len: end - n.step, midi: n.midi }]);
}
/** Quita la nota que suena en un paso. */
export const cutNote = (bar: string, step: number): string => barOf(notesOf(bar).filter(n => step < n.step || step >= n.step + n.len));

export const barOk = (bar: string): boolean => { const s = bar.trim().split(/\s+/); return s.length === STEPS && s.every(x => x === '-' || x === '.' || NOTE.test(x)); };

// ---------- Timbres ----------

const mix = (pan: number, rev: number, dly: number, gain = 1) => ({ pan, rev, dly, gain });
export const KITS: Readonly<Record<KitId, { label: L; help: L; kit: Kit }>> = {
  chip: {
    label: l('8 bits', '8-bit'), help: l('Ondas de pulso y triángulo, como las de una consola antigua.', 'Pulse and triangle waves, like those of an old console.'),
    kit: {
      voices: {
        lead: { wave: 'pulse', duty: 0.25, a: 0.002, d: 0.12, s: 0.6, r: 0.04, gain: 0.2, vib: { rate: 5.5, depth: 0.2, delay: 0.18 } }, lead2: { wave: 'pulse', duty: 0.125, a: 0.002, d: 0.1, s: 0.5, r: 0.04, gain: 0.1 },
        alt: { wave: 'pulse', duty: 0.5, a: 0.002, d: 0.1, s: 0.6, r: 0.04, gain: 0.17 }, bass: { wave: 'tri', a: 0.002, d: 0.05, s: 0.9, r: 0.03, gain: 0.34 }, arp: { wave: 'pulse', duty: 0.125, a: 0.001, d: 0.06, s: 0.25, r: 0.02, gain: 0.08 },
        pad: { wave: 'pulse', duty: 0.5, a: 0.02, d: 0.2, s: 0.5, r: 0.08, gain: 0.04 }, choir: { wave: 'pulse', duty: 0.25, a: 0.03, d: 0.2, s: 0.5, r: 0.1, gain: 0.04 }, stab: { wave: 'pulse', duty: 0.25, a: 0.001, d: 0.09, s: 0.2, r: 0.03, gain: 0.08 },
      },
      mix: { lead: mix(0, 0.04, 0.1), lead2: mix(0.25, 0.04, 0.05), alt: mix(0, 0.04, 0.1), bass: mix(0, 0, 0), arp: mix(-0.35, 0.03, 0.08), pad: mix(0.2, 0.08, 0), choir: mix(-0.2, 0.1, 0), stab: mix(0.3, 0.05, 0.05), drums: mix(0, 0.02, 0) },
      drums: { kick: 0.7, snare: 0.4, hat: 0.13, openhat: 0.13, crash: 0.2, tom: 0.45, timpani: 0.45, clap: 0.3 }, lofi: true, crush: { hold: 2, bits: 6, only: ['lead', 'lead2', 'alt', 'arp', 'stab'] }, room: 0.6,
    },
  },
  soft: {
    label: l('Suave', 'Soft'), help: l('Campanas, pads cálidos y batería suave. Para pueblos y momentos tranquilos.', 'Bells, warm pads and light drums. For towns and quiet moments.'),
    kit: {
      voices: {
        lead: { wave: 'fm', ratio: 2, index: 1.4, idecay: 0.35, a: 0.004, d: 0.5, s: 0.35, r: 0.3, gain: 0.2 }, lead2: { wave: 'sine', a: 0.02, d: 0.2, s: 0.6, r: 0.2, gain: 0.08 }, alt: { wave: 'tri', a: 0.03, d: 0.2, s: 0.8, r: 0.18, gain: 0.2, vib: { rate: 5, depth: 0.15, delay: 0.25 } },
        bell: { wave: 'fm', ratio: 3.5, index: 1.2, idecay: 0.2, a: 0.002, d: 0.5, s: 0.05, r: 0.3, gain: 0.03 }, bass: { wave: 'tri', a: 0.01, d: 0.2, s: 0.7, r: 0.12, gain: 0.26, sub: 0.25 }, arp: { wave: 'fm', ratio: 1, index: 0.9, idecay: 0.12, a: 0.002, d: 0.22, s: 0.1, r: 0.15, gain: 0.075 },
        pad: { wave: 'supersaw', a: 0.4, d: 0.4, s: 0.8, r: 0.6, gain: 0.05, cutoff: 1100, detune: 10 }, choir: { wave: 'choir', a: 0.3, d: 0.3, s: 0.8, r: 0.5, gain: 0.05 }, stab: { wave: 'fm', ratio: 1, index: 1, idecay: 0.1, a: 0.002, d: 0.2, s: 0.1, r: 0.15, gain: 0.07 },
      },
      mix: { lead: mix(0, 0.3, 0.15), lead2: mix(0.2, 0.3, 0.1), alt: mix(0, 0.3, 0.15), bell: mix(0.3, 0.4, 0.2), bass: mix(0, 0.02, 0), arp: mix(-0.35, 0.25, 0.2), pad: mix(0, 0.35, 0), choir: mix(0, 0.4, 0), stab: mix(0.2, 0.2, 0.1), drums: mix(0, 0.1, 0, 0.7) },
      wide: ['pad'], drums: { kick: 0.35, snare: 0.14, hat: 0.06, openhat: 0.06, crash: 0.08, tom: 0.25, timpani: 0.3, clap: 0.12 }, room: 0.86,
    },
  },
  epic: {
    label: l('Orquesta', 'Orchestral'), help: l('Cuerdas, coro y timbales. Para jefes y momentos importantes.', 'Strings, choir and timpani. For bosses and important moments.'),
    kit: {
      voices: {
        lead: { wave: 'supersaw', a: 0.02, d: 0.2, s: 0.8, r: 0.15, gain: 0.17, cutoff: 3200, fenv: 1800, fdecay: 0.2, detune: 12, vib: { rate: 5.5, depth: 0.18, delay: 0.2 } }, lead2: { wave: 'saw', a: 0.03, d: 0.2, s: 0.7, r: 0.15, gain: 0.07, cutoff: 2200 },
        alt: { wave: 'saw', a: 0.02, d: 0.15, s: 0.75, r: 0.12, gain: 0.13, cutoff: 1800, fenv: 1400, fdecay: 0.15 }, bass: { wave: 'saw', a: 0.005, d: 0.15, s: 0.7, r: 0.08, gain: 0.2, cutoff: 700, fenv: 600, fdecay: 0.08, sub: 0.4 }, arp: { wave: 'saw', a: 0.004, d: 0.1, s: 0.3, r: 0.08, gain: 0.065, cutoff: 2400 },
        pad: { wave: 'supersaw', a: 0.18, d: 0.3, s: 0.85, r: 0.4, gain: 0.06, cutoff: 1800, detune: 16 }, choir: { wave: 'choir', a: 0.15, d: 0.3, s: 0.9, r: 0.4, gain: 0.09 }, stab: { wave: 'supersaw', a: 0.004, d: 0.14, s: 0.3, r: 0.12, gain: 0.08, cutoff: 3000, fenv: 2000, fdecay: 0.1 },
      },
      mix: { lead: mix(0, 0.25, 0.1), lead2: mix(0.25, 0.25, 0.08), alt: mix(-0.1, 0.25, 0.1), bass: mix(0, 0.03, 0), arp: mix(-0.4, 0.2, 0.12), pad: mix(0, 0.35, 0), choir: mix(0, 0.45, 0), stab: mix(0.2, 0.25, 0.05), drums: mix(0, 0.14, 0) },
      wide: ['pad', 'choir', 'stab'], drums: { kick: 0.75, snare: 0.42, hat: 0.1, openhat: 0.1, crash: 0.26, tom: 0.6, timpani: 0.8, clap: 0.2 }, room: 0.88,
    },
  },
  rock: {
    label: l('Rock', 'Rock'), help: l('Bajo potente y batería marcada. Para combates.', 'Strong bass and prominent drums. For battles.'),
    kit: {
      voices: {
        lead: { wave: 'saw', a: 0.004, d: 0.1, s: 0.8, r: 0.08, gain: 0.17, cutoff: 4200, fenv: 2500, fdecay: 0.12, q: 1.2, vib: { rate: 6, depth: 0.25, delay: 0.16 } }, lead2: { wave: 'saw', a: 0.004, d: 0.1, s: 0.7, r: 0.08, gain: 0.08, cutoff: 3000 },
        alt: { wave: 'pulse', duty: 0.3, a: 0.004, d: 0.1, s: 0.7, r: 0.08, gain: 0.13, cutoff: 3500 }, bass: { wave: 'saw', a: 0.002, d: 0.12, s: 0.7, r: 0.05, gain: 0.24, cutoff: 900, fenv: 1600, fdecay: 0.06, sub: 0.35 }, arp: { wave: 'pulse', duty: 0.25, a: 0.002, d: 0.07, s: 0.25, r: 0.05, gain: 0.06, cutoff: 4000 },
        pad: { wave: 'supersaw', a: 0.08, d: 0.3, s: 0.8, r: 0.2, gain: 0.045, cutoff: 1600, detune: 18 }, choir: { wave: 'choir', a: 0.1, d: 0.3, s: 0.8, r: 0.3, gain: 0.05 }, stab: { wave: 'supersaw', a: 0.002, d: 0.12, s: 0.45, r: 0.06, gain: 0.09, cutoff: 3600, detune: 22 },
      },
      mix: { lead: mix(0, 0.12, 0.14), lead2: mix(0.3, 0.12, 0.08), alt: mix(-0.1, 0.12, 0.12), bass: mix(0, 0, 0), arp: mix(-0.4, 0.1, 0.12), pad: mix(0, 0.2, 0), choir: mix(0, 0.3, 0), stab: mix(0.1, 0.1, 0.03), drums: mix(0, 0.06, 0) },
      wide: ['pad', 'stab'], drums: { kick: 0.9, snare: 0.6, hat: 0.16, openhat: 0.16, crash: 0.28, tom: 0.6, timpani: 0.5, clap: 0.3 }, room: 0.78,
    },
  },
  lofi: {
    label: l('Lo-fi', 'Lo-fi'), help: l('Piano eléctrico suave con sonido de cinta gastada. Para noches e interiores.', 'Soft electric piano with a worn tape sound. For nights and interiors.'),
    kit: {
      voices: {
        lead: { wave: 'fm', ratio: 1, index: 1.1, idecay: 0.2, a: 0.004, d: 0.4, s: 0.35, r: 0.2, gain: 0.19, cutoff: 1900, vib: { rate: 4, depth: 0.1, delay: 0.05 } }, lead2: { wave: 'sine', a: 0.01, d: 0.2, s: 0.5, r: 0.15, gain: 0.07 }, alt: { wave: 'tri', a: 0.02, d: 0.2, s: 0.7, r: 0.15, gain: 0.18, cutoff: 1600 },
        bass: { wave: 'sine', a: 0.008, d: 0.2, s: 0.7, r: 0.08, gain: 0.34 }, arp: { wave: 'fm', ratio: 1, index: 0.7, idecay: 0.1, a: 0.003, d: 0.2, s: 0.1, r: 0.12, gain: 0.07, cutoff: 1800 }, pad: { wave: 'supersaw', a: 0.25, d: 0.3, s: 0.8, r: 0.4, gain: 0.05, cutoff: 750, detune: 14 },
        choir: { wave: 'choir', a: 0.2, d: 0.3, s: 0.7, r: 0.4, gain: 0.04 }, stab: { wave: 'fm', ratio: 1, index: 0.9, idecay: 0.12, a: 0.004, d: 0.25, s: 0.15, r: 0.15, gain: 0.08, cutoff: 1600 },
      },
      mix: { lead: mix(0, 0.2, 0.12), lead2: mix(0.2, 0.2, 0.05), alt: mix(0, 0.2, 0.1), bass: mix(0, 0, 0), arp: mix(-0.3, 0.2, 0.15), pad: mix(0, 0.25, 0), choir: mix(0, 0.3, 0), stab: mix(0.15, 0.2, 0.05), drums: mix(0, 0.06, 0, 0.8) },
      wide: ['pad'], drums: { kick: 0.6, snare: 0.28, hat: 0.08, openhat: 0.07, crash: 0.06, tom: 0.3, timpani: 0.25, clap: 0.2 }, lofi: true, room: 0.76,
    },
  },
};
export const KIT_OPTIONS: readonly Option[] = Object.entries(KITS).map(([value, k]) => ({ value, label: k.label }));

export const PARTS = {
  lead: l('Melodía', 'Melody'), lead2: l('Segunda voz', 'Second voice'), alt: l('Melodía, otra voz', 'Melody, other voice'), bell: l('Campana', 'Bell'), bass: l('Bajo', 'Bass'), arp: l('Arpegio', 'Arpeggio'), pad: l('Pad', 'Pad'),
  choir: l('Coro', 'Choir'), stab: l('Golpes de acorde', 'Chord stabs'), drums: l('Batería', 'Drums'),
} as const satisfies Record<Bus, L>;
export const BUSES = Object.keys(PARTS) as Bus[];
export const VOICED = BUSES.filter((b): b is Part => b !== 'drums');
export type { Drum };

/** El kit de una canción, con sus cambios encima. */
export function kitOf(e: SongEntry): Kit {
  const base = (KITS[e.kit] ?? KITS.chip).kit, voices: Kit['voices'] = { ...base.voices }, mixed: Kit['mix'] = { ...base.mix };
  for (const k of VOICED) { const v = e.voices?.[k]; if (v) voices[k] = { ...(voices[k] ?? { wave: 'pulse', gain: 0.1 }), ...v }; }
  for (const b of BUSES) { const g = e.mix?.[b]; if (g !== undefined) { const m = mixed[b] ?? mix(0, 0, 0); mixed[b] = { ...m, gain: (m.gain ?? 1) * g }; } }
  return { ...base, voices, mix: mixed };
}
export const songOf = (id: string, e: SongEntry): Song => ({ name: id, bpm: e.bpm, scale: scaleOf(e.key), intro: e.intro, loop: e.loop });

// ---------- Descriptores ----------

export const BASS_STYLES = [
  opt('none', 'Sin bajo', 'No bass'), opt('pedal', 'Nota larga', 'Long note'), opt('half', 'Tranquilo', 'Relaxed'), opt('drive', 'Corcheas', 'Eighths'), opt('gallop', 'Galope', 'Gallop'), opt('stabs', 'Con los golpes', 'With the stabs'),
] as const satisfies readonly (Option & { value: BassStyle })[];
export const DRUM_STYLES = [
  opt('none', 'Sin batería', 'No drums'), opt('half', 'Tranquila', 'Relaxed'), opt('drive', 'Marcada', 'Steady'), opt('double', 'Rápida', 'Fast'), opt('gallop', 'Galope', 'Gallop'), opt('build', 'En subida', 'Building up'), opt('intro', 'Timbales', 'Timpani'), opt('roll', 'Redoble', 'Roll'), opt('stabs', 'Con los golpes', 'With the stabs'),
] as const satisfies readonly (Option & { value: DrumStyle })[];
/** Que no falte ningún estilo del motor: si suma uno, esto no compila. */
type Missing<All extends string, List extends readonly { value: string }[]> = Exclude<All, List[number]['value']>;
export const allStyles: [Missing<BassStyle, typeof BASS_STYLES>, Missing<DrumStyle, typeof DRUM_STYLES>] extends [never, never] ? true : never = true;

export const SECTION_FIELDS = {
  bars: f.int(l('Compases', 'Bars'), 4, { min: 1, max: 32 }),
  bass: f.choice(l('Bajo', 'Bass'), BASS_STYLES), drums: f.choice(l('Batería', 'Drums'), DRUM_STYLES),
  chords: f.internal(['C']), lead: f.internal(), stabs: f.internal(),
  arp: f.bool(l('Arpegio', 'Arpeggio'), false, { optional: true }), pad: f.bool(l('Pad', 'Pad'), false, { optional: true }), choir: f.bool(l('Coro', 'Choir'), false, { optional: true }),
  lead2: f.choice(l('Segunda voz', 'Second voice'), [opt('third', 'Una tercera abajo', 'A third below'), opt('octave', 'Una octava abajo', 'An octave below')], { optional: true, placeholder: l('Ninguna', 'None') }),
  transpose: f.int(l('Transponer', 'Transpose'), 0, { optional: true, advanced: true, min: -12, max: 12, help: l('En semitonos. Por ejemplo, puedes subir 2 en la última sección para darle más energía.', 'In semitones. For example, you can go up 2 in the last section to give it more energy.') }),
  leadBus: f.choice(l('Voz de la melodía', 'Melody voice'), [opt('alt', 'La otra voz', 'The other voice')], { optional: true, advanced: true, placeholder: l('La principal', 'The main one') }),
  fill: f.bool(l('Redoble al final', 'Fill at the end'), true, { optional: true, advanced: true }),
} as const satisfies FieldsOf<Section>;

const WAVES = [
  opt('pulse', 'Pulso', 'Pulse'), opt('saw', 'Sierra', 'Saw'), opt('tri', 'Triángulo', 'Triangle'), opt('sine', 'Seno', 'Sine'), opt('supersaw', 'Sierras anchas', 'Supersaw'), opt('choir', 'Coro', 'Choir'), opt('noise', 'Ruido', 'Noise'), opt('fm', 'Campana (FM)', 'Bell (FM)'),
] as const satisfies readonly (Option & { value: Wave })[];
const has = (...w: Wave[]) => (o: Record<string, unknown>) => w.includes(o.wave as Wave);
const sec = (es: string, en: string, init: number, max: number) => f.num(l(es, en), init, { optional: true, unit: 's', min: 0, max, step: 0.005 });
export const VOICE_FIELDS = {
  wave: f.choice(l('Onda', 'Wave'), WAVES), gain: f.num(l('Volumen', 'Volume'), 0.15, { min: 0, max: 1, step: 0.01 }),
  a: sec('Ataque', 'Attack', 0.004, 2), d: sec('Caída', 'Decay', 0.08, 2), s: f.num(l('Sostenido', 'Sustain'), 0.7, { optional: true, min: 0, max: 1, step: 0.05 }), r: sec('Cola', 'Release', 0.06, 3),
  duty: f.num(l('Ancho del pulso', 'Pulse width'), 0.5, { optional: true, min: 0.05, max: 0.95, step: 0.05, when: has('pulse') }),
  detune: f.num(l('Apertura', 'Spread'), 14, { optional: true, min: 0, max: 60, step: 1, when: has('supersaw', 'choir') }), unison: f.int(l('Voces a la vez', 'Stacked voices'), 5, { optional: true, min: 1, max: 9, when: has('supersaw', 'choir') }),
  ratio: f.num(l('Razón', 'Ratio'), 3.5, { optional: true, min: 0.25, max: 12, step: 0.25, when: has('fm') }), index: f.num(l('Brillo', 'Brightness'), 3, { optional: true, min: 0, max: 12, step: 0.1, when: has('fm') }), idecay: { ...sec('Caída del brillo', 'Brightness decay', 0.25, 2), when: has('fm') },
  cutoff: f.num(l('Filtro', 'Filter'), 2000, { optional: true, advanced: true, min: 40, max: 16000, step: 50 }), q: f.num(l('Resonancia', 'Resonance'), 0.8, { optional: true, advanced: true, min: 0.3, max: 12, step: 0.1 }),
  fenv: f.num(l('Barrido del filtro', 'Filter sweep'), 0, { optional: true, advanced: true, min: 0, max: 12000, step: 50 }), fdecay: { ...sec('Caída del barrido', 'Sweep decay', 0.1, 2), advanced: true },
  vib: f.object(l('Vibrato', 'Vibrato'), { rate: f.num(l('Velocidad', 'Rate'), 5.5, { min: 0, max: 12, step: 0.5 }), depth: f.num(l('Profundidad', 'Depth'), 0.2, { min: 0, max: 2, step: 0.05 }), delay: f.num(l('Retraso', 'Delay'), 0.2, { unit: 's', min: 0, max: 2, step: 0.05 }) }, { optional: true, advanced: true }),
  sub: f.num(l('Octava abajo', 'Octave below'), 0, { optional: true, advanced: true, min: 0, max: 1, step: 0.05 }),
  slide: f.num(l('Caída del tono', 'Pitch drop'), 0, { optional: true, advanced: true, min: 0, max: 48, step: 1 }), slideTime: { ...sec('Duración de la caída', 'Drop time', 0.05, 1), advanced: true },
} as const satisfies FieldsOf<Voice>;

export const SONG_FIELDS = {
  bpm: f.int(l('Tempo', 'Tempo'), 120, { min: 40, max: 240 }), key: f.internal('C major'), kit: f.choice(l('Timbres', 'Sounds'), KIT_OPTIONS),
  mix: f.internal(), voices: f.internal(), intro: f.internal([]), loop: f.internal([]), made: f.internal(),
} as const satisfies FieldsOf<SongEntry>;

// ---------- Cuentas ----------

/** Dónde empieza y termina el bucle, en segundos: lo mismo que devuelve el motor al dibujarla. */
export function loopPoints(e: Pick<SongEntry, 'bpm' | 'intro' | 'loop'>): { loopStart: number; loopEnd: number } {
  const bar = (60 / e.bpm / 4) * STEPS, bars = (s: readonly Section[]) => s.reduce((a, x) => a + x.bars, 0);
  return { loopStart: bars(e.intro) * bar, loopEnd: (bars(e.intro) + bars(e.loop)) * bar };
}
/** Huella de lo que suena. Cambiar de computador no la cambia. */
export function songHash(e: SongEntry): string {
  const { made: _, ...rest } = e, text = JSON.stringify(rest, (_k, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
  let a = 0x811c9dc5, b = 0x1505;
  for (let i = 0; i < text.length; i++) { a = Math.imul(a ^ text.charCodeAt(i), 0x01000193); b = Math.imul(b, 33) ^ text.charCodeAt(i); }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
export const isStale = (e: SongEntry): boolean => e.made !== songHash(e);

/** Por qué no se puede dibujar una canción (el motor se detiene con un acorde o un compás mal escritos). */
export interface SongError { part: 'intro' | 'loop'; section: number; what: 'chord' | 'bar' | 'empty'; text: string }
export function songErrors(e: SongEntry): SongError[] {
  const out: SongError[] = [];
  for (const part of ['intro', 'loop'] as const) (e[part] ?? []).forEach((s, section) => {
    if (!s.chords.length || !(s.bars > 0)) out.push({ part, section, what: 'empty', text: '' });
    for (const c of s.chords) if (!CHORD.test(c)) out.push({ part, section, what: 'chord', text: c });
    for (const b of s.lead ?? []) if (!barOk(b)) out.push({ part, section, what: 'bar', text: b });
  });
  if (!e.loop?.length) out.push({ part: 'loop', section: 0, what: 'empty', text: '' });
  return out;
}

// ---------- Plantillas ----------

const S = (bars: number, chords: string, bass: BassStyle, drums: DrumStyle, o: Partial<Section> = {}): Section => ({ bars, chords: chords.split(' '), bass, drums, ...o });
export interface SongTemplate { id: string; label: L; song: SongEntry }
/** Cada una es una canción corta y entera, para cambiarle lo que haga falta. */
export const SONG_TEMPLATES: readonly SongTemplate[] = [
  { id: 'town', label: l('Pueblo', 'Town'), song: { bpm: 96, key: 'F major', kit: 'soft', intro: [], loop: [
    S(4, 'F Dm A# C', 'half', 'none', { arp: true, pad: true, lead: ['A4 - - - C5 - - - F5 - - - E5 - C5 -', 'D5 - - - - - A4 - F4 - - - A4 - - -', 'A#4 - - - D5 - - - F5 - - - D5 - A#4 -', 'C5 - - - - - - - G4 - - - . . . .'] }),
    S(4, 'F Am A# C', 'half', 'half', { arp: true, pad: true, lead: ['A4 - - - C5 - - - F5 - - - G5 - F5 -', 'E5 - - - C5 - - - A4 - - - - - - -', 'D5 - C5 - A#4 - - - G4 - - - A#4 - - -', 'A4 - G4 - E4 - G4 - F4 - - - . . . .'] }),
  ] } },
  { id: 'field', label: l('Viaje', 'Travel'), song: { bpm: 126, key: 'D major', kit: 'chip', intro: [S(2, 'D A', 'pedal', 'intro', { arp: true })], loop: [
    S(4, 'D A Bm G', 'drive', 'drive', { arp: true, lead: ['F#5 - - D5 - - A4 - D5 - E5 - F#5 - - -', 'E5 - - C#5 - - A4 - E5 - - - . . . .', 'D5 - - B4 - - F#4 - B4 - C#5 - D5 - - -', 'B4 - - - G4 - B4 - D5 - - - C#5 - - -'] }),
    S(4, 'D A G A', 'drive', 'drive', { arp: true, lead2: 'third', lead: ['A5 - - F#5 - - D5 - F#5 - G5 - A5 - - -', 'G5 - F#5 - E5 - - - C#5 - - - E5 - - -', 'D5 - - - B4 - D5 - G5 - - - F#5 - - -', 'E5 - - - - - C#5 - D5 - - - . . . .'] }),
  ] } },
  { id: 'battle', label: l('Combate', 'Battle'), song: { bpm: 152, key: 'A minor', kit: 'rock', intro: [S(2, 'Am E', 'stabs', 'stabs', { stabs: 'x..x..x.x..x..x.' })], loop: [
    S(4, 'Am F G E', 'drive', 'drive', { arp: true, lead: ['A4 - - C5 - - E5 - D5 - C5 - D5 - E5 -', 'F5 - - E5 - - C5 - A4 - - - C5 - - -', 'D5 - - B4 - - G4 - B4 - D5 - G5 - - -', 'E5 - - - G#4 - B4 - E5 - - - . . . .'] }),
    S(4, 'Am C G F', 'gallop', 'double', { pad: true, lead2: 'third', lead: ['E5 - A5 - G5 - E5 - C5 - E5 - G5 - - -', 'G5 - - - E5 - C5 - G4 - C5 - E5 - - -', 'D5 - G5 - F5 - D5 - B4 - D5 - F5 - - -', 'E5 - - - F5 - - - A5 - - - G#5 - - -'] }),
  ] } },
  { id: 'boss', label: l('Jefe', 'Boss'), song: { bpm: 164, key: 'D minor', kit: 'epic', intro: [S(4, 'Dm', 'pedal', 'intro', { choir: true })], loop: [
    S(4, 'Dm A# Gm A', 'gallop', 'gallop', { choir: true, stabs: 'x.....x...x.....', lead: ['D5 - - - - - F5 - E5 - - - D5 - - -', 'A#4 - - - D5 - - - F5 - - - G5 - - -', 'A#5 - - - A5 - G5 - F5 - - - G5 - - -', 'A5 - - - - - - - E5 - - - C#5 - - -'] }),
    S(4, 'Dm C A# A', 'drive', 'double', { choir: true, pad: true, lead2: 'octave', lead: ['A5 - - F5 - - D5 - F5 - - - A5 - - -', 'G5 - - E5 - - C5 - E5 - - - G5 - - -', 'F5 - - D5 - - A#4 - D5 - - - F5 - - -', 'E5 - - - C#5 - - - A4 - C#5 - E5 - G5 -'] }),
  ] } },
  { id: 'night', label: l('Noche', 'Night'), song: { bpm: 78, key: 'E minor', kit: 'lofi', intro: [], loop: [
    S(4, 'Em C Am7 D7', 'half', 'half', { pad: true, arp: true, lead: ['. . . . B4 - - - G4 - - - - - F#4 -', 'E4 - - - - - - - G4 - - - B4 - - -', '. . . . C5 - - - A4 - - - - - G4 -', 'F#4 - - - - - - - A4 - - - . . . .'] }),
    S(4, 'Em C Am7 B7', 'half', 'half', { pad: true, lead: ['B4 - - - E5 - - - D5 - B4 - - - - -', 'G4 - - - C5 - - - B4 - G4 - - - - -', 'A4 - - - C5 - - - E5 - - - D5 - C5 -', 'B4 - - - - - - - - - - - . . . .'] }),
  ] } },
  { id: 'cave', label: l('Cueva', 'Cave'), song: { bpm: 88, key: 'C phrygian', kit: 'soft', intro: [], loop: [
    S(4, 'Cm C# Cm A#m', 'pedal', 'none', { choir: true, lead: ['C4 - - - - - - - G4 - - - F4 - - -', 'F4 - - - C#4 - - - - - - - . . . .', 'C4 - - - - - - - D#4 - - - G4 - - -', 'F4 - - - C#4 - - - A#3 - - - . . . .'] }),
    S(4, 'G#  C# Fm Cm'.replace(/ +/g, ' '), 'pedal', 'intro', { choir: true, arp: true }),
  ] } },
  { id: 'blank', label: l('En blanco', 'Blank'), song: { bpm: 120, key: 'C major', kit: 'chip', intro: [], loop: [S(4, 'C G Am F', 'drive', 'drive')] } },
];
/** Una sección nueva, con la misma armonía que la anterior. */
export const newSection = (key: string, like?: Section): Section => (like ? structuredClone(like) : S(4, [0, 4, 5, 3].map(i => chordsOf(key)[i]).join(' '), 'drive', 'drive'));

/** El archivo de una canción que se puede volver a escribir: el que hizo el compositor, si ninguna otra pista lo usa. `null`: hay que hacer uno nuevo. */
export function ownFile(a: Pick<AudioData, 'music' | 'songs'>, id: string): string | null {
  // En macOS y Windows, `Tema.ogg` y `tema.ogg` son el mismo archivo.
  const same = (s: string) => s.normalize('NFC').toLowerCase(), url = a.music[id]?.url;
  return a.songs[id]?.made && url && !Object.entries(a.music).some(([k, t]) => k !== id && same(t.url) === same(url)) ? url : null;
}
