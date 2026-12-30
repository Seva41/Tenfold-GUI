// El simulador de balance: el mismo combate, cientos de veces y sin mirar, con el jugador automático del motor.
import { l, levelsAround, partyLevel, verdict, wearables, type L, type MemberStats, type Project, type Trial, type TrialResult } from '@tenfold-studio/core';
import { ChevronRight, Plus, Swords, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SimAsk, SimNews } from '../lib/sim.worker';
import { S } from '../lib/strings';
import { playTrial, useStore } from '../lib/store';
import { defaultTrial } from '../lib/trial';
import { nameOf } from '../lib/values';
import { setWork, useWork } from '../lib/work';
import { Character, useProject, useT } from '../ui/bits';
import { BarChart, LineChart } from '../ui/Chart';
import { NumberBox, RefSelect } from '../ui/Form';

const T = {
  against: l('Contra', 'Against'), addTroop: l('Agregar otro grupo a continuación', 'Add another troop after this one'), party: l('Equipo', 'Party'), addMember: l('Agregar un personaje', 'Add a character'), level: l('Nivel', 'Level'), gear: l('Equipamiento', 'Equipment'), items: l('Objetos', 'Items'), addItem: l('Agregar un objeto', 'Add an item'), amount: l('Cantidad', 'Amount'),
  place: l('Mapa', 'Map'), placeHelp: l('Define el nivel de los enemigos y el fondo.', 'Sets the enemy level and the background.'), fights: l('Combates', 'Battles'), try: l('Jugar este combate', 'Play this battle'), all: l('Todos al nivel', 'Everyone at level'),
  none: l('Para simular un combate, crea al menos un grupo de enemigos y un personaje.', 'To simulate a battle, create at least one enemy troop and one character.'), wins: l('Victorias', 'Wins'), rounds: l('Rondas', 'Rounds'), left: l('Vida al ganar', 'HP after winning'), exp: l('Experiencia', 'Experience'), gold: l('Dinero', 'Money'),
  byLevel: l('Victorias según el nivel', 'Wins by level'), byLevelHelp: l('Resultados con todo el equipo en el mismo nivel. Haz clic en un punto para usar ese nivel.', 'Results with the whole party at the same level. Click a point to use that level.'), length: l('Duración', 'Length'), share: l('Porcentaje de combates', 'Percentage of battles'), members: l('Resultados por personaje', 'Results by character'),
  who: l('Personaje', 'Character'), fell: l('Caídas', 'Knockouts'), hp: l('Vida final', 'HP left'), dealt: l('Daño', 'Damage'), healed: l('Curación', 'Healing'), taken: l('Recibido', 'Taken'), acts: l('Acciones más usadas', 'Most used actions'), perFight: l('El daño y la curación son promedios por combate.', 'Damage and healing are averages per battle.'), guard: l('Defender', 'Guard'),
  used: l('Objetos usados por combate', 'Items used per battle'), reached: l('Victorias contra cada grupo', 'Wins against each troop'), stalled: (n: number): L => l(`${n} ${n === 1 ? 'combate llegó' : 'combates llegaron'} al máximo de rondas sin terminar.`, `${n} ${n === 1 ? 'battle' : 'battles'} reached the round limit without finishing.`),
  how: l('Los combates los juega el modo automático del motor, que ataca debilidades, cura y se defiende. Un jugador con experiencia suele obtener resultados un poco mejores.', 'Battles are played by the engine’s automatic player, which targets weaknesses, heals and guards. An experienced player will usually do a little better.'), running: l('Simulando…', 'Simulating…'), failed: l('No se pudo simular', 'The simulation failed'),
};
const AMOUNTS = [200, 1000, 5000];

/** Solo lo que hace falta para pelear: los dibujos de los mapas y sus eventos se quedan. */
const light = (p: Project): Project => ({ ...p, maps: Object.fromEntries(Object.entries(p.maps).map(([id, m]) => [id, { meta: { ...m.meta, collision: [] }, tiled: { ...m.tiled, layers: [] }, events: [] }])) }) as unknown as Project;

interface Run { result: TrialResult | null; done: boolean; levels: [number, number][]; error: string }
const IDLE: Run = { result: null, done: false, levels: [], error: '' };
function useSimulation(p: Project, trial: Trial | null, fights: number): Run {
  const worker = useRef<Worker | null>(null), turn = useRef(0), levels = useRef<[number, number][]>([]), [run, setRun] = useState<Run>(IDLE), max = p.data.progression.maxLevel, { data } = p;
  useEffect(() => {
    const w = worker.current = new Worker(new URL('../lib/sim.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = ({ data: n }: MessageEvent<SimNews>) => {
      if (n.id !== turn.current) return;
      if (n.kind === 'result') setRun(r => ({ ...r, result: n.result, done: n.done, error: '' }));
      else if (n.kind === 'level') levels.current.push([n.level, n.win]);
      // La curva cambia de una vez, no punto por punto.
      else if (n.kind === 'end') { const all = levels.current; setRun(r => ({ ...r, levels: all })); }
      else if (n.kind === 'error') setRun({ ...IDLE, error: n.message });
    };
    w.onerror = e => { setRun({ ...IDLE, error: e.message || 'worker' }); };
    return () => { w.terminate(); };
  }, []);
  const key = JSON.stringify(trial);
  useEffect(() => {
    if (!trial) { turn.current++; setRun(IDLE); return; }
    // Mientras se escribe no se empieza de nuevo a cada tecla; lo anterior queda a la vista hasta que haya algo mejor.
    const wait = setTimeout(() => {
      const id = ++turn.current;
      levels.current = [];
      setRun(r => ({ ...r, done: false, error: '' }));
      worker.current?.postMessage({ id, project: light(p), trial, fights, levels: levelsAround(partyLevel(trial), max), each: Math.min(200, fights) } satisfies SimAsk);
    }, 250);
    return () => { clearTimeout(wait); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, data, fights, max]);
  return run;
}

function Setup({ trial, set }: { trial: Trial; set: (t: Trial) => void }) {
  const p = useProject(), t = useT(), max = p.data.progression.maxLevel, lv = { kind: 'number' as const, label: T.level, int: true, min: 1, max }, member = (i: number, o: Partial<Trial['party'][number]>) => { set({ ...trial, party: trial.party.map((m, k) => (k === i ? { ...m, ...o } : m)) }); }, spare = Object.keys(p.data.actors).filter(id => !trial.party.some(m => m.id === id)), usable = Object.keys(p.data.items).filter(id => p.data.items[id].kind === 'item' && trial.items[id] === undefined);
  const fights = useWork(s => s.fights), drop = (label: string, run: () => void) => <button type="button" className="icon" aria-label={`${t(S.remove)} ${label}`} title={`${t(S.remove)} ${label}`} onClick={run}><X size={14} /></button>;
  return (
    <div className="sim-form">
      <section><h3>{t(T.against)}</h3>
        {trial.troops.map((id, i) => <div className="inline-row tight" key={i}><RefSelect kind="troop" value={id} label={t(T.against)} onValue={v => { if (v) set({ ...(trial.troops.length === 1 ? { ...trial, map: defaultTrial(p, [v]).map } : trial), troops: trial.troops.map((x, k) => (k === i ? v : x)) }); }} />{trial.troops.length > 1 && drop(nameOf(p, 'troop', id), () => { set({ ...trial, troops: trial.troops.filter((_, k) => k !== i) }); })}</div>)}
        <button type="button" className="quiet add" onClick={() => { set({ ...trial, troops: [...trial.troops, trial.troops.at(-1)!] }); }}><Plus size={14} />{t(T.addTroop)}</button>
      </section>
      <section><h3>{t(T.party)}</h3>
        {trial.party.length > 1 && <label className="inline-row">{t(T.all)}<span className="short"><NumberBox field={lv} value={partyLevel(trial)} label={t(T.all)} onValue={n => { set({ ...trial, party: trial.party.map(m => ({ ...m, level: n ?? 1 })) }); }} /></span></label>}
        {trial.party.map((m, i) => { const a = p.data.actors[m.id], worn = m.equipment ?? a?.equipment ?? {}; return (
          <div className="sim-member" key={m.id}>
            <div className="inline-row tight"><Character id={a?.character ?? ''} size={32} /><strong>{nameOf(p, 'actor', m.id)}</strong><span className="muted">{t(T.level)}</span><span className="short"><NumberBox field={lv} value={m.level} label={`${t(T.level)}, ${nameOf(p, 'actor', m.id)}`} onValue={n => { member(i, { level: n ?? 1 }); }} /></span>{trial.party.length > 1 && drop(nameOf(p, 'actor', m.id), () => { set({ ...trial, party: trial.party.filter((_, k) => k !== i) }); })}</div>
            <details><summary><ChevronRight size={14} />{t(T.gear)}</summary><div className="stack">{p.data.progression.slots.map(s => <label className="mini" key={s.id}>{s.name}<select value={worn[s.id] ?? ''} onChange={e => { const next = { ...worn, [s.id]: e.target.value }; if (!e.target.value) delete next[s.id]; member(i, { equipment: next }); }}><option value="">{t(S.none)}</option>{wearables(p, s.id, m.id).map(id => <option key={id} value={id}>{nameOf(p, 'item', id)}</option>)}</select></label>)}</div></details>
          </div>); })}
        {spare.length > 0 && <select value="" aria-label={t(T.addMember)} onChange={e => { set({ ...trial, party: [...trial.party, { id: e.target.value, level: partyLevel(trial) }] }); }}><option value="">{t(T.addMember)}…</option>{spare.map(id => <option key={id} value={id}>{nameOf(p, 'actor', id)}</option>)}</select>}
      </section>
      <section><h3>{t(T.items)}</h3>
        {Object.entries(trial.items).filter(([id]) => p.data.items[id]).map(([id, n]) => <div className="inline-row tight" key={id}><span className="grow">{nameOf(p, 'item', id)}</span><span className="short"><NumberBox field={{ kind: 'number', label: T.amount, int: true, min: 0, max: 99 }} value={n} label={`${t(T.amount)}, ${nameOf(p, 'item', id)}`} onValue={v => { set({ ...trial, items: { ...trial.items, [id]: v ?? 0 } }); }} /></span>{drop(nameOf(p, 'item', id), () => { const items = { ...trial.items }; delete items[id]; set({ ...trial, items }); })}</div>)}
        {usable.length > 0 && <select value="" aria-label={t(T.addItem)} onChange={e => { set({ ...trial, items: { ...trial.items, [e.target.value]: 3 } }); }}><option value="">{t(T.addItem)}…</option>{usable.map(id => <option key={id} value={id}>{nameOf(p, 'item', id)}</option>)}</select>}
      </section>
      <section><h3>{t(T.place)}</h3><RefSelect kind="map" value={trial.map} label={t(T.place)} onValue={v => { if (v) set({ ...trial, map: Number(v) }); }} /><p className="help">{t(T.placeHelp)}</p></section>
      <section><h3>{t(T.fights)}</h3><span className="segments wide" role="radiogroup" aria-label={t(T.fights)}>{AMOUNTS.map(n => <button key={n} type="button" role="radio" aria-checked={fights === n} onClick={() => { setWork({ fights: n }); }}>{n}</button>)}</span></section>
    </div>
  );
}

function Results({ run, trial, set }: { run: Run; trial: Trial; set: (t: Trial) => void }) {
  const p = useProject(), t = useT(), lang = useStore(s => s.lang), r = run.result, int = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 }), one = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }), pct = (n: number) => `${Math.round(n * 100)} %`;
  if (run.error) return <p className="warning">{t(T.failed)}: {run.error}</p>;
  if (!r?.fights) return <p className="muted">{t(T.running)}</p>;
  const f = r.fights, w = Math.max(1, r.wins), turns = Object.entries(r.rounds).map(([k, n]) => [Number(k), n] as const).sort((a, b) => a[0] - b[0]), mean = turns.reduce((s, [k, n]) => s + k * n, 0) / f, first = turns[0][0], last = turns.at(-1)![0];
  // Muchas rondas distintas se juntan, para que cada barra se pueda leer.
  const step = Math.max(1, Math.ceil((last - first + 1) / 24)), bars = Array.from({ length: Math.ceil((last - first + 1) / step) }, (_, i) => [first + i * step, turns.filter(([k]) => k >= first + i * step && k < first + (i + 1) * step).reduce((s, x) => s + x[1], 0) / f] as [number, number]);
  const action = (id: string) => (id === 'guard' ? t(T.guard) : id.startsWith('item:') ? nameOf(p, 'item', id.slice(5)) : nameOf(p, 'skill', id));
  const most = (m: MemberStats) => { const all = Object.entries(m.actions).sort((a, b) => b[1].uses - a[1].uses), total = all.reduce((s, x) => s + x[1].uses, 0); return all.slice(0, 3).map(([id, a]) => `${action(id)} ${pct(a.uses / Math.max(1, total))}`).join(', '); };
  const tile = (label: L, value: string) => <div key={label.en}><dt>{t(label)}</dt><dd>{value}</dd></div>;
  return (
    <>
      <header className="sim-head" aria-live="polite" data-busy={!run.done || undefined}><h2>{t(verdict(r))}</h2><button type="button" onClick={() => { void playTrial(trial); }}><Swords size={14} />{t(T.try)}</button></header>
      <dl className="figures">{tile(T.wins, pct(r.wins / f))}{tile(T.rounds, one.format(mean))}{tile(T.left, r.wins ? pct(r.hp / w) : '—')}{tile(T.exp, r.wins ? int.format(r.exp / w) : '—')}{tile(T.gold, r.wins ? int.format(r.gold / w) : '—')}</dl>
      {r.stalled > 0 && <p className="warning">{t(T.stalled(r.stalled))}</p>}
      <div className="charts">
        <section><h3>{t(T.byLevel)}</h3><p className="help">{t(T.byLevelHelp)}</p><LineChart percent points={run.levels} x={T.level} y={T.wins} mark={partyLevel(trial)} height={180} onPick={n => { set({ ...trial, party: trial.party.map(m => ({ ...m, level: n })) }); }} /></section>
        <section><h3>{t(T.length)}</h3><p className="help">{t(T.share)}</p><BarChart points={bars} x={T.rounds} y={T.share} height={180} /></section>
      </div>
      <section><h3>{t(T.members)}</h3>
        <div className="table-scroll"><table className="sim-table"><thead><tr><th>{t(T.who)}</th>{[T.fell, T.hp, T.dealt, T.healed, T.taken].map(x => <th key={x.en} className="num">{t(x)}</th>)}<th>{t(T.acts)}</th></tr></thead>
          <tbody>{trial.party.filter(m => r.members[m.id]).map(({ id }) => { const m = r.members[id]; return <tr key={id}><td>{nameOf(p, 'actor', id)}</td><td className="num">{pct(m.fell / f)}</td><td className="num">{r.wins ? pct(m.hp / w) : '—'}</td><td className="num">{int.format(m.damage / f)}</td><td className="num">{int.format(m.healed / f)}</td><td className="num">{int.format(m.taken / f)}</td><td className="muted">{most(m)}</td></tr>; })}</tbody></table></div>
        <p className="help">{t(T.perFight)}</p></section>
      {Object.keys(r.items).length > 0 && <section><h3>{t(T.used)}</h3><p>{Object.entries(r.items).map(([id, n]) => `${nameOf(p, 'item', id)} ${one.format(n / f)}`).join(', ')}</p></section>}
      {trial.troops.length > 1 && <section><h3>{t(T.reached)}</h3><ol className="reached">{trial.troops.map((id, i) => <li key={i}>{nameOf(p, 'troop', id)} <strong>{pct((r.reached[i] ?? 0) / f)}</strong></li>)}</ol></section>}
      <p className="help">{t(T.how)}</p>
    </>
  );
}

export function Simulator() {
  const p = useProject(), t = useT(), saved = useWork(s => s.trial), fights = useWork(s => s.fights), troops = Object.keys(p.data.troops).filter(id => p.data.troops[id].members.length);
  // Lo elegido puede haberse borrado o cambiado de nombre desde entonces.
  const trial = useMemo((): Trial | null => {
    if (!troops.length || !Object.keys(p.data.actors).length) return null;
    const base = saved ?? defaultTrial(p, [troops[0]]), known = base.troops.filter(id => troops.includes(id)), party = base.party.filter(m => p.data.actors[m.id]);
    return known.length === base.troops.length && party.length === base.party.length && party.length && p.maps[base.map] ? base : { ...defaultTrial(p, known.length ? known : [troops[0]]), ...(party.length ? { party } : {}) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved, p.data, p.maps]);
  const run = useSimulation(p, trial, fights), set = (x: Trial) => { setWork({ trial: x }); };
  if (!trial) return <div className="page-scroll"><p className="empty">{t(T.none)}</p></div>;
  return <div className="work"><Setup trial={trial} set={set} /><div className="sim-results"><Results run={run} trial={trial} set={set} /></div></div>;
}
