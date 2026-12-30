// Los lenguajes del motor en la pantalla: listas de comandos con sus ramas, condiciones, rutas y a quién se dirigen. Cada fila
// cuenta en una línea lo que hace y al abrirla muestra sus campos, que salen de su descriptor.
import { COMMAND_GROUPS, commandsOf, CONDITIONS, copyCommands, Describe, l, newCommand, readClip, ROUTE_STEPS, type AnyCmd, type Field, type L, type Path, type Variant } from '@tenfold-studio/core';
import type { RouteStep } from 'tenfold-engine/events/dsl';
import { ArrowDown, ArrowUp, Copy, MousePointerClick, Plus, Trash2, X } from 'lucide-react';
import { useMemo, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react';
import { S } from '../lib/strings';
import { change, useStore } from '../lib/store';
import { at, put } from '../lib/values';
import { setWork, useWork } from '../lib/work';
import { DIR_ICONS, Icon, useProject, useT } from './bits';
import { FieldSet } from './Form';
import { Picker, type Choice } from './Picker';

type Bag = Record<string, unknown>;
const T = {
  add: l('Agregar un comando', 'Add a command'), addShort: l('Agregar', 'Add'), empty: l('Sin comandos', 'No commands'), conds: l('Agregar una condición', 'Add a condition'), always: l('Siempre', 'Always'), edit: l('Cambiar los comandos', 'Edit the commands'), cond: l('Tipo de condición', 'Type of condition'),
  steps: l('Agregar un paso', 'Add a step'), draw: l('Dibujar en el mapa', 'Draw on the map'), drawing: l('Dibujando…', 'Drawing…'), noSteps: l('Sin pasos. Usa las flechas o dibuja la ruta en el mapa.', 'No steps. Use the arrows or draw the route on the map.'), clear: l('Vaciar', 'Clear'), option: l('Opción', 'Option'), addOption: l('Agregar una opción', 'Add an option'), when: (s: string): L => l(`Si elige «${s}»`, `If “${s}” is chosen`),
  player: l('El jugador', 'The player'), self: l('Este evento', 'This event'), other: (n: string | number): L => l(`Evento ${n}`, `Event ${n}`),
} satisfies Record<string, L | ((s: never) => L)>;

/** Los campos de un comando que son otra lista de comandos: van a la vista, no en el formulario. */
const isBranch = (f: Field) => f.kind === 'commands' || f.kind === 'branches';
export const useDescribe = (map?: number) => { const p = useProject(), lang = useStore(s => s.lang); return useMemo(() => new Describe(p, lang, map), [p, lang, map]); };
const mapOf = (path: Path) => (path[0] === 'maps' ? Number(path[1]) : undefined);
const focusOn = (key: string) => { requestAnimationFrame(() => { document.querySelector<HTMLElement>(`[data-cmd="${CSS.escape(key)}"]`)?.focus(); }); };

export function CommandList({ path, title }: { path: Path; title?: string }) {
  const p = useProject(), t = useT(), all = useMemo(() => commandsOf(p), [p.plugins]), words = useDescribe(mapOf(path)), open = useWork(s => s.cmd), [adding, setAdding] = useState<number | null>(null); // eslint-disable-line react-hooks/exhaustive-deps
  const list = (at(p, path) ?? []) as AnyCmd[], choices = useMemo(() => Object.entries(all).map(([id, v]): Choice => ({ id, label: v.label, icon: v.icon, help: v.help, group: COMMAND_GROUPS[v.group as keyof typeof COMMAND_GROUPS] })).sort((a, b) => { const g = Object.values(COMMAND_GROUPS); return g.indexOf(a.group as never) - g.indexOf(b.group as never); }), [all]);
  const set = (next: readonly AnyCmd[]) => { put(path, next, T.edit); };
  const insert = (i: number, more: readonly AnyCmd[]) => { set([...list.slice(0, i), ...more, ...list.slice(i)]); const key = [...path, i].join('/'); setWork({ cmd: key }); focusOn(key); };
  const drop = (i: number) => { set(list.filter((_, k) => k !== i)); setWork({ cmd: null }); if (list.length > 1) focusOn([...path, Math.min(i, list.length - 2)].join('/')); };
  const shift = (i: number, by: number) => { const j = i + by; if (j < 0 || j >= list.length) return; const next = [...list]; [next[i], next[j]] = [next[j], next[i]]; set(next); const key = [...path, j].join('/'); if (open === [...path, i].join('/')) setWork({ cmd: key }); focusOn(key); };
  const keys = (e: KeyboardEvent, i: number) => {
    const run = e.altKey && e.key === 'ArrowUp' ? () => { shift(i, -1); } : e.altKey && e.key === 'ArrowDown' ? () => { shift(i, 1); } : e.key === 'Delete' || e.key === 'Backspace' ? () => { drop(i); } : (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd' ? () => { insert(i + 1, [structuredClone(list[i])]); } : e.key === 'Insert' ? () => { setAdding(i + 1); } : null;
    if (run) { e.preventDefault(); e.stopPropagation(); run(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const rows = [...e.currentTarget.closest('.event-cmds, .common-cmds')?.querySelectorAll<HTMLElement>('[data-cmd]') ?? []], k = rows.indexOf(e.currentTarget as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1); rows[k]?.focus(); }
  };
  const copy = (e: ClipboardEvent, i: number) => { e.preventDefault(); e.stopPropagation(); e.clipboardData.setData('text/plain', copyCommands([list[i]])); if (e.type === 'cut') drop(i); };
  const paste = (e: ClipboardEvent, i: number) => { const clip = readClip(e.clipboardData.getData('text/plain')); if (clip?.tenfold === 'commands') { e.preventDefault(); e.stopPropagation(); insert(i, clip.cmds); } };
  return (
    <div className="cmds">
      {title && <span className="branch-title">{title}</span>}
      <ol>
        {list.map((c, i) => {
          const key = [...path, i].join('/'), v = all[c.t] as Variant | undefined, on = open === key;
          return (
            <li key={i} data-open={on || undefined}>
              <button type="button" className="cmd" data-cmd={key} aria-expanded={on} onClick={() => { setWork({ cmd: on ? null : key, aim: null }); }} onKeyDown={e => { keys(e, i); }} onCopy={e => { copy(e, i); }} onCut={e => { copy(e, i); }} onPaste={e => { paste(e, i + 1); }}><Icon name={v?.icon ?? 'ban'} /><span>{v ? words.variant(v, c as unknown as Bag) : c.t}</span></button>
              {on && <CommandForm path={[...path, i]} v={v} first={i === 0} last={i === list.length - 1} onShift={by => { shift(i, by); }} onDrop={() => { drop(i); }} onCopy={() => { insert(i + 1, [structuredClone(c)]); }} />}
              {v && <Branches path={[...path, i]} v={v} />}
            </li>
          );
        })}
      </ol>
      <button type="button" className="quiet add" onClick={() => { setAdding(list.length); }} onPaste={e => { paste(e, list.length); }}><Plus size={14} />{t(title ? T.addShort : T.add)}</button>
      {adding !== null && <Picker title={T.add} choices={choices} onClose={() => { setAdding(null); }} onPick={id => { insert(adding, [newCommand(id, all[id])]); }} />}
    </div>
  );
}

export function RowTools({ first, last, onShift, onDrop, onCopy }: { first: boolean; last: boolean; onShift: (by: number) => void; onDrop: () => void; onCopy?: () => void }) {
  const t = useT(), b = (label: L, icon: ReactNode, run: () => void, off = false) => <button type="button" className="icon" aria-label={t(label)} title={t(label)} disabled={off} onClick={run}>{icon}</button>;
  return <span className="row-tools">{b(S.up, <ArrowUp size={14} />, () => { onShift(-1); }, first)}{b(S.down, <ArrowDown size={14} />, () => { onShift(1); }, last)}{onCopy && b(S.copy, <Copy size={14} />, onCopy)}{b(S.del, <Trash2 size={14} />, onDrop)}</span>;
}
function CommandForm({ path, v, ...tools }: { path: Path; v?: Variant } & Parameters<typeof RowTools>[0]) {
  const t = useT(), shown = v ? Object.entries(v.fields).filter(([, f]) => !isBranch(f) && f.kind !== 'internal') : [];
  return (
    <div className="cmd-form">
      <div className="cmd-head"><strong>{v ? t(v.label) : ''}</strong><RowTools {...tools} /></div>
      {v?.help && <p className="help">{t(v.help)}</p>}
      {v && shown.length > 0 && <div className="grid"><FieldSet fields={v.fields} path={path} skip={Object.keys(v.fields).filter(k => isBranch(v.fields[k]))} /></div>}
    </div>
  );
}
function Branches({ path, v }: { path: Path; v: Variant }) {
  const p = useProject(), t = useT(), owner = at(p, path) as Bag | undefined;
  if (!owner) return null;
  const out = Object.entries(v.fields).flatMap(([k, f]): ReactNode[] => {
    if (f.kind === 'commands' && (f.when?.(owner) ?? true)) return [<CommandList key={k} path={[...path, k]} title={t(f.label)} />];
    return f.kind === 'branches' ? ((owner.options ?? []) as string[]).map((o, i) => <CommandList key={`${k}${i}`} path={[...path, k, i]} title={t(T.when(o || `${i + 1}`))} />) : [];
  });
  return out.length ? <div className="branches">{out}</div> : null;
}

// ---------- Condiciones ----------

const CONDS = CONDITIONS as Readonly<Record<string, Variant>>, COND_CHOICES = Object.entries(CONDS).map(([id, v]): Choice => ({ id, label: v.label, icon: v.icon }));
const newCond = (k: string): Bag => { const { t: _, ...rest } = newCommand('', CONDS[k]) as unknown as Bag; return { k, ...rest }; };
export function CondForm({ path, label }: { path: Path; label: L }) {
  const p = useProject(), t = useT(), c = at(p, path) as Bag | undefined, k = String(c?.k ?? 'flag'), v = CONDS[k];
  return (
    <div className="cond">
      <select aria-label={t(T.cond)} value={k} onChange={e => { put(path, newCond(e.target.value), label); }}>{COND_CHOICES.map(x => <option key={x.id} value={x.id}>{t(x.label)}</option>)}</select>
      {v && c && <div className="grid"><FieldSet fields={v.fields} path={path} /></div>}
    </div>
  );
}
export function CondList({ path, label }: { path: Path; label: L }) {
  const p = useProject(), t = useT(), words = useDescribe(mapOf(path)), focus = useStore(s => s.focus), [open, setOpen] = useState<number | null>(null), [adding, setAdding] = useState(false), list = (at(p, path) ?? []) as Bag[], root = path.join('/');
  return (
    <div className="conds">
      {!list.length && <span className="muted">{t(T.always)}</span>}
      {list.map((c, i) => { const on = open === i || !!focus?.startsWith(`${root}/${i}/`); return <div key={i} className="cond-row" data-open={on || undefined}><div className="cond-line"><button type="button" className="cmd" aria-expanded={on} onClick={() => { setOpen(on ? null : i); if (focus) useStore.setState({ focus: null }); }}><Icon name={CONDS[String(c.k)]?.icon ?? 'ban'} /><span>{words.cond(c)}</span></button><button type="button" className="icon" aria-label={`${t(S.remove)}: ${words.cond(c)}`} onClick={() => { put(path, list.filter((_, k) => k !== i), label); setOpen(null); }}><X size={14} /></button></div>{on && <CondForm path={[...path, i]} label={label} />}</div>; })}
      <button type="button" className="quiet add" onClick={() => { setAdding(true); }}><Plus size={14} />{t(T.conds)}</button>
      {adding && <Picker title={T.conds} choices={COND_CHOICES} onClose={() => { setAdding(false); }} onPick={k => { put(path, [...list, newCond(k)], label); setOpen(list.length); }} />}
    </div>
  );
}

// ---------- Opciones, rutas y objetivos ----------

/** Las opciones de una elección, cada una con su rama. */
export function Options({ path, label }: { path: Path; label: L }) {
  const p = useProject(), t = useT(), owner = path.slice(0, -1), c = at(p, owner) as { options: string[]; branches: AnyCmd[][] };
  const both = (options: string[], branches: AnyCmd[][], key?: string) => { change(S.changeField(label), q => { Object.assign(at(q, owner) as Bag, { options, branches }); }, key); };
  const pad = c.options.map((_, i) => c.branches[i] ?? []);
  return (
    <div className="rows options">
      {c.options.map((o, i) => <div className="option" key={i}><input aria-label={`${t(T.option)} ${i + 1}`} value={o} onChange={e => { both(c.options.map((x, k) => (k === i ? e.target.value : x)), pad, `${path.join('/')}/${i}`); }} /><button type="button" className="icon" aria-label={`${t(S.remove)} ${o}`} disabled={c.options.length < 2} onClick={() => { both(c.options.filter((_, k) => k !== i), pad.filter((_, k) => k !== i)); }}><X size={14} /></button></div>)}
      <button type="button" className="quiet add" disabled={c.options.length >= 8} onClick={() => { both([...c.options, ''], [...pad, []]); }}><Plus size={14} />{t(T.addOption)}</button>
    </div>
  );
}

const STEPS = ROUTE_STEPS as Readonly<Record<string, Variant>>, STEP_CHOICES = Object.entries(STEPS).map(([id, v]): Choice => ({ id, label: v.label, icon: v.icon }));
export function Steps({ path, label }: { path: Path; label: L }) {
  const p = useProject(), t = useT(), words = useDescribe(), aim = useWork(s => s.aim), [sel, setSel] = useState<number | null>(null), [adding, setAdding] = useState(false), list = (at(p, path) ?? []) as RouteStep[];
  const set = (next: RouteStep[]) => { put(path, next, label); }, drawing = aim?.kind === 'route' && aim.path.join('/') === path.join('/'), picked = sel === null ? undefined : list[sel];
  return (
    <div className="route">
      <div className="steps">{list.map((s, i) => { const D = s.m === 'move' ? DIR_ICONS[s.dir] : null; return <button key={i} type="button" className="step" aria-pressed={sel === i} onClick={() => { setSel(sel === i ? null : i); }} onKeyDown={e => { if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); set(list.filter((_, k) => k !== i)); setSel(null); } }}>{D ? <D size={14} aria-label={words.steps([s])} /> : words.steps([s])}</button>; })}{!list.length && <span className="muted">{t(T.noSteps)}</span>}</div>
      {picked && sel !== null && <div className="step-form"><div className="grid"><FieldSet fields={STEPS[picked.m].fields} path={[...path, sel]} /></div><RowTools first={sel === 0} last={sel === list.length - 1} onDrop={() => { set(list.filter((_, k) => k !== sel)); setSel(null); }} onShift={by => { const n = [...list]; [n[sel], n[sel + by]] = [n[sel + by], n[sel]]; set(n); setSel(sel + by); }} /></div>}
      <div className="route-tools">
        <span className="segments">{(['up', 'down', 'left', 'right'] as const).map(d => { const D = DIR_ICONS[d]; return <button key={d} type="button" aria-label={`${t(STEPS.move.label)}: ${d}`} onClick={() => { set([...list, { m: 'move', dir: d }]); }}><D size={14} /></button>; })}</span>
        <button type="button" className="quiet" onClick={() => { setAdding(true); }}><Plus size={14} />{t(T.steps)}</button>
        {path[0] === 'maps' && <button type="button" className="quiet" aria-pressed={drawing} onClick={() => { setWork({ aim: drawing ? null : { kind: 'route', path } }); }}><MousePointerClick size={14} />{t(drawing ? T.drawing : T.draw)}</button>}
        {list.length > 0 && <button type="button" className="quiet" onClick={() => { set([]); setSel(null); }}>{t(T.clear)}</button>}
      </div>
      {adding && <Picker title={T.steps} choices={STEP_CHOICES} onClose={() => { setAdding(false); }} onPick={m => { const { t: _, ...rest } = newCommand('', STEPS[m]) as unknown as Bag; set([...list, { m, ...rest } as RouteStep]); setSel(list.length); }} />}
    </div>
  );
}

export function TargetSelect({ path, id, label }: { path: Path; id: string; label: L }) {
  const p = useProject(), t = useT(), v = at(p, path) as string | number, events = p.maps[mapOf(path) ?? -1]?.events ?? [];
  return (
    <select id={id} value={String(v)} onChange={e => { const x = e.target.value; put(path, x === 'player' || x === 'this' ? x : Number(x), label); }}>
      <option value="this">{t(T.self)}</option><option value="player">{t(T.player)}</option>
      {typeof v === 'number' && !events.some(e => e.id === v) && <option value={v}>{t(T.other(v))}</option>}
      {events.map(e => <option key={e.id} value={e.id}>{e.name || t(T.other(e.id))}</option>)}
    </select>
  );
}
