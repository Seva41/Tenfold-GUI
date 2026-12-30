// Con qué empieza cada dibujo y cada suceso de una cinemática, y algunos efectos ya armados con varios de ellos.
import { initFields, l, type Fields, type L } from './fields';
import type { Expr } from './formula';
import type { CutawayCue, CutawayEntry, CutawayShape, ShapeKind } from './project';
import { CUES, SHAPES } from './descriptors/system';

type RGB = [number, number, number];
const DUST: RGB[] = [[232, 220, 196], [204, 188, 160], [166, 148, 124]], STONE: RGB[] = [[190, 190, 200], [140, 140, 154], [96, 96, 112]], WARM: RGB = [255, 230, 150], WHITE: RGB = [255, 255, 255];
const COLORS: Readonly<Record<ShapeKind, RGB[]>> = { puff: DUST, rock: STONE, shockwave: DUST, pool: [WARM], glint: [WARM, WHITE], blob: [WARM], rect: [WARM], line: [WHITE], stamp: [] };
/** Una estrella chica, para cambiarla por el dibujo que se quiera. */
const STAR = (): NonNullable<CutawayShape['stamp']> => ({ rows: ['...a...', '...a...', '.aabaa.', 'aabbbaa', '.aabaa.', '...a...', '...a...'], pal: { a: [...WARM], b: [...WHITE] } });
export const NEW_STAMP = STAR;

const cents = (n: number) => Math.round(n * 100) / 100;
export function newShape(kind: ShapeKind, at: number, [x, y]: readonly [number, number], end: number): CutawayShape {
  const from = cents(Math.min(at, Math.max(0, end - 0.2))), to = cents(Math.max(from + 0.2, Math.min(end, from + 1)));
  const values = { ...initFields(SHAPES[kind].fields), x, y } as CutawayShape['values'];
  if (kind === 'line') Object.assign(values, { x2: x + 20, y2: y });
  if (kind === 'rect') Object.assign(values, { x: x - 5, y: y - 5 });
  return { kind, layer: kind === 'pool' || kind === 'shockwave' ? 'floor' : 'air', from, to, colors: COLORS[kind].map(c => [...c] as RGB), values, ...(kind === 'stamp' ? { stamp: STAR() } : {}) };
}
export const newCue = (what: CutawayCue['do'], at: number, who: readonly [number, number]): CutawayCue => {
  const init = initFields(CUES[what].fields);
  return { at: cents(at), do: what, ...init, ...('who' in CUES[what].fields ? { who: [...who] } : {}) } as unknown as CutawayCue;
};

type Kit = { label: L; icon: string; make: (at: number, x: number, y: number) => { shapes: CutawayShape[]; cues: CutawayCue[] } };
const EASE = '(1 - (1 - p) ^ 3)';
const piece = (kind: ShapeKind, layer: CutawayShape['layer'], from: number, secs: number, values: CutawayShape['values'], more: Partial<CutawayShape> = {}): CutawayShape => ({ kind, layer, from: cents(from), to: cents(from + secs), colors: COLORS[kind].map(c => [...c] as RGB), values, ...more });
/** Efectos ya armados: quedan como dibujos y sucesos sueltos, editables uno por uno. */
export const CUTAWAY_KITS = {
  blast: { label: l('Explosión de piedras', 'Rock explosion'), icon: 'zap', make: (at, x, y) => ({
    shapes: [
      piece('shockwave', 'floor', at, 1, { x, y, r: '90 * u', w: '9 * (1 - u)', alpha: '1 - u' }),
      piece('puff', 'air', at, 1.3, { x: `${x} + cos(rand(k) * tau) * mix(14, 40, rand(k + 30)) * ${EASE}`, y: `${y} + (sin(rand(k) * tau) * mix(14, 40, rand(k + 30)) * 0.6 - 10) * ${EASE}`, r: `6 + 9 * ${EASE}`, alpha: '1 - p' }, { count: 14 }),
      piece('rock', 'air', at, 1.6, { x: `${x} + (rand(k + 60) - 0.5) * 170 * u`, y: `${y} - (60 + 70 * rand(k + 80)) * u + 190 * u * u`, r: '2 + 2.5 * rand(k + 90)', rot: 'u * 8' }, { count: 9 }),
    ],
    cues: [{ at: cents(at), do: 'flash', ms: 120 }, { at: cents(at), do: 'jolt', ms: 500, strength: 0.005 }],
  }) },
  glow: { label: l('Luz que crece', 'Growing light'), icon: 'sun-dim', make: (at, x, y) => ({
    shapes: [piece('pool', 'floor', at, 1.5, { x, y, r: '6 + 34 * p', alpha: '0.7 * (1 - ramp(p, 0.8, 1))' }), piece('glint', 'air', at, 1.5, { x: `${x} + (rand(k) - 0.5) * 50`, y: `${y} - 40 * ((p + rand(k + 7)) % 1)`, r: '1 + 3 * rand(k + 3)' }, { count: 8 })], cues: [],
  }) },
  dust: { label: l('Nube de polvo', 'Dust cloud'), icon: 'cloud', make: (at, x, y) => ({ shapes: [piece('puff', 'air', at, 1.2, { x: `${x} + (rand(k) - 0.5) * 60 * ${EASE}`, y: `${y} - 14 * p * rand(k + 9)`, r: '5 + 8 * p', alpha: '0.8 * (1 - p)' }, { count: 10 })], cues: [] }) },
} as const satisfies Record<string, Kit>;
export type CutawayKitId = keyof typeof CUTAWAY_KITS;

/** Los segundos que hacen falta para verlo todo. */
export const cutawaySpan = (e: CutawayEntry): number => Math.max(0.5, e.end, ...e.shapes.map(s => s.to), ...e.cues.map(c => c.at));
/** Mueve a un punto un valor que puede ser una fórmula: cambia el número con que empieza (`328 + …`). `null`: no se puede. */
export function moveExpr(v: unknown, to: number): number | string | null {
  if (typeof v !== 'string' || v.trim() === '' || Number.isFinite(Number(v))) return to;
  const m = /^\s*-?\d+(?:\.\d+)?(?=\s*[+-])/.exec(v);
  return m ? `${to}${v.slice(m[0].length)}` : null;
}
/** Corre un valor `by` píxeles, también si es una fórmula: suma al número con que empieza o, si no se puede, al resultado. */
export function shiftExpr(v: Expr, by: number): Expr {
  if (typeof v === 'number') return v + by;
  if (!by) return v;
  if (!v.trim()) return by;
  const lead = leadOf(v), sum = lead === null ? 0 : Math.round((lead + by) * 1e4) / 1e4;
  // Dentro de una comparación, el primer número no es la posición.
  return lead !== null && !/[?<>=!]|\b(and|or)\b/.test(v) ? moveExpr(v, sum) ?? v : `(${v}) + ${by}`;
}
/** Corre una cinemática con su mapa, (dx, dy) casillas de `tile` píxeles: la cámara, los dibujos y a quién le pasa cada cosa. */
export function shiftCutaway(c: CutawayEntry, dx: number, dy: number, tile: number) {
  c.view = [c.view[0] + dx * tile, c.view[1] + dy * tile];
  for (const s of c.shapes) for (const [k, by] of [['x', dx], ['y', dy], ['x2', dx], ['y2', dy]] as const) {
    const field = (SHAPES[s.kind]?.fields as Fields | undefined)?.[k];
    if (field?.kind === 'formula' && by) s.values[k] = shiftExpr(s.values[k] ?? field.init ?? 0, by * tile);
  }
  for (const q of c.cues) if ('who' in q) q.who = [q.who[0] + dx, q.who[1] + dy];
}

/** Dónde está, si empieza con un número. */
export const leadOf = (v: unknown): number | null => { if (typeof v === 'number') return v; const m = typeof v === 'string' ? /^\s*(-?\d+(?:\.\d+)?)(?=\s*([+-]|$))/.exec(v) : null; return m ? Number(m[1]) : null; };
