// Habilidades, efectos, enemigos, objetos, personajes, estados y reglas del combate, descritos para el editor.
import type { Effect, EnemyAction, EnemyPhase, SkillDef } from 'tenfold-engine/battle/types';
import { DEFAULT_RULES, DEFAULT_TEXT, EN_TEXT, type BattleRules, type BattleText } from 'tenfold-engine/battle/rules';
import { f, l, type Field, type Fields, type FieldsOf, type L, type Option, type Variant } from '../fields';
import { FX_NAMES } from './screen';
import type { ActorEntry, ElementEntry, EnemyEntry, ItemEntry, StatusEntry, TroopEntry } from '../project';

const opt = (value: string | number, es: string, en: string): Option => ({ value, label: l(es, en) });

export const STAT_LABELS: Readonly<Record<'hp' | 'mp' | 'atk' | 'def' | 'mag' | 'res' | 'agi', L>> = {
  hp: l('Vida', 'HP'), mp: l('Magia', 'MP'), atk: l('Ataque', 'Attack'), def: l('Defensa', 'Defense'),
  mag: l('Poder mágico', 'Magic'), res: l('Resistencia', 'Resistance'), agi: l('Agilidad', 'Agility'),
};
const perStat = (make: (label: L, key: keyof typeof STAT_LABELS) => Field): Fields => Object.fromEntries(Object.entries(STAT_LABELS).map(([k, label]) => [k, make(label, k as keyof typeof STAT_LABELS)]));

export const TARGETS: readonly Option[] = [
  opt('enemy', 'Un enemigo', 'One enemy'), opt('enemies', 'Todos los enemigos', 'All enemies'), opt('ally', 'Un aliado', 'One ally'),
  opt('allies', 'Todos los aliados', 'All allies'), opt('self', 'Quien la usa', 'The user'), opt('fallen', 'Un aliado caído', 'A fallen ally'),
];
const BUFF_STATS = [opt('atk', 'Ataque', 'Attack'), opt('def', 'Defensa', 'Defense'), opt('mag', 'Poder mágico', 'Magic'), opt('res', 'Resistencia', 'Resistance'), opt('agi', 'Agilidad', 'Agility')];
const TURNS = { min: 1, max: 99 } as const;
type Of<K extends Effect['e']> = Extract<Effect, { e: K }>;

export const EFFECTS = {
  dmg: {
    label: l('Daño', 'Damage'), icon: 'sword', group: 'hit', summary: l('Daño ×{power} {element}', 'Damage ×{power} {element}'),
    fields: {
      stat: f.choice(l('Usa', 'Uses'), [opt('atk', 'Ataque (contra Defensa)', 'Attack (against Defense)'), opt('mag', 'Poder mágico (contra Resistencia)', 'Magic (against Resistance)')]),
      power: f.num(l('Potencia', 'Power'), 1, { min: 0, step: 0.05 }),
      element: f.ref(l('Elemento', 'Element'), 'element', { optional: true }),
      hits: f.int(l('Golpes', 'Hits'), 1, { optional: true, min: 1, max: 20 }),
      random: f.bool(l('Reparte los golpes al azar', 'Spread hits at random'), false, { optional: true, advanced: true }),
      pierce: f.bool(l('Ignora la defensa', 'Ignores defense'), false, { optional: true, advanced: true }),
      drain: f.pct(l('Absorción de vida', 'HP drain'), 0, { optional: true, advanced: true }),
      critBonus: f.pct(l('Crítico extra', 'Extra critical chance'), 0, { optional: true, advanced: true }),
    },
  },
  heal: {
    label: l('Curar', 'Heal'), icon: 'heart', group: 'help', summary: l('Curar {flat} {power} {pct}', 'Heal {flat} {power} {pct}'),
    fields: {
      flat: f.int(l('Cantidad fija', 'Fixed amount'), 0, { optional: true, min: 0 }),
      power: f.num(l('Potencia mágica', 'Magic power'), 0, { optional: true, min: 0, step: 0.05 }),
      pct: f.pct(l('Porcentaje de la vida máxima', 'Percentage of max HP'), 0, { optional: true }),
    },
  },
  mp: { label: l('Recuperar magia', 'Restore MP'), icon: 'droplet', group: 'help', summary: l('Magia +{flat}', 'MP +{flat}'), fields: { flat: f.int(l('Cantidad', 'Amount'), 10) } },
  status: {
    label: l('Aplicar un estado', 'Inflict a status'), icon: 'skull', group: 'state', summary: l('{id}: {chance}, {turns} turnos', '{id}: {chance}, {turns} turns'),
    fields: { id: f.ref(l('Estado', 'Status'), 'status'), chance: f.pct(l('Probabilidad', 'Chance'), 0.5), turns: f.int(l('Turnos', 'Turns'), 3, TURNS) },
  },
  buff: {
    label: l('Mejorar o empeorar', 'Buff or debuff'), icon: 'trending-up', group: 'state', summary: l('{stat} ×{mult}, {turns} turnos', '{stat} ×{mult}, {turns} turns'),
    fields: { stat: f.choice(l('Estadística', 'Stat'), BUFF_STATS), mult: f.num(l('Multiplica por', 'Multiplier'), 1.25, { min: 0.1, max: 4, step: 0.05, help: l('Un valor menor que 1 la reduce.', 'A value below 1 reduces the stat.') }), turns: f.int(l('Turnos', 'Turns'), 3, TURNS) },
  },
  cure: { label: l('Quitar los estados', 'Cure statuses'), icon: 'sparkles', group: 'help', summary: l('Quitar los estados', 'Cure statuses'), fields: {} },
  revive: { label: l('Revivir', 'Revive'), icon: 'sunrise', group: 'help', summary: l('Revivir con {pct}', 'Revive with {pct}'), fields: { pct: f.pct(l('Porcentaje de vida al revivir', 'Percentage of HP restored'), 0.5) } },
  taunt: { label: l('Atraer los ataques', 'Taunt'), icon: 'megaphone', group: 'state', summary: l('Atrae por {turns} turnos', 'Taunts for {turns} turns'), fields: { turns: f.int(l('Turnos', 'Turns'), 2, TURNS) } },
  steal: { label: l('Robar', 'Steal'), icon: 'hand', group: 'other', summary: l('Robar', 'Steal'), fields: {} },
  hurt: { label: l('Quitar un porcentaje de vida', 'Take a percentage of HP'), icon: 'heart-crack', group: 'hit', summary: l('Quita {pct} de la vida actual', 'Takes {pct} of current HP'), help: l('Nunca deja la vida en cero.', 'Never brings HP down to zero.'), fields: { pct: f.pct(l('Porcentaje de la vida actual', 'Percentage of current HP'), 0.25) } },
  scan: { label: l('Revelar debilidades', 'Reveal weaknesses'), icon: 'scan-search', group: 'other', summary: l('Revelar debilidades', 'Reveal weaknesses'), fields: {} },
  summon: { label: l('Llamar refuerzos', 'Call reinforcements'), icon: 'user-plus', group: 'other', summary: l('Llama a {ids}', 'Calls {ids}'), help: l('Solo lo pueden usar los enemigos.', 'Only enemies can use this.'), advanced: true, fields: { ids: f.refs(l('Enemigos', 'Enemies'), 'enemy') } },
  kill: { label: l('Derrota instantánea', 'Instant defeat'), icon: 'zap', group: 'hit', summary: l('Derrota instantánea (jefe final: {finalPct})', 'Instant defeat (final boss: {finalPct})'), advanced: true, fields: { finalPct: f.pct(l('Vida que pierde un jefe final', 'HP lost by a final boss'), 0.25) } },
} as const satisfies { readonly [K in Effect['e']]: Variant & { fields: FieldsOf<Of<K>, 'e'> } };

export const EFFECT_GROUPS = { hit: l('Golpes', 'Hits'), help: l('Ayuda', 'Support'), state: l('Estados y mejoras', 'Statuses and buffs'), other: l('Otros', 'Other') } as const;

export const SKILL_FIELDS = {
  id: f.internal(''),
  name: f.text(l('Nombre', 'Name')),
  desc: f.rich(l('Descripción', 'Description')),
  target: f.choice(l('Objetivo', 'Target'), TARGETS),
  mp: f.int(l('Costo de magia', 'MP cost'), 0, { min: 0 }),
  effects: f.is('effects', l('Efectos', 'Effects')),
  magic: f.bool(l('Es magia (la mudez la bloquea)', 'Is magic (silence blocks it)'), false, { optional: true }),
  breaks: f.int(l('Daño extra al escudo', 'Extra shield damage'), 0, { optional: true, min: 0, max: 20 }),
  charge: f.bool(l('Necesita un turno de carga', 'Takes a turn to charge'), false, { optional: true, advanced: true, help: l('Se anuncia en un turno y se ejecuta en el siguiente. Se puede interrumpir.', 'It’s announced on one turn and goes off on the next. It can be interrupted.') }),
  itemCost: f.ref(l('Consume un objeto', 'Consumes an item'), 'item', { optional: true, advanced: true }),
  fx: f.text(l('Efecto visual', 'Visual effect'), { optional: true, advanced: true, placeholder: l('Según el elemento', 'Based on element'), suggest: FX_NAMES }),
} as const satisfies FieldsOf<SkillDef>;

const ACTION_FIELDS = {
  skill: f.ref(l('Habilidad', 'Skill'), 'skill', { init: 'attack' }),
  weight: f.num(l('Peso', 'Weight'), 1, { min: 0 }),
  hpBelow: f.pct(l('Solo con la vida por debajo de', 'Only when HP is below'), 0.5, { optional: true, advanced: true, placeholder: l('Siempre', 'Always') }),
  charge: f.bool(l('Ataque cargado', 'Charged attack'), false, { optional: true, advanced: true }),
} as const satisfies FieldsOf<EnemyAction>;

const PHASE_FIELDS = {
  below: f.pct(l('Empieza con la vida por debajo de', 'Starts when HP is below'), 0.5),
  say: f.rich(l('Diálogo', 'Dialogue')),
  actions: f.list(l('Acciones nuevas', 'New actions'), ACTION_FIELDS, { optional: true }),
  actionsPerTurn: f.int(l('Acciones por turno', 'Actions per turn'), 2, { optional: true, min: 1, max: 5, placeholder: l('Sin cambios', 'No change') }),
  summon: f.refs(l('Refuerzos', 'Reinforcements'), 'enemy', { optional: true }),
  buffs: f.list(l('Mejoras', 'Buffs'), { stat: f.choice(l('Estadística', 'Stat'), BUFF_STATS), mult: f.num(l('Multiplica por', 'Multiplier'), 1.25, { step: 0.05, min: 0.1, max: 4 }) }, { optional: true }),
  shield: f.int(l('Escudo nuevo', 'New shield'), 5, { optional: true, min: 1, placeholder: l('Sin cambios', 'No change') }),
  weak: f.refs(l('Debilidades nuevas', 'New weaknesses'), 'element', { optional: true, advanced: true }),
  resist: f.refs(l('Resistencias nuevas', 'New resistances'), 'element', { optional: true, advanced: true }),
} as const satisfies FieldsOf<EnemyPhase>;

/** Una imagen o una parte de ella (con sus cuadros, si se anima). */
export const IMAGE_FIELDS: Fields = {
  image: f.ref(l('Imagen', 'Image'), 'image'),
  x: f.int(l('Desde x', 'From x'), 0, { optional: true, unit: 'px', min: 0 }), y: f.int(l('Desde y', 'From y'), 0, { optional: true, unit: 'px', min: 0 }),
  w: f.int(l('Ancho', 'Width'), 32, { optional: true, unit: 'px', min: 1 }), h: f.int(l('Alto', 'Height'), 32, { optional: true, unit: 'px', min: 1 }),
  frames: f.int(l('Cuadros', 'Frames'), 1, { optional: true, min: 1, advanced: true }), fps: f.num(l('Cuadros por segundo', 'Frames per second'), 6, { optional: true, min: 0.1, advanced: true }),
  scale: f.num(l('Escala', 'Scale'), 1, { optional: true, min: 0.1, step: 0.5, advanced: true }),
};

export const ENEMY_FIELDS = {
  id: f.internal(''),
  name: f.text(l('Nombre', 'Name')),
  art: f.object(l('Dibujo', 'Art'), IMAGE_FIELDS, { optional: true }),
  level: f.int(l('Nivel', 'Level'), 0, { help: l('En un jefe, es su nivel. En los demás, se suma al nivel de la zona.', 'For a boss, this is its level. For other enemies, it’s added to the zone’s level.') }),
  mult: f.object(l('Multiplicadores de estadísticas', 'Stat multipliers'), perStat(label => f.num(label, 1, { optional: true, min: 0, step: 0.05 }))),
  weak: f.refs(l('Debilidades', 'Weaknesses'), 'element', { optional: true }),
  resist: f.refs(l('Resistencias', 'Resistances'), 'element', { optional: true }),
  immune: f.refs(l('Inmune a', 'Immune to'), 'status', { optional: true }),
  actions: f.list(l('Acciones', 'Actions'), ACTION_FIELDS, { init: [{ skill: 'attack', weight: 1 }], help: l('Se elige una al azar entre las disponibles. Con el doble de peso, sale el doble de veces.', 'One of the available actions is chosen at random. Twice the weight makes it twice as likely.') }),
  actionsPerTurn: f.int(l('Acciones por turno', 'Actions per turn'), 1, { optional: true, min: 1, max: 5, advanced: true }),
  boss: f.bool(l('Es un jefe', 'Is a boss'), false, { optional: true, help: l('Tiene su propio nivel y no se puede huir del combate.', 'It has its own level, and the party can’t escape.') }),
  rank: f.choice(l('Rango', 'Rank'), [opt('mini', 'Mini-jefe', 'Mini-boss'), opt('boss', 'Jefe', 'Boss'), opt('final', 'Jefe final', 'Final boss')], { optional: true, placeholder: l('Jefe', 'Boss'), when: o => !!o.boss }),
  title: f.text(l('Epíteto', 'Epithet'), { optional: true, when: o => !!o.boss }),
  phases: f.list(l('Fases', 'Phases'), PHASE_FIELDS, { optional: true, when: o => !!o.boss }),
  shield: f.int(l('Escudo', 'Shield'), 3, { optional: true, min: 1, advanced: true, placeholder: l('Según rango y nivel', 'Based on rank and level') }),
  drop: f.object(l('Botín', 'Drop'), { item: f.ref(l('Objeto', 'Item'), 'item'), chance: f.pct(l('Probabilidad', 'Chance'), 0.25) }, { optional: true }),
  exp: f.int(l('Experiencia', 'Experience'), 10, { optional: true, min: 0, advanced: true, placeholder: l('Según su nivel', 'Based on level') }),
  gold: f.int(l('Dinero', 'Money'), 10, { optional: true, min: 0, advanced: true, placeholder: l('Según su nivel', 'Based on level') }),
} as const satisfies FieldsOf<EnemyEntry>;

export const ITEM_KINDS: readonly Option[] = [opt('item', 'Consumible', 'Consumable'), opt('weapon', 'Arma', 'Weapon'), opt('armor', 'Armadura', 'Armor'), opt('accessory', 'Accesorio', 'Accessory'), opt('key', 'Objeto clave', 'Key item')];
const wearable = (o: Record<string, unknown>) => o.kind !== 'item' && o.kind !== 'key';
const usable = (o: Record<string, unknown>) => o.kind === 'item';
export const ITEM_FIELDS = {
  id: f.internal(''),
  name: f.text(l('Nombre', 'Name')),
  desc: f.rich(l('Descripción', 'Description')),
  icon: f.ref(l('Ícono', 'Icon'), 'icon', { optional: true }),
  kind: f.choice(l('Tipo', 'Type'), ITEM_KINDS),
  price: f.int(l('Precio', 'Price'), 10, { min: 0 }),
  target: f.choice(l('Objetivo', 'Target'), TARGETS, { init: 'ally', optional: true, when: usable }),
  effects: f.is('effects', l('Efectos', 'Effects'), { optional: true, when: usable }),
  battleOnly: f.bool(l('Solo en combate', 'Battle only'), false, { optional: true, when: usable }),
  bonus: f.object(l('Bonificación', 'Bonus'), perStat(label => f.int(label, 0, { optional: true })), { optional: true, when: wearable }),
  users: f.refs(l('Quién puede usarlo', 'Who can use it'), 'actor', { optional: true, placeholder: l('Todos', 'Everyone') }),
  color: f.color(l('Color en las listas', 'Color in lists'), 'css', '#ffffff', { optional: true, advanced: true }),
  msg: f.text(l('Mensaje al usarlo en combate', 'Message when used in battle'), { optional: true, advanced: true, when: usable }),
  special: f.object(l('Efectos según el personaje', 'Effects by character'), {
    who: f.choice(l('Según', 'Depending on'), [opt('user', 'Quién lo usa', 'Who uses it'), opt('target', 'En quién se usa', 'Who it is used on')]),
    ids: f.refs(l('Personajes', 'Characters'), 'actor'), effects: f.is('effects', l('Efectos', 'Effects')),
    msg: f.text(l('Mensaje', 'Message'), { optional: true }), self: f.is('effects', l('Efectos adicionales sobre quien lo usa', 'Additional effects on the user'), { optional: true, when: o => o.who === 'user' }),
  }, { optional: true, advanced: true, when: usable }),
  fuse: f.object(l('Fusión', 'Fusion'), { with: f.ref(l('Con', 'With'), 'item'), into: f.ref(l('Resultado', 'Result'), 'item') }, { optional: true, advanced: true }),
} as const satisfies FieldsOf<ItemEntry>;

const STATS_INIT = { hp: 60, mp: 15, atk: 10, def: 8, mag: 8, res: 7, agi: 8 }, GROWTH_INIT = { hp: 8, mp: 2, atk: 2, def: 2, mag: 2, res: 1, agi: 1 };
export const ACTOR_FIELDS = {
  id: f.internal(''),
  name: f.text(l('Nombre', 'Name')),
  role: f.text(l('Rol', 'Role')),
  character: f.ref(l('Personaje en el mapa', 'Map character'), 'character'),
  face: f.ref(l('Cara', 'Face'), 'face', { optional: true, placeholder: l('Su gráfico del mapa, ampliado', 'Their map character, enlarged') }),
  base: f.object(l('Estadísticas en el nivel 1', 'Stats at level 1'), perStat((label, k) => f.int(label, STATS_INIT[k], { min: 0 }))),
  growth: f.object(l('Aumento por nivel', 'Growth per level'), perStat((label, k) => f.num(label, GROWTH_INIT[k], { step: 0.1 }))),
  learn: f.is('learn', l('Habilidades que aprende', 'Skills learned')),
  attackElement: f.ref(l('Elemento del ataque', 'Attack element'), 'element', { optional: true, advanced: true }),
  equipment: f.record(l('Equipo inicial', 'Starting equipment'), 'slot', f.ref(l('Objeto', 'Item'), 'item'), { optional: true }),
} as const satisfies FieldsOf<ActorEntry>;

export const STATUS_FIELDS = {
  name: f.text(l('Nombre (en minúsculas)', 'Name (lower case)')),
  color: f.color(l('Color', 'Color'), 'css', '#c9a0ff', { optional: true }),
  skip: f.template(l('Pierde el turno (mensaje)', 'Loses the turn (message)'), ['name'], '{name} no puede moverse.', { optional: true }),
  blocksMagic: f.bool(l('Impide usar magia', 'Blocks magic'), false, { optional: true }),
  dot: f.object(l('Daño cada turno', 'Damage every turn'), { pct: f.pct(l('Porcentaje de la vida máxima', 'Percentage of max HP'), 0.06), bossPct: f.pct(l('En jefes', 'On bosses'), 0.02, { optional: true, placeholder: l('El mismo', 'The same') }) }, { optional: true }),
  wakesOnHit: f.bool(l('Se quita al recibir un golpe', 'Removed when hit'), false, { optional: true }),
  interrupts: f.bool(l('Interrumpe un ataque cargado', 'Interrupts a charged attack'), false, { optional: true, advanced: true }),
  guardAfter: f.bool(l('Los jefes quedan inmunes por un tiempo', 'Bosses become immune for a while'), false, { optional: true, advanced: true }),
} as const satisfies FieldsOf<StatusEntry>;

export const ELEMENT_FIELDS = { name: f.text(l('Nombre', 'Name')), color: f.color(l('Color', 'Color'), 'css', '#ffffff') } as const satisfies FieldsOf<ElementEntry>;

export const TROOP_FIELDS = {
  name: f.text(l('Nombre', 'Name')),
  members: f.list(l('Enemigos', 'Enemies'), {
    enemy: f.ref(l('Enemigo', 'Enemy'), 'enemy'),
    // Dónde se para se arrastra sobre la pantalla de combate.
    x: f.internal(), y: f.internal(),
  }),
  background: f.ref(l('Fondo', 'Background'), 'battleback', { optional: true }),
  music: f.ref(l('Música', 'Music'), 'music', { optional: true }),
} as const satisfies FieldsOf<TroopEntry>;

// ---------- Reglas ----------

const D = DEFAULT_RULES;
const pair = (es: string, en: string, init: readonly [number, number], a: L, b: L): Field => f.numbers(l(es, en), { init, length: 2, labels: [a, b] });
const gain = (es: string, en: string, init: { frac: number; min: number }): Field => f.object(l(es, en), { frac: f.pct(l('Porcentaje del máximo', 'Percentage of the maximum'), init.frac), min: f.int(l('Mínimo', 'Minimum'), init.min, { min: 0 }) });
const FROM = l('Desde', 'From'), PLUS = l('Más hasta', 'Plus up to');

/** Con qué variables se escriben las fórmulas de las reglas. */
export const RULE_VARS = { damageBase: ['power', 'atk', 'def'], shieldOf: ['level', 'rank', 'weak'] } as const;
/** El escudo de fábrica (rules.ts: `defaultShield`) como fórmula: `rank` va de 0 (común) a 3 (jefe final). */
export const DEFAULT_SHIELD = 'rank > 0 ? 3 + rank * 2 : (level < 8 ? 2 : level < 18 ? 3 : 4) - (weak > 0 ? 0 : 1)';
export const DEFAULT_DAMAGE = 'power * max(1, atk * 2 - def)';

const TEXT_LABELS: Record<keyof BattleText, [L, readonly string[]]> = {
  stillBroken: [l('Sigue sin guardia', 'Still off guard'), ['name']], rises: [l('Se levanta', 'Gets back up'), ['name']],
  swap: [l('Entra un reemplazo', 'A replacement steps in'), ['out', 'next']], taunt: [l('Atrae los ataques', 'Taunts'), ['name']],
  nothingToSteal: [l('Nada que robar', 'Nothing to steal'), []], stole: [l('Robó algo', 'Stole something'), ['item']], stealFailed: [l('Robo fallido', 'Failed steal'), []],
  scanKnown: [l('Ya se conoce todo', 'Everything already known'), []], scanNone: [l('Sin puntos débiles', 'No weak points'), ['name']],
  killFinal: [l('Un jefe final resiste', 'A final boss resists'), ['name']], noSummon: [l('Nadie acude', 'Nobody answers'), []],
  statusGuarded: [l('Protegido del estado', 'Protected from the status'), ['name']], escaped: [l('Escapó', 'Escaped'), ['name', 'alone']], escapeFailed: [l('No pudo escapar', 'Could not escape'), []],
};
/** El texto de fábrica de un mensaje, como plantilla. */
export function defaultBattleText(key: keyof BattleText, lang: 'es' | 'en'): string {
  const t = (lang === 'es' ? DEFAULT_TEXT : EN_TEXT)[key] as string | ((...a: unknown[]) => string);
  if (typeof t === 'string') return t;
  return key === 'escaped' ? t('{name}', false) : t(...TEXT_LABELS[key][1].map(h => `{${h}}`));
}
export const RULE_TEXT_FIELDS = Object.fromEntries(Object.entries(TEXT_LABELS).map(([k, [label, holes]]) =>
  [k, f.template(label, holes, defaultBattleText(k as keyof BattleText, 'es'), { optional: true })])) as FieldsOf<BattleText>;
export const RULE_TEXT_HOLES = Object.fromEntries(Object.entries(TEXT_LABELS).map(([k, [, holes]]) => [k, holes])) as Record<keyof BattleText, readonly string[]>;

export const RULE_FIELDS = {
  damageBase: f.formula(l('Fórmula del daño', 'Damage formula'), RULE_VARS.damageBase, DEFAULT_DAMAGE),
  enemyDamage: f.num(l('Daño de los enemigos', 'Enemy damage'), D.enemyDamage, { min: 0, step: 0.05 }),
  damageRoll: pair('Variación del daño', 'Damage variation', D.damageRoll, FROM, PLUS),
  critChance: f.pct(l('Probabilidad de crítico', 'Critical chance'), D.critChance),
  critMult: f.num(l('Daño crítico', 'Critical damage'), D.critMult, { min: 1, step: 0.05 }),
  weakMult: f.num(l('Daño con debilidad', 'Weakness damage'), D.weakMult, { min: 0, step: 0.05 }),
  resistMult: f.num(l('Daño con resistencia', 'Resistance damage'), D.resistMult, { min: 0, step: 0.05 }),
  guardMult: f.num(l('Daño al defenderse', 'Damage while guarding'), D.guardMult, { min: 0, step: 0.05 }),
  brokenMult: f.num(l('Daño a un enemigo roto', 'Damage to a broken enemy'), D.brokenMult, { min: 0, step: 0.05 }),
  escapeChance: f.object(l('Probabilidad de huir', 'Escape chance'), { faster: f.pct(l('Más rápidos', 'When faster'), D.escapeChance.faster), slower: f.pct(l('Más lentos', 'When slower'), D.escapeChance.slower) }),
  stealChance: f.pct(l('Probabilidad de robar', 'Steal chance'), D.stealChance),
  mpGuard: gain('Magia al defender', 'MP from guarding', D.mpGuard),
  mpGuardDecay: f.num(l('Magia al defender en turnos seguidos', 'MP from guarding on consecutive turns'), D.mpGuardDecay, { min: 0, max: 1, step: 0.05, advanced: true }),
  mpAttack: gain('Magia al atacar', 'MP from attacking', D.mpAttack),
  mpTurn: gain('Magia cada turno', 'MP every turn', D.mpTurn),
  reviveRounds: f.int(l('Rondas hasta levantarse', 'Rounds until recovering'), D.reviveRounds, { min: 0 }),
  revivePct: f.pct(l('Vida al levantarse', 'HP on recovering'), D.revivePct),
  benchLeave: f.int(l('Ronda en que la reserva reemplaza a un caído', 'Round in which the reserve replaces a fallen member'), D.benchLeave, { min: 1, advanced: true }),
  shieldOf: f.formula(l('Escudo de un enemigo', 'Enemy shield'), RULE_VARS.shieldOf, DEFAULT_SHIELD, { advanced: true }),
  stunGuard: f.int(l('Turnos de inmunidad tras un estado', 'Immune turns after a status'), D.stunGuard, { min: 0, advanced: true }),
  maxFoes: f.int(l('Máximo de enemigos a la vez', 'Maximum enemies at once'), D.maxFoes, { min: 1, max: 5, advanced: true }),
  maxStacks: f.int(l('Máximo de mejoras acumuladas', 'Maximum stacked buffs'), D.maxStacks, { min: 1, max: 9, advanced: true }),
  stackWeight: f.numbers(l('Efecto de cada mejora acumulada', 'Effect of each stacked buff'), { init: D.stackWeight, advanced: true }),
  buffFloor: f.pct(l('Valor mínimo de una estadística reducida', 'Lowest value of a reduced stat'), D.buffFloor, { advanced: true }),
  enemyStacks: f.int(l('Máximo de mejoras propias de un enemigo', 'Maximum self-buffs for an enemy'), D.enemyStacks, { min: 1, advanced: true }),
  orderJitter: { ...pair('Variación del orden de turnos', 'Turn order variation', D.orderJitter, FROM, PLUS), advanced: true },
  lastingTurns: f.int(l('Turnos para que una mejora dure todo el combate', 'Turns for a buff to last the whole battle'), D.lastingTurns, { min: 1, advanced: true }),
  bossFocusWeakest: f.pct(l('Probabilidad de que un jefe ataque al más débil', 'Chance that a boss targets the weakest'), D.bossFocusWeakest, { advanced: true }),
  healBelow: f.pct(l('Los enemigos se curan con la vida por debajo de', 'Enemies heal when HP is below'), D.healBelow, { advanced: true }),
  killElement: f.ref(l('Elemento de la derrota instantánea', 'Instant defeat element'), 'element', { init: D.killElement, advanced: true }),
  maxRounds: f.int(l('Máximo de rondas', 'Round limit'), D.maxRounds, { min: 1, advanced: true }),
  text: f.object(l('Mensajes', 'Messages'), RULE_TEXT_FIELDS, { advanced: true }),
} as const satisfies FieldsOf<BattleRules>;
