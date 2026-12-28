// Fórmulas escritas por quien hace el juego (`24 + level * 18`): la curva de experiencia, el daño, las estadísticas de
// los enemigos, el movimiento de un dibujo. Un lenguaje chico con su propio lector: nada pasa por `eval`, así que la
// fórmula de un proyecto ajeno no puede correr código y funciona con la política de seguridad de la app de escritorio.
//
// Números, variables, + - * / % ^, comparaciones, `and`, `or`, `not`, `a ? b : c` y las funciones de `FUNCTIONS`. Lo
// verdadero vale 1 y lo falso 0. Se compila una vez (`compile`) y se evalúa muchas.
import { clamp, easeOut, mix, noise, ramp, rand, TAU } from 'tenfold-engine/render/pixels';

export type Vars = Readonly<Record<string, number>>;
type Node = (v: Vars) => number;

const FUNCTIONS: Readonly<Record<string, { args: [min: number, max: number]; f: (...a: number[]) => number }>> = {
  min: { args: [1, 9], f: Math.min }, max: { args: [1, 9], f: Math.max },
  round: { args: [1, 1], f: Math.round }, floor: { args: [1, 1], f: Math.floor }, ceil: { args: [1, 1], f: Math.ceil },
  abs: { args: [1, 1], f: Math.abs }, sqrt: { args: [1, 1], f: Math.sqrt }, sign: { args: [1, 1], f: Math.sign },
  sin: { args: [1, 1], f: Math.sin }, cos: { args: [1, 1], f: Math.cos },
  pow: { args: [2, 2], f: Math.pow }, exp: { args: [1, 1], f: Math.exp }, log: { args: [1, 1], f: Math.log },
  if: { args: [3, 3], f: (c, a, b) => (c ? a : b) },
  // Las curvas y el azar fijo de los dibujos del motor (render/pixels). `clamp` con un argumento va de 0 a 1.
  clamp: { args: [1, 3], f: (v, a = 0, b = 1) => (a === 0 && b === 1 ? clamp(v) : Math.max(a, Math.min(b, v))) },
  mix: { args: [3, 3], f: mix }, ramp: { args: [3, 3], f: ramp }, easeOut: { args: [1, 1], f: easeOut },
  rand: { args: [1, 1], f: rand }, noise: { args: [2, 2], f: noise },
};
const CONSTANTS: Vars = { pi: Math.PI, tau: TAU, true: 1, false: 0 };
export const FUNCTION_NAMES: readonly string[] = Object.keys(FUNCTIONS);

/** Un error de lectura, con la posición (desde 0) donde se encontró. */
export class FormulaError extends Error {
  constructor(readonly code: 'unexpected' | 'end' | 'unknownVar' | 'unknownFunction' | 'args' | 'deep', readonly at: number, readonly token = '') {
    super(`${code}${token ? ` «${token}»` : ''} (${at})`);
    this.name = 'FormulaError';
  }
}

interface Token { t: 'num' | 'id' | 'op' | 'end'; s: string; at: number }

const OPS = ['<=', '>=', '==', '!=', '+', '-', '*', '/', '%', '^', '<', '>', '(', ')', ',', '?', ':'];

function tokens(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    if (/\s/.test(src[i])) { i++; continue; }
    const rest = src.slice(i);
    const num = /^(\d+\.?\d*|\.\d+)/.exec(rest);
    const id = /^[\p{L}_][\p{L}\p{N}_]*/u.exec(rest);
    const op = OPS.find(o => rest.startsWith(o));
    const [t, s] = num ? ['num', num[0]] as const : id ? ['id', id[0]] as const : op ? ['op', op] as const : [null, ''];
    if (!t) throw new FormulaError('unexpected', i, src[i]);
    out.push({ t, s, at: i });
    i += s.length;
  }
  out.push({ t: 'end', s: '', at: src.length });
  return out;
}

/** De menor a mayor prioridad. */
const LEVELS: string[][] = [['or'], ['and'], ['==', '!=', '<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];
const BINARY: Record<string, (a: number, b: number) => number> = {
  '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => (b ? a / b : 0), '%': (a, b) => (b ? a % b : 0),
  '==': (a, b) => +(a === b), '!=': (a, b) => +(a !== b), '<': (a, b) => +(a < b), '>': (a, b) => +(a > b),
  '<=': (a, b) => +(a <= b), '>=': (a, b) => +(a >= b), and: (a, b) => (a ? b : a), or: (a, b) => (a || b),
};
const MAX_DEPTH = 60;

/** Lee una fórmula. `vars` son las variables que existen; con una que no esté, falla (y dice dónde). */
export function compile(src: string, vars: readonly string[]): (v: Vars) => number {
  const list = tokens(src);
  let p = 0, depth = 0;
  const peek = () => list[p];
  const fail = (k: Token): never => { throw new FormulaError(k.t === 'end' ? 'end' : 'unexpected', k.at, k.s); };
  const eat = (s: string) => { if (peek().s === s && peek().t !== 'num') { p++; return true; } return false; };
  const need = (s: string) => { if (!eat(s)) fail(peek()); };

  const ternary = (): Node => {
    if (++depth > MAX_DEPTH) throw new FormulaError('deep', peek().at);
    const c = binary(0);
    let out = c;
    if (eat('?')) {
      const a = ternary();
      need(':');
      const b = ternary();
      out = v => (c(v) ? a(v) : b(v));
    }
    depth--;
    return out;
  };
  const binary = (level: number): Node => {
    if (level === LEVELS.length) return unary();
    let a = binary(level + 1);
    for (;;) {
      const op = LEVELS[level].find(o => eat(o));
      if (!op) return a;
      const l = a, r = binary(level + 1), f = BINARY[op];
      a = v => f(l(v), r(v));
    }
  };
  const unary = (): Node => {
    if (++depth > MAX_DEPTH) throw new FormulaError('deep', peek().at);
    let out: Node;
    if (eat('-')) { const a = unary(); out = v => -a(v); }
    else if (eat('+')) out = unary();
    else if (eat('not')) { const a = unary(); out = v => +!a(v); }
    else out = power();
    depth--;
    return out;
  };
  const power = (): Node => {
    const a = atom();
    if (!eat('^')) return a;
    const b = unary();
    return v => a(v) ** b(v);
  };
  const atom = (): Node => {
    const k = peek();
    if (k.t === 'num') { p++; const n = Number(k.s); return () => n; }
    if (eat('(')) { const e = ternary(); need(')'); return e; }
    if (k.t !== 'id') return fail(k);
    p++;
    if (eat('(')) {
      const def = Object.hasOwn(FUNCTIONS, k.s) ? FUNCTIONS[k.s] : undefined;
      if (!def) throw new FormulaError('unknownFunction', k.at, k.s);
      const args: Node[] = [];
      if (!eat(')')) { do args.push(ternary()); while (eat(',')); need(')'); }
      if (args.length < def.args[0] || args.length > def.args[1]) throw new FormulaError('args', k.at, k.s);
      const { f } = def;
      return v => f(...args.map(a => a(v)));
    }
    if (vars.includes(k.s)) { const name = k.s; return v => v[name] ?? 0; }
    if (Object.hasOwn(CONSTANTS, k.s)) { const n = CONSTANTS[k.s]; return () => n; }
    throw new FormulaError('unknownVar', k.at, k.s);
  };

  const root = ternary();
  if (peek().t !== 'end') fail(peek());
  // Un resultado que no es un número finito (0/0, un desborde) rompería el combate o la partida: vale 0.
  return v => { const n = root(v); return Number.isFinite(n) ? n : 0; };
}

/** Un número o una fórmula. */
export type Expr = number | string;

/** Como `compile`, pero también acepta un número, y con una fórmula mala usa `fallback` en vez de fallar. */
export function compileExpr(e: Expr | undefined, vars: readonly string[], fallback: number | ((v: Vars) => number) = 0): (v: Vars) => number {
  const other = typeof fallback === 'function' ? fallback : () => fallback;
  if (typeof e === 'number') return Number.isFinite(e) ? () => e : other;
  if (typeof e !== 'string' || !e.trim()) return other;
  try { return compile(e, vars); } catch { return other; }
}

/** El error de una fórmula, o null si está bien. */
export function checkFormula(e: Expr, vars: readonly string[]): FormulaError | null {
  if (typeof e === 'number') return null;
  try { compile(e, vars); return null; } catch (err) { return err instanceof FormulaError ? err : new FormulaError('unexpected', 0); }
}

// ---------- Textos con huecos ----------

/** `{nombre} se levanta.` con sus valores. Un hueco que no existe queda escrito tal cual (son también las marcas de botones). */
export function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (all, k: string) => (Object.hasOwn(values, k) ? String(values[k]) : all));
}
