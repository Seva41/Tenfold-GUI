// Del proyecto a lo que el motor espera: las fórmulas pasan a funciones, las plantillas a textos y los registros al
// catálogo de combate. Sin Phaser: lo usan el reproductor, el simulador del editor y las pruebas.
import { rankOf, type BattleCatalog } from 'tenfold-engine/battle/battle';
import { DEFAULT_TEXT, EN_TEXT, type BattleRules, type BattleText, type StatusDef } from 'tenfold-engine/battle/rules';
import type { EnemyDef, Stats } from 'tenfold-engine/battle/types';
import { createProgression, type EquipSlot, type Progression } from 'tenfold-engine/rpg/progress';
import { EN, ES, type UiText, type UiTextPatch } from 'tenfold-engine/text/locale';
import { RULE_TEXT_HOLES, RULE_VARS, STAT_LABELS } from './descriptors/battle';
import { compileExpr, fill, type Expr } from './formula';
import type { Project } from './project';

const BASE_TEXT = { es: DEFAULT_TEXT, en: EN_TEXT };
const RANKS = { mini: 1, boss: 2, final: 3 } as const;
/** El rango como número, para las fórmulas: 0 común, 1 mini-jefe, 2 jefe, 3 jefe final. */
export const rankNumber = (def: EnemyDef): number => { const r = rankOf(def); return r ? RANKS[r] : 0; };
export const STATS = Object.keys(STAT_LABELS) as (keyof Stats)[];

/** Cambios de textos del combate escritos como plantillas. */
function battleText(text: Partial<Record<keyof BattleText, string>>): Partial<BattleText> {
  const out: Record<string, unknown> = {};
  for (const [k, template] of Object.entries(text) as [keyof BattleText, string][]) {
    const holes = RULE_TEXT_HOLES[k];
    if (template && holes) out[k] = holes.length ? (...a: unknown[]) => fill(template, Object.fromEntries(holes.map((h, i) => [h, String(a[i])]))) : template;
  }
  return out;
}

export function buildCatalog(p: Project): BattleCatalog {
  const { data } = p, g = data.progression;
  const stat = Object.fromEntries(STATS.map(k => [k, compileExpr(g.enemyStats[k], ['level'])])) as unknown as Record<keyof Stats, (v: { level: number }) => number>;
  const reward = (own: 'exp' | 'gold', e: Expr) => { const f = compileExpr(e, ['level', 'rank']); return (def: EnemyDef, level: number) => def[own] ?? Math.max(0, Math.round(f({ level, rank: rankNumber(def) }))); };
  const { text, damageBase, shieldOf, ...numbers } = data.rules;
  const rules: Partial<Omit<BattleRules, 'text'>> & { text?: Partial<BattleText> } = { ...numbers };
  // Los textos de fábrica del idioma del juego; `text` del proyecto manda.
  if (damageBase !== undefined) { const f = compileExpr(damageBase, RULE_VARS.damageBase); rules.damageBase = (power, atk, def) => f({ power, atk, def }); }
  if (shieldOf !== undefined) { const f = compileExpr(shieldOf, RULE_VARS.shieldOf); rules.shieldOf = (def, level) => Math.max(1, Math.round(f({ level, rank: rankNumber(def), weak: def.weak?.length ?? 0 }))); }
  rules.text = { ...BASE_TEXT[p.manifest.language], ...battleText(text ?? {}) };
  const statuses = Object.fromEntries(Object.entries(data.statuses).map(([id, { skip, color: _, ...s }]) => [id, { ...s, ...(skip ? { skip: (name: string) => fill(skip, { name }) } : {}) } satisfies StatusDef]));
  return {
    enemies: data.enemies, skills: data.skills, statuses, rules,
    item: id => data.items[id],
    enemyStats: (def, level) => Object.fromEntries(STATS.map(k => [k, Math.round(stat[k]({ level }) * (def.mult[k] ?? 1))])) as unknown as Stats,
    enemyExp: reward('exp', g.enemyExp), enemyGold: reward('gold', g.enemyGold),
  };
}

export function buildProgression(p: Project): Progression {
  const g = p.data.progression, next = compileExpr(g.expToNext, ['level']);
  return createProgression({
    maxLevel: g.maxLevel, bonus: id => p.data.items[id]?.bonus, slots: g.slots.map(s => s.id as EquipSlot),
    // Al menos 1: con 0, una fórmula mal escrita subiría de nivel sin fin.
    expToNext: level => Math.max(1, Math.round(next({ level }))),
  });
}

/** Nivel de los enemigos comunes en un mapa: el del mapa o la fórmula del juego. */
export function zoneLevel(p: Project, map: number, partyLevel: number): number {
  const own = p.maps[map]?.meta.level;
  return own ?? Math.max(1, Math.round(compileExpr(p.data.progression.zoneLevel, ['level', 'map'], 1)({ level: partyLevel, map })));
}

/** A, B… Z, AA, AB…: siempre hay una más. */
const letters = (n: number): string => (n < 26 ? '' : letters(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + n % 26);
/** Un combatiente repetido lleva una letra: «Slime A», «Slime B». */
export const foeLabel = (ids: readonly string[], i: number): string => (ids.filter(id => id === ids[i]).length > 1 ? ` ${letters(ids.slice(0, i).filter(id => id === ids[i]).length)}` : '');

// ---------- Textos del motor ----------

/** Un texto del motor como plantilla: sus valores quedan como `{0}`, `{1}`… */
export function textTemplate(v: unknown): string | null {
  if (typeof v === 'string') return v;
  if (typeof v !== 'function') return null;
  // Algunos textos hacen cuentas o eligen según el valor: esos solo se pueden cambiar enteros.
  try { const s = (v as (...a: unknown[]) => unknown)(...Array.from({ length: v.length }, (_, i) => `{${i}}`)); return typeof s === 'string' ? s : ''; } catch { return ''; }
}

/** Todos los textos del motor que se pueden cambiar, por su ruta (`shop.leave`). */
export function engineTexts(lang: 'es' | 'en'): Record<string, string> {
  const out: Record<string, string> = {};
  const go = (o: object, path: string) => { for (const [k, v] of Object.entries(o)) { const at = path ? `${path}.${k}` : k, t = textTemplate(v); if (t !== null) out[at] = t; else if (v && typeof v === 'object') go(v as object, at); } };
  // El sello del motor no sale en estos juegos: llevan su presentación, que no se cambia.
  const { splash: _, ...texts } = lang === 'es' ? ES : EN;
  go(texts, '');
  return out;
}

/** Los textos cambiados de un proyecto, como los pide `setLocale`. */
export function textPatch(p: Project): UiTextPatch {
  const base = (p.manifest.language === 'es' ? ES : EN) as unknown as Record<string, unknown>, out: Record<string, unknown> = {};
  for (const [path, template] of Object.entries(p.data.texts.ui)) {
    const keys = path.split('.');
    let from: unknown = base, to = out;
    for (const [i, k] of keys.entries()) {
      if (!from || typeof from !== 'object' || !Object.hasOwn(from, k)) break;
      const v: unknown = (from as Record<string, unknown>)[k];
      if (i < keys.length - 1) { to[k] ??= Array.isArray(v) ? [...v] : { ...(v as object) }; to = to[k] as Record<string, unknown>; } else to[k] = typeof v === 'function' ? (...a: unknown[]) => fill(template, Object.fromEntries(a.map((x, n) => [String(n), String(x)]))) : template;
      from = v;
    }
  }
  return out as UiTextPatch;
}
export type { UiText };
