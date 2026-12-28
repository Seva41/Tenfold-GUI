// Combate: habilidades, enemigos, grupos, estados, elementos, reglas, la pantalla y el simulador.
import { BATTLE_FIELDS, enemyAt, l, learnersOf, MAX_FOES, partySpots, RULE_FIELDS, skillCurve, STAT_LABELS, standing, troopSpots, type L } from '@tenfold-gui/core';
import type { Stats } from 'tenfold-engine/battle/types';
import { ChartColumn, RotateCcw, Swords } from 'lucide-react';
import { useMemo, useState } from 'react';
import { change, playTrial, useStore } from '../lib/store';
import { nameOf } from '../lib/values';
import { reveal, setWork } from '../lib/work';
import { defaultTrial, fightEnemy, levelFor } from '../lib/trial';
import { ArtImage } from '../ui/Art';
import { BattleStage } from '../ui/BattleStage';
import { useProject, useT } from '../ui/bits';
import { LineChart } from '../ui/Chart';
import { FieldSet, NumberBox } from '../ui/Form';
import { Group } from '../ui/Group';
import { Records, Tabs, type Part } from '../ui/Records';
import { Simulator } from './Simulator';

const TABS = { skills: l('Habilidades', 'Skills'), enemies: l('Enemigos', 'Enemies'), troops: l('Grupos', 'Troops'), statuses: l('Estados', 'Statuses'), elements: l('Elementos', 'Elements'), rules: l('Reglas', 'Rules'), battle: l('Pantalla', 'Screen'), simulator: l('Simulador', 'Simulator') } as const;
type Tab = keyof typeof TABS;
const T = {
  skill: l('Habilidad nueva', 'New skill'), noSkills: l('Todavía no hay habilidades.', 'No skills yet.'), enemy: l('Enemigo nuevo', 'New enemy'), noEnemies: l('Todavía no hay enemigos.', 'No enemies yet.'), troop: l('Grupo nuevo', 'New troop'), noTroops: l('Todavía no hay grupos. Un combate siempre es contra un grupo, aunque tenga un solo enemigo.', 'No troops yet. A battle is always against a troop, even one with a single enemy.'),
  status: l('Estado nuevo', 'New status'), noStatuses: l('Todavía no hay estados.', 'No statuses yet.'), element: l('Elemento nuevo', 'New element'), noElements: l('Todavía no hay elementos.', 'No elements yet.'),
  detail: l('Detalles', 'Details'), power: l('Cuánto rinde', 'How strong it is'), by: l('En manos de', 'Used by'), learn: l('Quién la aprende', 'Who learns it'), nobody: l('Nadie la aprende al subir de nivel.', 'Nobody learns it by levelling up.'), level: (n: number): L => l(`nivel ${n}`, `level ${n}`),
  strong: l('Fuerza', 'Strength'), weak: l('Debilidades y resistencias', 'Weaknesses and resistances'), gives: l('Lo que da', 'What it gives'),
  ready: l('Ya en combate', 'In battle'), zone: l('Zona de nivel', 'Zone level'), itsLevel: l('Su nivel', 'Its level'), shield: l('Escudo', 'Shield'), exp: l('Experiencia', 'Experience'), gold: l('Dinero', 'Money'), try: l('Probar el combate', 'Try the battle'), simulate: l('Simular', 'Simulate'),
  look: l('Fondo y música', 'Background and music'), drag: l('Arrastra a cada enemigo a su lugar, o muévelo con las flechas.', 'Drag each enemy into place, or move it with the arrow keys.'), auto: l('Volver a los lugares de siempre', 'Back to the usual places'), tryHelp: (names: string, n: number): L => l(`Con ${names}, a nivel ${n}. En el simulador eliges otro equipo.`, `With ${names}, at level ${n}. Choose another party in the simulator.`),
  place: l('Dónde se para cada uno', 'Where everyone stands'), placeHelp: l('Vale para todos los combates. Un grupo puede decir otra cosa en su ficha.', 'It applies to every battle. A troop can say otherwise in its own entry.'), many: l('Cuántos enemigos', 'How many enemies'), boss: l('Con jefe', 'With a boss'), screen: l('Aspecto y sonido', 'Look and feel'), screenHelp: l('Las medidas son de una pantalla de 1152×648 y se ajustan solas a la del juego.', 'Measurements are for a 1152×648 screen and adapt to the game’s own.'),
  other: l('Otras', 'Other'),
};
const pick = (tab: Tab) => { useStore.setState({ tab, focus: null }); };

// ---------- Habilidades ----------

const SKILL_PARTS: readonly Part[] = [{ fields: ['desc', 'target', 'mp', 'magic'] }, { fields: ['effects'] }, { title: T.detail, fields: ['breaks', 'charge', 'itemCost', 'fx'] }];
function SkillSide({ id }: { id: string }) {
  const p = useProject(), t = useT(), learners = learnersOf(p, id), actors = Object.keys(p.data.actors), [chosen, setWho] = useState(''), who = p.data.actors[chosen] ? chosen : learners[0]?.[0] ?? p.manifest.start.party.find(a => p.data.actors[a]) ?? actors[0], curve = useMemo(() => (who ? skillCurve(p, id, who) : null), [p, id, who]);
  return (
    <>
      {curve && <section><h3>{t(T.power)}</h3><label className="mini">{t(T.by)}<select value={who} onChange={e => { setWho(e.target.value); }}>{actors.map(a => <option key={a} value={a}>{p.data.actors[a].name}</option>)}</select></label><LineChart points={curve.points} x={curve.x} y={curve.y} mark={learners.find(x => x[0] === who)?.[1]} height={160} />{curve.note && <p className="help">{t(curve.y)}. {t(curve.note)}</p>}</section>}
      {id !== 'attack' && <section><h3>{t(T.learn)}</h3>{learners.length ? <ul className="uses">{learners.map(([a, n]) => <li key={a}><button type="button" className="link" onClick={() => { reveal(['data', 'actors', a, 'learn']); }}>{p.data.actors[a].name}</button><span className="muted">{t(T.level(n))}</span></li>)}</ul> : <p className="muted">{t(T.nobody)}</p>}</section>}
    </>
  );
}

// ---------- Enemigos ----------

const ENEMY_PARTS: readonly Part[] = [
  { fields: ['art', 'level', 'boss', 'rank', 'title'] }, { title: T.strong, fields: ['mult', 'shield'] }, { title: T.weak, fields: ['weak', 'resist', 'immune'] },
  { fields: ['actions', 'actionsPerTurn'] }, { fields: ['phases'] }, { title: T.gives, fields: ['drop', 'exp', 'gold'] },
];
function EnemySide({ id }: { id: string }) {
  const p = useProject(), t = useT(), e = p.data.enemies[id], home = useMemo(() => { const troop = Object.keys(p.data.troops).find(k => p.data.troops[k].members.some(m => m.enemy === id)); return troop ? levelFor(p, [troop], defaultTrial(p, [troop]).map) : 1; }, [p, id]), [own, setZone] = useState<number | null>(null), zone = own ?? home, max = p.data.progression.maxLevel, at = useMemo(() => enemyAt(p, id, zone), [p, id, zone]);
  const row = (label: string, n: number) => <tr key={label}><td>{label}</td><td className="num"><strong>{n}</strong></td></tr>;
  return (
    <>
      {e.art?.image && <div className="portrait dark"><ArtImage art={e.art} /></div>}
      <button type="button" onClick={() => { void fightEnemy(p, id); }}><Swords size={14} />{t(T.try)}</button>
      <section><h3>{t(T.ready)}</h3>
        {!e.boss && <label className="mini">{t(T.zone)}<NumberBox field={{ kind: 'number', label: T.zone, int: true, min: 1, max }} value={zone} label={t(T.zone)} onValue={n => { setZone(n ?? 1); }} /></label>}
        <table className="plain"><tbody>{row(t(T.itsLevel), at.level)}{(Object.keys(STAT_LABELS) as (keyof Stats)[]).map(k => row(p.data.progression.statNames[k] || t(STAT_LABELS[k]), at.stats[k]))}{row(t(T.shield), at.shield)}{row(t(T.exp), at.exp)}{row(t(T.gold), at.gold)}</tbody></table>
      </section>
    </>
  );
}

// ---------- Grupos ----------

function TroopStage({ id }: { id: string }) {
  const p = useProject(), t = useT(), troop = p.data.troops[id], spots = troopSpots(p, troop), placed = troop.members.some(m => m.x !== undefined || m.y !== undefined);
  return (
    <>
      <BattleStage background={troop.background} foes={troop.members.slice(0, MAX_FOES).map((m, i) => ({ enemy: m.enemy, at: spots[i] }))} onFoe={(i, x, y, key) => { change(T.place, q => { Object.assign(q.data.troops[id].members[i], { x, y }); }, key); }} />
      <div className="stage-foot"><p className="help">{t(T.drag)}</p>{placed && <button type="button" className="quiet" onClick={() => { change(T.auto, q => { for (const m of q.data.troops[id].members) { delete m.x; delete m.y; } }); }}><RotateCcw size={14} />{t(T.auto)}</button>}</div>
    </>
  );
}
const TROOP_PARTS: readonly Part[] = [{ body: id => <TroopStage id={id} /> }, { fields: ['members'] }, { title: T.look, fields: ['background', 'music'] }];
function TroopSide({ id }: { id: string }) {
  const p = useProject(), t = useT(), trial = useMemo(() => defaultTrial(p, [id]), [p, id]), off = !p.data.troops[id].members.length || !trial.party.length;
  return <section><div className="pair"><button type="button" disabled={off} onClick={() => { void playTrial(trial); }}><Swords size={14} />{t(T.try)}</button><button type="button" disabled={off} onClick={() => { setWork({ trial }); pick('simulator'); }}><ChartColumn size={14} />{t(T.simulate)}</button></div>{!off && <p className="help">{t(T.tryHelp(trial.party.map(m => nameOf(p, 'actor', m.id)).join(', '), trial.party[0].level))}</p>}</section>;
}

// ---------- Reglas y pantalla ----------

const RULE_GROUPS: readonly { title: L; help?: L; fields: readonly (keyof typeof RULE_FIELDS)[] }[] = [
  { title: l('Daño', 'Damage'), help: l('Cuánto duele cada golpe. Sin cambios valen las reglas del motor.', 'How much each hit hurts. Untouched, the engine’s rules apply.'), fields: ['damageBase', 'enemyDamage', 'damageRoll', 'guardMult'] },
  { title: l('Críticos y elementos', 'Criticals and elements'), fields: ['critChance', 'critMult', 'weakMult', 'resistMult'] },
  { title: l('Escudo y ruptura', 'Shield and break'), help: l('Un golpe débil quita escudo. Sin escudo, el enemigo queda roto y recibe más daño.', 'Hitting a weakness removes shield. With no shield left, the enemy breaks and takes more damage.'), fields: ['brokenMult', 'shieldOf'] },
  { title: l('Magia', 'MP'), help: l('Cómo se recupera en pleno combate.', 'How it comes back during a battle.'), fields: ['mpGuard', 'mpAttack', 'mpTurn', 'mpGuardDecay'] },
  { title: l('Caídas, huida y robo', 'Falling, escaping and stealing'), fields: ['reviveRounds', 'revivePct', 'benchLeave', 'escapeChance', 'stealChance'] },
  { title: l('Mejoras', 'Buffs'), fields: ['maxStacks', 'stackWeight', 'buffFloor', 'enemyStacks', 'lastingTurns'] },
];
function Rules() {
  const rest = Object.keys(RULE_FIELDS).filter(k => !RULE_GROUPS.some(g => (g.fields as readonly string[]).includes(k)));
  return <div className="page-scroll">{[...RULE_GROUPS, { title: T.other, help: undefined, fields: rest }].map(g => <Group key={g.title.en} title={g.title} help={g.help}><div className="grid"><FieldSet fields={RULE_FIELDS} path={['data', 'rules']} only={g.fields} /></div></Group>)}</div>;
}

function Screen() {
  const p = useProject(), t = useT(), { slots, config } = p.data.battle, all = Object.keys(p.data.enemies), bosses = all.filter(id => p.data.enemies[id].boss), common = all.filter(id => !p.data.enemies[id].boss), [n, setN] = useState(3), [boss, setBoss] = useState(false), spots = standing(p, n, boss);
  const foes = spots.map((at, i) => ({ at, enemy: (boss && i === 0 ? bosses[0] : undefined) ?? (common.length ? common[i % common.length] : all[0]) }));
  const move = (i: number, x: number, y: number, key: string) => { change(T.place, q => { const s = (q.data.battle.slots ??= {}); if (boss) { s.boss ??= standing(p, MAX_FOES, true); s.boss[i] = [x, y]; } else { s.common ??= []; for (let k = 0; k <= n; k++) s.common[k] ??= []; if (!s.common[n].length) s.common[n] = standing(p, n, false); s.common[n][i] = [x, y]; } }, key); };
  const hero = (i: number, x: number, y: number, key: string) => { change(T.place, q => { const feet = partySpots(p); feet[i] = [x, y]; q.data.battle.config.partyFeet = feet; }, key); };
  return (
    <div className="page-scroll">
      <section className="stage-block">
        <h2>{t(T.place)}</h2><p className="muted">{t(T.placeHelp)}</p>
        <div className="stage-tools"><span className="segments wide" role="radiogroup" aria-label={t(T.many)}>{Array.from({ length: MAX_FOES }, (_, i) => i + 1).map(k => <button key={k} type="button" role="radio" aria-checked={n === k} onClick={() => { setN(k); }}>{k}</button>)}</span><label className="switch"><input type="checkbox" role="switch" checked={boss} onChange={e => { setBoss(e.target.checked); }} />{t(T.boss)}</label><span className="gap" />{(slots || config.partyFeet) && <button type="button" className="quiet" onClick={() => { change(T.auto, q => { delete q.data.battle.slots; delete q.data.battle.config.partyFeet; }); }}><RotateCcw size={14} />{t(T.auto)}</button>}</div>
        <BattleStage foes={foes} onFoe={move} onHero={hero} />
      </section>
      <Group title={T.screen} help={T.screenHelp}><div className="grid"><FieldSet fields={BATTLE_FIELDS} path={['data', 'battle']} /></div></Group>
    </div>
  );
}

export function BattleData() {
  const p = useProject(), at = useStore(s => s.tab), tab: Tab = at in TABS ? at as Tab : 'skills';
  const swatch = (css: string | undefined) => css && <i className="tint" style={{ background: css }} />;
  return (
    <>
      <Tabs tabs={TABS} tab={tab} onTab={pick} />
      {tab === 'skills' && <Records doc="skills" words={{ fresh: T.skill, none: T.noSkills }} parts={SKILL_PARTS} side={id => <SkillSide id={id} />} note={id => (p.data.skills[id].mp ? <span className="muted num">{p.data.skills[id].mp}</span> : null)} />}
      {tab === 'enemies' && <Records doc="enemies" words={{ fresh: T.enemy, none: T.noEnemies }} parts={ENEMY_PARTS} side={id => <EnemySide key={id} id={id} />} />}
      {tab === 'troops' && <Records doc="troops" words={{ fresh: T.troop, none: T.noTroops }} parts={TROOP_PARTS} side={id => <TroopSide id={id} />} />}
      {tab === 'statuses' && <Records doc="statuses" words={{ fresh: T.status, none: T.noStatuses }} parts={[]} note={id => swatch(p.data.statuses[id].color)} />}
      {tab === 'elements' && <Records doc="elements" words={{ fresh: T.element, none: T.noElements }} parts={[]} note={id => swatch(p.data.elements[id].color)} />}
      {tab === 'rules' && <Rules />}{tab === 'battle' && <Screen />}{tab === 'simulator' && <Simulator />}
    </>
  );
}
