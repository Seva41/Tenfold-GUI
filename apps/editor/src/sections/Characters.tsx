// Personajes: quiénes son, cómo crecen (niveles y fórmulas) y con qué dibujos se ven.
import { ACTOR_FIELDS, actorStats, growthCurve, l, PROGRESSION_FIELDS, STAT_LABELS, type Field, type L } from '@tenfold-gui/core';
import type { Stats } from 'tenfold-engine/battle/types';
import { useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { put } from '../lib/values';
import { Character, useProject, useT } from '../ui/bits';
import { LineChart, Spark } from '../ui/Chart';
import { FieldSet, NumberBox } from '../ui/Form';
import { Group } from '../ui/Group';
import { Records, Tabs, type Part } from '../ui/Records';
import { Art } from './Drawings';

const TABS = { actors: l('Personajes', 'Characters'), progression: l('Niveles', 'Levels'), graphics: l('Dibujos', 'Artwork') } as const;
const T = {
  fresh: l('Personaje nuevo', 'New character'), none: l('Todavía no hay personajes.', 'No characters yet.'), stats: l('Estadísticas', 'Stats'), stat: l('Estadística', 'Stat'), one: l('Nivel 1', 'Level 1'), growth: l('Por nivel', 'Per level'), atLevel: l('Al nivel', 'At level'), curve: l('Cómo crece', 'Growth'),
  worn: l('Con su equipo inicial. El gráfico, sin equipo.', 'With starting equipment. The chart is without it.'),
  levels: l('Subir de nivel', 'Levelling up'), levelsHelp: l('Las fórmulas aceptan números, variables y funciones como max, min, round y floor. El gráfico se dibuja mientras escribes.', 'Formulas take numbers, variables and functions such as max, min, round and floor. The chart is drawn as you type.'),
  slots: l('Equipo y nombres', 'Equipment and names'), slotsHelp: l('Qué puede llevar puesto cada personaje y cómo se llaman las estadísticas en los menús.', 'What each character can wear, and what the stats are called in the menus.'),
  foes: l('Enemigos', 'Enemies'), foesHelp: l('Lo que tiene un enemigo común de cada nivel. Cada enemigo lo multiplica en su ficha.', 'What a common enemy has at each level. Each enemy multiplies it in its own entry.'), pays: l('Lo que dan', 'What they give'), paysHelp: l('«rank» va de 0, un enemigo común, a 3, un jefe final.', '“rank” goes from 0, a common enemy, to 3, a final boss.'), other: l('Otros', 'Other'),
};
const STATS = Object.keys(STAT_LABELS) as (keyof Stats)[];
const statName = (names: Readonly<Record<string, string | undefined>>, k: keyof Stats, t: (x: L) => string) => names[k] || t(STAT_LABELS[k]);

/** La tabla de estadísticas: se escribe el comienzo y lo que sube, y se ve a dónde llega. */
function StatTable({ id, level, onLevel, stat, onStat }: { id: string; level: number; onLevel: (n: number) => void; stat: keyof Stats; onStat: (k: keyof Stats) => void }) {
  const p = useProject(), t = useT(), a = p.data.actors[id], max = p.data.progression.maxLevel, then = useMemo(() => actorStats(p, id, level), [p, id, level]), curves = useMemo(() => Object.fromEntries(STATS.map(k => [k, growthCurve(p, id, k)])), [p, id]);
  const cell = (group: 'base' | 'growth', k: keyof Stats) => { const f = (ACTOR_FIELDS[group] as Extract<Field, { kind: 'object' }>).fields[k] as Extract<Field, { kind: 'number' }>; return <NumberBox field={f} value={a[group][k]} label={`${statName(p.data.progression.statNames, k, t)}, ${t(group === 'base' ? T.one : T.growth)}`} onValue={n => { put(['data', 'actors', id, group, k], n ?? 0, f.label); }} />; };
  return (
    <>
      <table className="stats">
        <thead><tr><th>{t(T.stat)}</th><th>{t(T.one)}</th><th>{t(T.growth)}</th><th className="num"><label className="at-level">{t(T.atLevel)}<NumberBox field={{ kind: 'number', label: T.atLevel, int: true, min: 1, max }} value={level} label={t(T.atLevel)} onValue={n => { onLevel(n ?? 1); }} /></label></th><th /></tr></thead>
        <tbody>{STATS.map(k => <tr key={k} data-on={stat === k || undefined} onFocus={() => { onStat(k); }} onClick={() => { onStat(k); }}><td>{statName(p.data.progression.statNames, k, t)}</td><td>{cell('base', k)}</td><td>{cell('growth', k)}</td><td className="num"><strong>{then[k]}</strong></td><td><Spark points={curves[k]} mark={level} /></td></tr>)}</tbody>
      </table>
      <p className="help">{t(T.worn)}</p>
    </>
  );
}

function Actors() {
  const p = useProject(), t = useT(), [level, setLevel] = useState(() => Math.min(10, p.data.progression.maxLevel)), [stat, setStat] = useState<keyof Stats>('hp');
  const parts: Part[] = [
    { fields: ['role', 'character', 'face'] },
    { title: T.stats, body: id => <StatTable id={id} level={level} onLevel={setLevel} stat={stat} onStat={setStat} /> },
    { fields: ['learn'] }, { fields: ['equipment', 'attackElement'] },
  ];
  return <Records doc="actors" words={{ fresh: T.fresh, none: T.none }} parts={parts} skip={['base', 'growth']} side={id => (
    <>
      <div className="portrait">{(['down', 'left', 'up', 'right'] as const).map(d => <Character key={d} id={p.data.actors[id].character} dir={d} size={56} />)}</div>
      <section><h3>{t(T.curve)}</h3><select aria-label={t(T.stat)} value={stat} onChange={e => { setStat(e.target.value as keyof Stats); }}>{STATS.map(k => <option key={k} value={k}>{statName(p.data.progression.statNames, k, t)}</option>)}</select><LineChart points={growthCurve(p, id, stat)} x={l('Nivel', 'Level')} y={STAT_LABELS[stat]} mark={level} onPick={setLevel} height={160} /></section>
    </>
  )} />;
}

const GROUPS: readonly { title: L; help?: L; fields: readonly (keyof typeof PROGRESSION_FIELDS)[] }[] = [
  { title: T.levels, help: T.levelsHelp, fields: ['maxLevel', 'expToNext'] }, { title: T.slots, help: T.slotsHelp, fields: ['slots', 'statNames'] },
  { title: T.foes, help: T.foesHelp, fields: ['enemyStats', 'zoneLevel'] }, { title: T.pays, help: T.paysHelp, fields: ['enemyExp', 'enemyGold'] },
];
function Levels() {
  const rest = Object.keys(PROGRESSION_FIELDS).filter(k => !GROUPS.some(g => (g.fields as readonly string[]).includes(k)));
  return <div className="page-scroll">{[...GROUPS, ...(rest.length ? [{ title: T.other, help: undefined, fields: rest }] : [])].map(g => <Group key={g.title.en} title={g.title} help={g.help}><div className="grid"><FieldSet fields={PROGRESSION_FIELDS} path={['data', 'progression']} only={g.fields} /></div></Group>)}</div>;
}

export function Characters() {
  const at = useStore(s => s.tab), tab = at in TABS ? at as keyof typeof TABS : 'actors';
  return <><Tabs tabs={TABS} tab={tab} onTab={k => { useStore.setState({ tab: k, focus: null }); }} />{tab === 'actors' ? <Actors /> : tab === 'progression' ? <Levels /> : <Art />}</>;
}
