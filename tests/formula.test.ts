import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES } from 'tenfold-engine/battle/rules';
import { checkFormula, compile, compileExpr, fill, FormulaError } from '../packages/core/src/formula';

const run = (s: string, v: Record<string, number> = {}) => compile(s, Object.keys(v))(v);

describe('fórmulas', () => {
  it('respeta la prioridad de las operaciones', () => {
    expect(run('1 + 2 * 3')).toBe(7);
    expect(run('(1 + 2) * 3')).toBe(9);
    expect(run('2 ^ 3 ^ 2')).toBe(512);
    expect(run('-2 ^ 2')).toBe(-4);
    expect(run('10 - 4 - 3')).toBe(3);
    expect(run('7 % 4 + 1')).toBe(4);
  });
  it('compara y elige', () => {
    expect(run('level >= 5 ? 10 : 1', { level: 5 })).toBe(10);
    expect(run('if(level < 8, 2, if(level < 18, 3, 4))', { level: 12 })).toBe(3);
    expect(run('level > 1 and not (level == 3)', { level: 3 })).toBe(0);
  });
  it('da lo mismo que la fórmula de daño del motor', () => {
    const f = compile('power * max(1, atk * 2 - def)', ['power', 'atk', 'def']);
    for (const [power, atk, def] of [[1, 12, 8], [0.7, 3, 40], [1.6, 25, 11]]) expect(f({ power, atk, def })).toBe(DEFAULT_RULES.damageBase(power, atk, def));
  });
  it('dice qué está mal y dónde', () => {
    const e = checkFormula('24 + nivl * 2', ['level']);
    expect(e).toBeInstanceOf(FormulaError);
    expect([e?.code, e?.at, e?.token]).toEqual(['unknownVar', 5, 'nivl']);
    expect(checkFormula('2 +', [])?.code).toBe('end');
    expect(checkFormula('2 $ 3', [])?.code).toBe('unexpected');
    expect(checkFormula('foo(2)', [])?.code).toBe('unknownFunction');
    expect(checkFormula('max()', [])?.code).toBe('args');
  });
  it('no alcanza nada de afuera ni se cuelga', () => {
    for (const s of ['constructor', 'constructor(1)', 'toString()', '__proto__', 'globalThis', 'a.b', 'a[0]', "'x'"]) expect(checkFormula(s, ['a'])).not.toBeNull();
    expect(checkFormula('('.repeat(5000) + '1' + ')'.repeat(5000), [])?.code).toBe('deep');
    expect(checkFormula('-'.repeat(5000) + '1', [])?.code).toBe('deep');
  });
  it('un resultado imposible vale 0 y una fórmula mala usa la de reserva', () => {
    expect(run('1 / 0')).toBe(0);
    expect(run('exp(9999)')).toBe(0);
    expect(compileExpr('1 +', [], 7)({})).toBe(7);
    expect(compileExpr(3, [])({})).toBe(3);
  });
  it('llena los huecos conocidos y deja las marcas de botones', () => {
    expect(fill('{name} usa {ok}', { name: 'Ana' })).toBe('Ana usa {ok}');
  });
});
