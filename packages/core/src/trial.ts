// Combates de prueba: el mismo motor que usa el juego, sin pantalla y con el jugador automático. De aquí salen el simulador de
// balance del editor, las curvas de las fórmulas y lo que rinde cada habilidad. Sin Phaser ni DOM: corre en un worker.
import { autoAction, type AutoOptions } from 'tenfold-engine/battle/auto';
import { Battle, battleRules, makeEnemy, runBattle, seeded, type BattleCatalog, type Combatant } from 'tenfold-engine/battle/battle';
import { runGauntlet } from 'tenfold-engine/battle/gauntlet';
import type { ActorDef, Effect, EnemyDef, ItemDef, Stats } from 'tenfold-engine/battle/types';
import { RpgState } from 'tenfold-engine/rpg/state';
import { RULE_VARS, STAT_LABELS } from './descriptors/battle';
import { l, type L } from './fields';
import { checkFormula, compileExpr, type Expr } from './formula';
import type { Project } from './project';
import { buildCatalog, buildProgression, foeLabel, zoneLevel } from './runtime';
import type { Path } from './walk';

/** Con quién, contra qué y dónde se pelea. Lo entienden el simulador y el reproductor («Probar el combate»). */
export interface Trial {
  /** Grupos de enemigos. Más de uno se pelean seguidos, como en el comando de combates seguidos. */
  troops: string[];
  /** El equipo, en orden. Los que no caben a la vez esperan en la banca. `equipment`: lo que llevan (si falta, lo inicial). */
  party: { id: string; level: number; equipment?: Record<string, string> }[];
  items: Record<string, number>;
  /** El mapa donde ocurre: de ahí salen el nivel de los enemigos y el fondo. */
  map: number;
}

/** Deja una partida como dice la prueba: su equipo, a su nivel, con lo que lleva puesto y la vida llena. */
export function setTrial(s: RpgState, p: Project, t: Trial) {
  const { slots } = s.progression;
  s.party = []; s.reserve = []; s.actors = {}; s.items = {};
  for (const m of t.party) {
    const def = p.data.actors[m.id];
    if (!def || s.hasActor(m.id)) continue;
    const st = s.progression.newActor(def, Math.min(s.progression.maxLevel, Math.max(1, Math.round(m.level)))), worn = m.equipment ?? def.equipment ?? {};
    s.actors[m.id] = st;
    s.join(m.id);
    for (const slot of slots) { delete (st as Record<string, unknown>)[slot]; if (worn[slot] && s.canEquip(m.id, slot, worn[slot])) (st as Record<string, unknown>)[slot] = worn[slot]; }
  }
  for (const [id, n] of Object.entries(t.items)) if (p.data.items[id] && n > 0) s.items[id] = Math.round(n);
  s.healAll();
}
class TrialState extends RpgState {
  readonly progression;
  constructor(private readonly p: Project) { super(); this.progression = buildProgression(p); }
  // `PartyState` la consulta al sumar a alguien.
  override get maxActive() { return this.p.manifest.start.maxActive; }
  actorDef(id: string): ActorDef | undefined { return this.p.data.actors[id]; }
  itemDef(id: string): ItemDef { return this.p.data.items[id]; }
}

const avg = (list: readonly number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
export const partyLevel = (t: Trial): number => Math.max(1, Math.round(avg(t.party.map(m => m.level))));

const has = (list: readonly Effect[] | undefined, e: Effect['e']) => !!list?.some(x => x.e === e);
/** Qué objetos usa el jugador automático: los que reviven y los que curan a uno, del más fuerte al más débil. */
export function autoItems(p: Project): AutoOptions {
  const items = Object.values(p.data.items).filter(i => i.kind === 'item'), power = (i: ItemDef) => Math.max(0, ...(i.effects ?? []).map(e => (e.e === 'heal' ? (e.flat ?? 0) + (e.pct ?? 0) * 1000 + (e.power ?? 0) * 10 : 0)));
  return {
    revive: items.filter(i => has(i.effects, 'revive')).map(i => i.id),
    heal: items.filter(i => has(i.effects, 'heal') && (i.target === 'ally' || i.target === 'allies')).sort((a, b) => power(b) - power(a)).map(i => i.id),
    avoid: (id, who) => { const s = p.data.items[id]?.special; return s?.who === 'target' && s.ids.includes(who.id) && !has(s.effects, 'heal'); },
  };
}

export interface MemberStats { /** Combates en que cayó al menos una vez. */ fell: number; /** Suma de la vida con que terminó (de 0 a 1), en los ganados. */ hp: number; damage: number; healed: number; taken: number; actions: Record<string, { uses: number; damage: number; healed: number }> }
/** Lo que pasó en muchos combates. Todo son sumas: se divide por `fights` o por `wins` al mostrarlo. */
export interface TrialResult {
  fights: number; wins: number;
  /** Llegaron al tope de rondas sin que nadie ganara. */
  stalled: number;
  /** Cuántos combates duraron cada cantidad de rondas. */
  rounds: Record<number, number>;
  /** Suma de la vida del equipo al ganar (de 0 a 1). */
  hp: number;
  members: Record<string, MemberStats>;
  items: Record<string, number>;
  exp: number; gold: number;
  /** Con varios grupos seguidos: en cuántas pruebas se llegó a vencer cada uno. */
  reached: number[];
}
export const emptyResult = (t: Trial): TrialResult => ({ fights: 0, wins: 0, stalled: 0, rounds: {}, hp: 0, members: Object.fromEntries(t.party.map(m => [m.id, { fell: 0, hp: 0, damage: 0, healed: 0, taken: 0, actions: {} }])), items: {}, exp: 0, gold: 0, reached: t.troops.map(() => 0) });

/** Un proyecto listo para pelear muchas veces. */
export class Arena {
  readonly catalog: BattleCatalog;
  private readonly state: TrialState;
  private readonly auto: AutoOptions;
  constructor(readonly project: Project) { this.catalog = buildCatalog(project); this.state = new TrialState(project); this.auto = autoItems(project); }

  /** El mismo combate que arma el reproductor (packages/player/src/flow.ts, `build`). */
  private build(troop: string, t: Trial, rng: () => number, ids?: string[], bench?: string[]): Battle {
    const { project: p, state: s, catalog } = this, level = zoneLevel(p, t.map, partyLevel(t)), members = p.data.troops[troop].members.map(m => m.enemy), name = (id: string) => p.data.actors[id].name;
    return new Battle({
      party: s.combatants(name, ids), enemies: members.map((id, i) => makeEnemy(id, level, i, foeLabel(members, i), 0, { catalog, rules: battleRules(catalog) })), zoneLevel: level,
      rng: seeded(Math.floor(rng() * 1e9)), items: s.items, canEscape: false, known: {}, catalog, ...(bench ? { bench: s.combatants(name, bench) } : {}),
    });
  }

  /** Pelea una vez y lo suma a `out`. */
  async fight(t: Trial, seed: number, out: TrialResult) {
    const { project: p, state: s } = this, rng = seeded(seed), fell = new Set<string>();
    setTrial(s, p, t);
    const before = { ...s.items };
    let rounds = 0, stalled = false;
    const run = async (b: Battle) => {
      let last: { who: string; action: string } | null = null;
      const act = (who: string, action: string) => { const m = out.members[who]; return m && (m.actions[action] ??= { uses: 0, damage: 0, healed: 0 }); };
      const r = await runBattle(b, {
        choose: async c => { const a = autoAction(c, b, this.auto); if (a.kind === 'guard') { const g = act(c.id, 'guard'); if (g) g.uses++; } return a; },
        show: async events => {
          for (const e of events) {
            if (e.t === 'use') { last = e.who.side === 'party' ? { who: e.who.id, action: e.skill ?? (e.item ? `item:${e.item}` : '') } : null; if (last?.action) { const a = act(last.who, last.action); if (a) a.uses++; } }
            else if (e.t === 'dmg') {
              if (e.target.side === 'party') { const m = out.members[e.target.id]; if (m) m.taken += e.n; }
              else if (e.source?.side === 'party') { const m = out.members[e.source.id]; if (m) m.damage += e.n; const a = last?.who === e.source.id ? act(last.who, last.action) : undefined; if (a) a.damage += e.n; }
            } else if (e.t === 'heal' && last && e.target.side === 'party') { const m = out.members[last.who], a = act(last.who, last.action); if (m) m.healed += e.n; if (a) a.healed += e.n; }
            else if (e.t === 'ko' && e.target.side === 'party') fell.add(e.target.id);
          }
        },
      });
      rounds += Math.min(b.round, b.rules.maxRounds);
      if (r === 'lose' && b.living('party').length) stalled = true;
      if (r === 'win') { const got = b.rewards(); out.exp += got.exp; out.gold += got.gold; }
      return r;
    };
    const known = t.troops.filter(id => p.data.troops[id]?.members.length);
    let won = known.length > 0 && s.party.length > 0, end: Combatant[] = [];
    if (won && known.length === 1) {
      const b = this.build(known[0], t, rng);
      won = await run(b) === 'win'; end = b.party;
      if (won) out.reached[0]++;
    } else if (won) {
      const fights = known.map(troop => ({ troop, boss: p.data.troops[troop].members.some(m => p.data.enemies[m.enemy]?.boss) }));
      const r = await runGauntlet(fights, [...s.party, ...s.reserve], {
        build: (f, party, bench) => this.build(f.troop, t, rng, party, bench),
        fight: async b => { const res = await run(b); end = [...b.party, ...b.out]; return res; }, sync: b => { s.syncFrom(b); }, heal: () => { s.healAll(); },
      }, { active: s.maxActive });
      won = r.won;
      for (let i = 0; i < r.reached; i++) out.reached[i]++;
    }
    out.fights++;
    if (stalled) out.stalled++;
    out.rounds[rounds] = (out.rounds[rounds] ?? 0) + 1;
    for (const id of fell) if (out.members[id]) out.members[id].fell++;
    for (const [id, n] of Object.entries(before)) { const used = n - (s.items[id] ?? 0); if (used > 0) out.items[id] = (out.items[id] ?? 0) + used; }
    if (!won) return;
    out.wins++;
    out.hp += avg(end.map(c => c.hp / Math.max(1, c.stats.hp)));
    for (const c of end) if (out.members[c.id]) out.members[c.id].hp += c.hp / Math.max(1, c.stats.hp);
  }
}

/** Pelea `n` veces. La misma prueba con la misma semilla da siempre lo mismo. */
export async function runTrial(p: Project, t: Trial, n: number, seed = 1): Promise<TrialResult> {
  const arena = new Arena(p), out = emptyResult(t);
  for (let i = 0; i < n; i++) await arena.fight(t, seed + i, out);
  return out;
}
/** La misma prueba con todo el equipo a otro nivel. */
export const atLevel = (t: Trial, level: number): Trial => ({ ...t, party: t.party.map(m => ({ ...m, level })) });
/** Los niveles que conviene comparar: unos pocos alrededor del que se prueba. */
export function levelsAround(level: number, max: number, many = 9): number[] {
  const from = Math.max(1, Math.min(level - Math.floor(many / 2), max - many + 1));
  return Array.from({ length: Math.min(many, max) }, (_, i) => from + i);
}
/** El mapa donde sale un grupo al azar o en un evento; si no sale en ninguno, el del comienzo. */
export function homeOfTroop(p: Project, troop: string): number {
  const found = Object.values(p.maps).find(m => m.meta.encounters.some(e => e.troop === troop)) ?? Object.values(p.maps).find(m => JSON.stringify(m.events).includes(`"troop":${JSON.stringify(troop)}`));
  return found?.meta.id ?? p.manifest.start.map;
}

// Con qué se prueba un combate si nadie lo dice: el equipo del comienzo, al nivel que toca, en el mapa donde sale el grupo.
/** El nivel que pide un grupo: el de sus jefes, o el de los enemigos de su mapa. */
export function levelFor(p: Project, troops: readonly string[], map: number): number {
  const bosses = troops.flatMap(id => p.data.troops[id]?.members ?? []).map(m => p.data.enemies[m.enemy]).filter(e => !!e?.boss).map(e => e.level);
  return Math.min(p.data.progression.maxLevel, Math.max(1, ...bosses, bosses.length ? 1 : Math.round(zoneLevel(p, map, 1))));
}
export function defaultTrial(p: Project, troops: string[]): Trial {
  const map = homeOfTroop(p, troops[0] ?? ''), level = levelFor(p, troops, map), start = p.manifest.start.party.filter(id => p.data.actors[id]), party = start.length ? start : Object.keys(p.data.actors).slice(0, 1);
  return { troops, map, items: { ...p.manifest.start.items }, party: party.map(id => ({ id, level })) };
}

const VERDICTS = { easy: l('Fácil', 'Easy'), fair: l('Moderado', 'Moderate'), tight: l('Exigente', 'Demanding'), hard: l('Difícil', 'Hard'), wall: l('Casi imposible', 'Nearly impossible') } as const;
/** El resultado en una palabra. */
export function verdict(r: TrialResult): L {
  const win = r.wins / Math.max(1, r.fights), hp = r.hp / Math.max(1, r.wins);
  return win < 0.3 ? VERDICTS.wall : win < 0.6 ? VERDICTS.hard : win < 0.9 ? VERDICTS.tight : win >= 0.99 && hp >= 0.6 ? VERDICTS.easy : VERDICTS.fair;
}

// ---------- Curvas ----------

export interface Curve { points: [x: number, y: number][]; /** Qué se mide y a lo largo de qué. */ y: L; x: L; note?: L }
const LEVEL = l('Nivel', 'Level'), MANY = 99;
const levels = (max: number): number[] => { const step = Math.max(1, Math.ceil(max / MANY)), out: number[] = []; for (let n = 1; n < max; n += step) out.push(n); return [...out, Math.max(1, max)]; };
const curve = (xs: readonly number[], f: (x: number) => number): Curve['points'] => xs.map(x => [x, f(x)] as [number, number]).filter(q => Number.isFinite(q[1]));

/** Lo que da una fórmula del proyecto a lo largo de los niveles, o `null` si no es de las que se pueden dibujar. */
export function curveOf(p: Project, path: Path, expr: Expr): Curve | null {
  const g = p.data.progression, key = path.slice(1).join('/'), all = levels(g.maxLevel), draw = (vars: readonly string[]) => (checkFormula(expr, vars) ? null : compileExpr(expr, vars));
  if (path[0] !== 'data') return null;
  if (key === 'progression/expToNext') { const f = draw(['level']); return f && { x: LEVEL, y: l('Experiencia', 'Experience'), points: curve(levels(Math.max(1, g.maxLevel - 1)), level => Math.max(1, Math.round(f({ level })))) }; }
  if (key === 'progression/enemyExp' || key === 'progression/enemyGold') {
    const f = draw(['level', 'rank']);
    return f && { x: LEVEL, y: key.endsWith('Exp') ? l('Experiencia', 'Experience') : l('Dinero', 'Money'), note: l('Para un enemigo común.', 'For a common enemy.'), points: curve(all, level => Math.max(0, Math.round(f({ level, rank: 0 })))) };
  }
  if (key === 'progression/zoneLevel') { const f = draw(['level', 'map']); return f && { x: l('Nivel del equipo', 'Party level'), y: l('Nivel de los enemigos', 'Enemy level'), points: curve(all, level => Math.max(1, Math.round(f({ level, map: p.manifest.start.map })))) }; }
  if (path[1] === 'progression' && path[2] === 'enemyStats') { const f = draw(['level']), k = path[3] as keyof Stats; return f && STAT_LABELS[k] ? { x: LEVEL, y: STAT_LABELS[k], points: curve(all, level => Math.round(f({ level }))) } : null; }
  if (key === 'rules/shieldOf') { const f = draw(RULE_VARS.shieldOf); return f && { x: LEVEL, y: l('Escudo', 'Shield'), note: l('Para un enemigo común con una debilidad.', 'For a common enemy with one weakness.'), points: curve(all, level => Math.max(1, Math.round(f({ level, rank: 0, weak: 1 })))) }; }
  if (key === 'rules/damageBase') {
    const f = draw(RULE_VARS.damageBase), who = p.data.actors[p.manifest.start.party[0]] ?? Object.values(p.data.actors)[0], def = compileExpr(g.enemyStats.def, ['level']);
    if (!f || !who) return null;
    const s = buildProgression(p);
    return { x: LEVEL, y: l('Daño', 'Damage'), note: l(`Un golpe de potencia 1 de ${who.name}, sin equipo, a un enemigo del mismo nivel.`, `A power 1 hit from ${who.name}, without equipment, on an enemy of the same level.`), points: curve(all, level => Math.round(f({ power: 1, atk: s.statsOf(who, { level }).atk, def: Math.round(def({ level })) }))) };
  }
  return null;
}
/** Una estadística de un personaje a cada nivel, sin equipo. */
export function growthCurve(p: Project, actor: string, stat: keyof Stats): Curve['points'] {
  const s = buildProgression(p), def = p.data.actors[actor];
  return def ? curve(levels(p.data.progression.maxLevel), level => s.statsOf(def, { level })[stat]) : [];
}
/** Estadísticas de un personaje a un nivel con su equipo inicial. */
export function actorStats(p: Project, id: string, level: number): Stats {
  const def = p.data.actors[id], worn = Object.fromEntries(Object.entries(def.equipment ?? {}).filter(([, item]) => p.data.items[item]));
  return buildProgression(p).statsOf(def, { ...worn, level } as { level: number });
}
/** Un enemigo ya armado, con el nivel que tendría en una zona. */
export function enemyAt(p: Project, id: string, zone: number): { level: number; stats: Stats; shield: number; exp: number; gold: number } {
  const catalog = buildCatalog(p), c = makeEnemy(id, zone, 0, '', 0, { catalog, rules: battleRules(catalog) });
  return { level: c.level, stats: c.stats, shield: c.shieldMax ?? 0, exp: catalog.enemyExp(c.enemy!, c.level), gold: catalog.enemyGold(c.enemy!, c.level) };
}

const DUMMY = '__dummy';
/** Cuánto daño hace o cuánto cura una habilidad a cada nivel, en manos de `who`, contra un enemigo de su nivel y sin suerte. */
export function skillCurve(p: Project, skill: string, who: string): Curve | null {
  const s = p.data.skills[skill], def = p.data.actors[who];
  if (!s || !def) return null;
  const hits = has(s.effects, 'dmg'), heals = !hits && has(s.effects, 'heal');
  if (!hits && !heals) return null;
  const base = buildCatalog(p), dummy: EnemyDef = { id: DUMMY, name: '', level: 0, mult: {}, actions: [] };
  // Sin críticos y con el azar al medio: el golpe de siempre.
  const catalog: BattleCatalog = { ...base, enemies: { [DUMMY]: dummy }, rules: { ...base.rules, critChance: 0 } }, rules = battleRules(catalog), prog = buildProgression(p);
  const clean = { ...s, effects: s.effects.filter(e => e.e === (hits ? 'dmg' : 'heal')), itemCost: undefined, charge: undefined }, cat = { ...catalog, skills: { ...catalog.skills, [skill]: clean } };
  const amount = (level: number) => {
    const stats = prog.statsOf(def, { level }), foe = makeEnemy(DUMMY, level, 0, '', 0, { catalog: cat, rules });
    const me: Combatant = { key: 'p0', id: who, name: def.name, side: 'party', level, stats, hp: hits ? stats.hp : 1, mp: 1e6, skills: [skill], statuses: [], buffs: [], guard: false, taunt: 0, attackElement: def.attackElement };
    foe.stats = { ...foe.stats, hp: 1e9 }; foe.hp = 1e9; foe.shield = foe.shieldMax = 1e6;
    const b = new Battle({ party: [me], enemies: [foe], rng: () => 0.5, catalog: cat, canEscape: false });
    return b.perform(me, { kind: 'skill', skill, target: hits ? foe : me }).reduce((n, e) => n + (e.t === 'dmg' && e.target === foe ? e.n : !hits && e.t === 'heal' ? e.n : 0), 0);
  };
  return { x: LEVEL, y: hits ? l('Daño', 'Damage') : l('Vida que cura', 'HP healed'), note: l(`Usada por ${def.name}, sin equipo${hits ? ', contra un enemigo del mismo nivel' : ''}.`, `Used by ${def.name}, without equipment${hits ? ', on an enemy of the same level' : ''}.`), points: curve(levels(p.data.progression.maxLevel), amount) };
}
/** Quién aprende una habilidad y a qué nivel. */
export const learnersOf = (p: Project, skill: string): [actor: string, level: number][] => Object.values(p.data.actors).flatMap(a => a.learn.filter(x => x[1] === skill).slice(0, 1).map(x => [a.id, x[0]] as [string, number]));
