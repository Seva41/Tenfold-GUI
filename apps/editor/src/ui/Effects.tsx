// Los efectos de una habilidad u objeto, uno por fila, y lo que un personaje aprende con los niveles.
import { Describe, EFFECT_GROUPS, EFFECTS, idsOf, initFields, l, type L, type Path, type Variant } from '@tenfold-studio/core';
import type { Effect } from 'tenfold-engine/battle/types';
import { Plus, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { S } from '../lib/strings';
import { useStore } from '../lib/store';
import { at, nameOf, put } from '../lib/values';
import { Icon, useProject, useT } from './bits';
import { RowTools } from './Commands';
import { FieldSet, NumberBox } from './Form';
import { Picker, type Choice } from './Picker';

const T = {
  add: l('Agregar un efecto', 'Add an effect'), none: l('No hace nada todavía', 'Does nothing yet'), learn: l('Agregar una habilidad', 'Add a skill'), level: l('Nivel', 'Level'), skill: l('Habilidad', 'Skill'),
  learnNone: l('Solo sabe atacar.', 'Only knows how to attack.'),
};
const ALL = EFFECTS as Readonly<Record<string, Variant>>;
const CHOICES = Object.entries(ALL).map(([id, v]): Choice => ({ id, label: v.label, icon: v.icon, help: v.help, group: EFFECT_GROUPS[v.group as keyof typeof EFFECT_GROUPS] }))
  .sort((a, b) => Object.values(EFFECT_GROUPS).indexOf(a.group as never) - Object.values(EFFECT_GROUPS).indexOf(b.group as never));

export function EffectList({ path, label }: { path: Path; label: L }) {
  const p = useProject(), t = useT(), lang = useStore(s => s.lang), focus = useStore(s => s.focus), words = useMemo(() => new Describe(p, lang), [p, lang]), [open, setOpen] = useState<number | null>(null), [adding, setAdding] = useState(false);
  const list = (at(p, path) ?? []) as Effect[], root = path.join('/'), set = (next: Effect[]) => { put(path, next, label); };
  const shift = (i: number, by: number) => { const next = [...list]; [next[i], next[i + by]] = [next[i + by], next[i]]; set(next); setOpen(i + by); };
  return (
    <div className="conds effects">
      {!list.length && <span className="muted">{t(T.none)}</span>}
      {list.map((e, i) => {
        const v = ALL[e.e] as Variant | undefined, on = open === i || !!focus?.startsWith(`${root}/${i}/`);
        return (
          <div key={i} className="cond-row" data-open={on || undefined}>
            <div className="cond-line">
              <button type="button" className="cmd" aria-expanded={on} onClick={() => { setOpen(on ? null : i); if (focus) useStore.setState({ focus: null }); }}><Icon name={v?.icon ?? 'puzzle'} /><span>{words.effect(e)}</span></button>
              <RowTools first={i === 0} last={i === list.length - 1} onShift={by => { shift(i, by); }} onDrop={() => { set(list.filter((_, k) => k !== i)); setOpen(null); }} />
            </div>
            {on && v && <div className="cmd-form">{v.help && <p className="help">{t(v.help)}</p>}{Object.keys(v.fields).length > 0 && <div className="grid"><FieldSet fields={v.fields} path={[...path, i]} /></div>}</div>}
          </div>
        );
      })}
      <button type="button" className="quiet add" onClick={() => { setAdding(true); }}><Plus size={14} />{t(T.add)}</button>
      {adding && <Picker title={T.add} choices={CHOICES} onClose={() => { setAdding(false); }} onPick={id => { set([...list, { e: id, ...initFields(ALL[id].fields) } as Effect]); setOpen(list.length); }} />}
    </div>
  );
}

export function LearnList({ path, label }: { path: Path; label: L }) {
  const p = useProject(), t = useT(), list = (at(p, path) ?? []) as [number, string][], ids = idsOf(p, 'skill'), max = p.data.progression.maxLevel;
  const set = (next: [number, string][]) => { put(path, next, label); }, sort = () => { const next = [...list].sort((a, b) => a[0] - b[0]); if (next.some((x, i) => x !== list[i])) set(next); };
  const spare = ids.filter(id => id !== 'attack' && !list.some(x => x[1] === id));
  return (
    <div className="rows learn">
      {!list.length && <span className="muted">{t(T.learnNone)}</span>}
      {list.map(([level, skill], i) => (
        <div className="learn-row" key={i} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) sort(); }}>
          <span className="muted">{t(T.level)}</span>
          <NumberBox field={{ kind: 'number', label: T.level, int: true, min: 1, max }} value={level} label={t(T.level)} onValue={n => { set(list.map((x, k) => (k === i ? [n ?? 1, x[1]] : x))); }} />
          <select aria-label={t(T.skill)} value={skill} onChange={e => { set(list.map((x, k) => (k === i ? [x[0], e.target.value] : x))); }}>{!ids.includes(skill) && <option value={skill}>{skill} ({t(S.missing)})</option>}{ids.map(id => <option key={id} value={id}>{nameOf(p, 'skill', id)}</option>)}</select>
          <button type="button" className="icon" aria-label={`${t(S.remove)} ${nameOf(p, 'skill', skill)}`} onClick={() => { set(list.filter((_, k) => k !== i)); }}><X size={14} /></button>
        </div>
      ))}
      {spare.length > 0 && <select value="" aria-label={t(T.learn)} onChange={e => { set([...list, [Math.min(max, (list.at(-1)?.[0] ?? 0) + 1), e.target.value]]); }}><option value="">{t(T.learn)}…</option>{spare.map(id => <option key={id} value={id}>{nameOf(p, 'skill', id)}</option>)}</select>}
    </div>
  );
}
