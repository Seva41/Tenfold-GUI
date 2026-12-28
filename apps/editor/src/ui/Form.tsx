// El formulario de cualquier ficha, armado con su descriptor: un campo nuevo en `core` aparece aquí solo. Lo común se ve
// siempre y lo demás va en «Avanzado», con una marca si algo cambió respecto de fábrica.
import { checkFormula, idsOf, initOf, type Expr, type Field, type Fields, type Path, type RefKind } from '@tenfold-gui/core';
import { ChevronRight, Plus, RotateCcw, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { S } from '../lib/strings';
import { change, useStore } from '../lib/store';
import { at, choicesOf, factoryAt, isChanged, nameOf, put } from '../lib/values';
import { DIR_ICONS, MapPicture, useProject, useT } from './bits';
import { CommandList, CondForm, CondList, Options, Steps, TargetSelect } from './Commands';
import { GraphicButton } from './Graphic';
import { Rich } from './Rich';

type Of<K extends Field['kind']> = Extract<Field, { kind: K }>;
interface Ctl<F extends Field = Field> { field: F; value: unknown; path: Path; id: string }
type Bag = Record<string, unknown>;

/** Un número mientras se escribe: el proyecto solo recibe lo que ya es un número válido. */
function NumberBox({ field, value, onValue, id, label }: { field: Of<'number'>; value: number | undefined; onValue: (n: number | undefined) => void; id?: string; label?: string }) {
  const scale = field.unit === 'percent' ? 100 : field.unit === 'frames' ? 1 / 60 : 1, from = field.ordinal ? 1 : 0, t = useT();
  const shown = value === undefined ? '' : String(Math.round((value * scale + from) * 10000) / 10000), [text, setText] = useState(shown), [bad, setBad] = useState(false), editing = useRef(false);
  useEffect(() => { if (!editing.current) { setText(shown); setBad(false); } }, [shown]);
  const lo = field.min, hi = field.max;
  const commit = (raw: string, final: boolean) => {
    if (raw.trim() === '' && field.optional) { setBad(false); onValue(undefined); return; }
    let n = (Number(raw.replace(',', '.')) - from) / scale;
    if (raw.trim() === '' || !Number.isFinite(n)) { setBad(true); return; }
    if (field.int) n = Math.round(n);
    const ok = (lo === undefined || n >= lo) && (hi === undefined || n <= hi);
    setBad(!ok);
    if (ok) onValue(n); else if (final) onValue(Math.min(hi ?? n, Math.max(lo ?? n, n)));
  };
  const step = (dir: number) => { const n = (value ?? field.init ?? 0) + dir * (field.step ?? (field.unit === 'percent' ? 0.01 : 1)); const c = Math.round(Math.min(hi ?? n, Math.max(lo ?? n, n)) * 1e6) / 1e6; onValue(c); setText(String(Math.round((c * scale + from) * 10000) / 10000)); setBad(false); };
  const unit = field.unit && { percent: '%', frames: 's', ms: 'ms', px: 'px', s: 's' }[field.unit];
  return (
    <span className="number" data-bad={bad || undefined}>
      <input id={id} aria-label={label} inputMode="decimal" value={text} placeholder={field.placeholder ? t(field.placeholder) : field.optional && field.init !== undefined ? String(field.init * scale) : undefined} aria-invalid={bad}
        onFocus={() => { editing.current = true; }} onChange={e => { setText(e.target.value); commit(e.target.value, false); }}
        onBlur={e => { editing.current = false; commit(e.target.value, true); setText(shown); setBad(false); }}
        onKeyDown={e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); step(e.key === 'ArrowUp' ? 1 : -1); } }} />
      {unit && <span className="unit">{unit}</span>}
    </span>
  );
}

function RefSelect({ kind, value, optional, onValue, id, label, exclude = [] }: { kind: RefKind; value: string | number | undefined; optional?: boolean; onValue: (v: string) => void; id?: string; label?: string; exclude?: readonly string[] }) {
  const p = useProject(), assets = useStore(s => s.assets), t = useT(), ids = choicesOf(p, kind, assets).filter(x => !exclude.includes(x)), v = value === undefined || value === 0 ? '' : String(value);
  return (
    <select id={id} aria-label={label} value={v} onChange={e => { onValue(e.target.value); }}>
      {(optional || v === '') && <option value="">{t(optional ? S.none : S.choose)}</option>}
      {v !== '' && !ids.includes(v) && <option value={v}>{v} ({t(S.missing)})</option>}
      {ids.map(x => <option key={x} value={x}>{nameOf(p, kind, x)}</option>)}
    </select>
  );
}

const hex = (n: number) => `#${(n >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
function Color({ field, value, path, id }: Ctl<Of<'color'>>) {
  const t = useT();
  const css = field.format === 'number' ? hex(Number(value ?? field.init ?? 0)) : field.format === 'rgb' ? `#${((value ?? field.init ?? [0, 0, 0]) as number[]).map(n => n.toString(16).padStart(2, '0')).join('')}` : String(value ?? field.init ?? '#000000');
  const set = (v: string) => { put(path, field.format === 'number' ? Number.parseInt(v.slice(1), 16) : field.format === 'rgb' ? [1, 3, 5].map(i => Number.parseInt(v.slice(i, i + 2), 16)) : v, field.label); };
  const [text, setText] = useState(css);
  useEffect(() => { setText(css); }, [css]);
  return <span className="color"><input type="color" value={/^#[0-9a-f]{6}$/i.test(css) ? css : '#000000'} onChange={e => { set(e.target.value); }} aria-label={t(field.label)} /><input id={id} value={text} spellCheck={false} onChange={e => { setText(e.target.value); if (/^#[0-9a-f]{6}$/i.test(e.target.value)) set(e.target.value.toLowerCase()); }} onBlur={() => { setText(css); }} /></span>;
}

function Formula({ field, value, path, id }: Ctl<Of<'formula'>>) {
  const e = checkFormula(value as Expr, field.vars);
  return <><input id={id} className="formula" spellCheck={false} value={String(value ?? '')} aria-invalid={!!e} onChange={x => { const v = x.target.value; put(path, v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : v, field.label); }} /><span className="hint">{field.vars.join(', ')}</span></>;
}

function Refs({ field, value, path }: Ctl<Of<'refs'>>) {
  const p = useProject(), t = useT(), ids = (value ?? []) as string[];
  return (
    <div className="chips">
      {ids.map((x, i) => <span className="chip" key={`${x}${i}`}>{nameOf(p, field.ref, x)}<button type="button" aria-label={`${t(S.remove)} ${nameOf(p, field.ref, x)}`} onClick={() => { put(path, ids.filter((_, k) => k !== i), field.label); }}><X size={12} /></button></span>)}
      <RefSelect kind={field.ref} value="" label={t(S.add)} exclude={ids} onValue={v => { if (v) put(path, [...ids, v], field.label); }} />
    </div>
  );
}

/** Un nombre que se inventa al escribirlo (interruptores, variables): sugiere los que ya se usan. */
function FreeRef({ field, value, path, id }: Ctl<Of<'ref'>>) {
  const p = useProject(), known = useMemo(() => [...new Set([...(field.ref === 'self' ? ['A', 'B', 'C', 'D'] : []), ...idsOf(p, field.ref)])], [p, field.ref]);
  return <><input id={id} list={`${id}-known`} spellCheck={false} value={String(value ?? '')} onChange={e => { put(path, e.target.value === '' && field.optional ? undefined : e.target.value, field.label); }} /><datalist id={`${id}-known`}>{known.filter(k => k !== value).map(k => <option key={k} value={k} />)}</datalist></>;
}

/** Un lugar del juego: se elige haciendo clic en su mapa. */
function Place({ path }: { path: Path }) {
  const p = useProject(), t = useT(), { map, x, y } = at(p, path) as { map: number; x: number; y: number }, m = p.maps[map]?.meta;
  if (!m) return null;
  return <div className="field" data-wide><p className="muted">{t(S.pickCell)}</p><div className="picker" style={{ maxWidth: `min(100%, ${Math.round(420 * m.width / m.height)}px)` }}><MapPicture id={map} label={m.name} pin={{ x, y }} onCell={(cx, cy) => { change(S.changeField(S.place), q => { Object.assign(at(q, path) as Bag, { x: cx, y: cy }); }); }} /></div></div>;
}

function RecordRows({ field, value, path }: Ctl<Of<'record'>>) {
  const p = useProject(), t = useT(), bag = (value ?? {}) as Bag, [name, setName] = useState('');
  const add = (k: string) => { if (k && !(k in bag)) put([...path, k], initOf(field.value), field.label); };
  return (
    <div className="rows">
      {Object.entries(bag).map(([k]) => (
        <div className="record" key={k}>
          <span>{field.key === 'text' ? k : nameOf(p, field.key, k)}</span>
          <Control field={field.value} path={[...path, k]} id={`${path.join('-')}-${k}`} />
          <button type="button" className="icon" aria-label={`${t(S.remove)} ${k}`} onClick={() => { put([...path, k], undefined, field.label); }}><X size={14} /></button>
        </div>
      ))}
      {field.key === 'text'
        ? <form className="inline" onSubmit={e => { e.preventDefault(); add(name.trim()); setName(''); }}><input value={name} aria-label={t(S.add)} onChange={e => { setName(e.target.value); }} /><button type="submit" disabled={!name.trim()}>{t(S.add)}</button></form>
        : <RefSelect kind={field.key} value="" label={t(S.add)} exclude={Object.keys(bag)} onValue={add} />}
    </div>
  );
}

function ListRows({ field, value, path }: Ctl<Of<'list'>>) {
  const t = useT(), rows = (value ?? []) as unknown[];
  return (
    <div className="rows">
      {rows.map((_, i) => <div className="list-row" key={i}><div className="grid"><FieldSet fields={field.fields} path={[...path, i]} /></div><button type="button" className="icon" aria-label={t(S.remove)} onClick={() => { put([...path, i], undefined, field.label); }}><X size={14} /></button></div>)}
      <button type="button" className="quiet" onClick={() => { put(path, [...rows, Object.fromEntries(Object.entries(field.fields).filter(([, f]) => !f.optional).map(([k, f]) => [k, initOf(f)]))], field.label); }}><Plus size={14} />{t(S.add)}</button>
    </div>
  );
}

function Numbers({ field, value, path }: Ctl<Of<'numbers'>>) {
  const t = useT(), list = (value ?? field.init ?? []) as number[], one: Of<'number'> = { kind: 'number', label: field.label };
  return (
    <div className="chips">
      {list.map((n, i) => <span className="numbers" key={i}>{field.labels?.[i] && <span className="unit">{t(field.labels[i])}</span>}<NumberBox field={one} value={n} label={`${t(field.label)} ${i + 1}`} onValue={v => { put(path, list.map((x, k) => (k === i ? v ?? 0 : x)), field.label); }} />
        {!field.length && <button type="button" className="icon" aria-label={`${t(S.remove)} ${n}`} onClick={() => { put(path, list.filter((_, k) => k !== i), field.label); }}><X size={14} /></button>}</span>)}
      {!field.length && <button type="button" className="quiet" onClick={() => { put(path, [...list, 0], field.label); }}><Plus size={14} />{t(S.add)}</button>}
    </div>
  );
}

function Control({ field, path, id }: { field: Field; path: Path; id: string }) {
  const project = useProject(), t = useT(), value = at(project, path), set = (v: unknown) => { put(path, v, field.label); };
  switch (field.kind) {
    case 'text': case 'template': {
      const p = { id, value: String(value ?? ''), placeholder: field.placeholder && t(field.placeholder), onChange: (e: { target: { value: string } }) => { set(e.target.value === '' && field.optional ? undefined : e.target.value); } };
      return field.kind === 'text' && field.multiline ? <textarea rows={3} {...p} /> : <input {...p} maxLength={field.kind === 'text' ? field.max : undefined} />;
    }
    case 'rich': return <Rich id={id} value={String(value ?? '')} onValue={v => { set(v === '' && field.optional ? undefined : v); }} />;
    case 'number': return <NumberBox id={id} field={field} value={value as number | undefined} onValue={set} />;
    case 'bool': return <input id={id} type="checkbox" role="switch" checked={!!(value ?? field.init)} onChange={e => { set(e.target.checked); }} />;
    case 'choice': return <select id={id} value={String(value ?? field.init)} onChange={e => { set(field.options.find(o => String(o.value) === e.target.value)!.value); }}>{field.options.map(o => <option key={o.value} value={o.value}>{t(o.label)}</option>)}</select>;
    case 'dir': return <span className="segments" role="radiogroup" id={id}>{(['up', 'down', 'left', 'right'] as const).map(d => { const D = DIR_ICONS[d]; return <button key={d} type="button" role="radio" aria-checked={value === d} aria-label={t(DIRS[d])} onClick={() => { set(d); }}><D size={14} /></button>; })}</span>;
    case 'ref': if (field.free) return <FreeRef {...{ field, value, path, id }} />; return <RefSelect id={id} kind={field.ref} value={value as string} optional={field.optional} onValue={v => { set(v === '' ? (field.optional ? undefined : initOf(field)) : typeof value === 'number' || field.ref === 'map' ? Number(v) : v); }} />;
    case 'refs': return <Refs {...{ field, value, path, id }} />;
    case 'formula': return <Formula {...{ field, value, path, id }} />;
    case 'color': return <Color {...{ field, value, path, id }} />;
    case 'record': return <RecordRows {...{ field, value, path, id }} />;
    case 'list': return <ListRows {...{ field, value, path, id }} />;
    case 'numbers': return <Numbers {...{ field, value, path, id }} />;
    case 'object': return <div className="grid nested"><FieldSet fields={field.fields} path={path} /></div>;
    case 'commands': return <CommandList path={path} />;
    case 'conds': return <CondList path={path} label={field.label} />;
    case 'cond': return value === undefined ? <button type="button" className="quiet" id={id} onClick={() => { set(initOf(field)); }}><Plus size={14} />{t(S.add)}</button> : <CondForm path={path} label={field.label} />;
    case 'steps': return <Steps path={path} label={field.label} />;
    case 'options': return <Options path={path} label={field.label} />;
    case 'target': return <TargetSelect path={path} id={id} label={field.label} />;
    case 'graphic': return <GraphicButton path={path} label={field.label} />;
    // Los efectos de una habilidad y lo que aprende un personaje van con sus secciones.
    default: return null;
  }
}
const DIRS = { up: { es: 'Arriba', en: 'Up' }, down: { es: 'Abajo', en: 'Down' }, left: { es: 'Izquierda', en: 'Left' }, right: { es: 'Derecha', en: 'Right' } };
const WIDE: ReadonlySet<Field['kind']> = new Set<Field['kind']>(['rich', 'object', 'list', 'record', 'refs', 'commands', 'conds', 'cond', 'steps', 'options']);

function Row({ field, name, path }: { field: Field; name: string; path: Path }) {
  const project = useProject(), t = useT(), id = useId(), key = path.join('/'), focus = useStore(s => s.focus === key), ref = useRef<HTMLDivElement>(null);
  const value = at(project, path), base = factoryAt(project, path, field), changed = (field.advanced || field.optional) && isChanged(field, value, base);
  useEffect(() => { if (focus) { ref.current?.scrollIntoView({ block: 'nearest' }); ref.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus(); } }, [focus]);
  return (
    <div ref={ref} className="field" data-kind={field.kind} data-wide={WIDE.has(field.kind) || (field.kind === 'text' && field.multiline) || undefined} data-focus={focus || undefined} data-field={name}>
      <div className="field-head"><label htmlFor={id}>{t(field.label)}</label>{changed && <button type="button" className="restore" title={t(S.restore)} aria-label={`${t(S.restore)}: ${t(field.label)}`} onClick={() => { put(path, base, field.label); }}><RotateCcw size={12} /></button>}</div>
      <Control field={field} path={path} id={id} />
      {field.help && <p className="help">{t(field.help)}</p>}
    </div>
  );
}

/** Los campos de una ficha. `skip`: los que la pantalla muestra a su manera. */
export function FieldSet({ fields, path, skip = [] }: { fields: Fields; path: Path; skip?: readonly string[] }) {
  const project = useProject(), t = useT(), owner = (at(project, path) ?? {}) as Bag, focus = useStore(s => s.focus), root = path.join('/');
  const list = Object.entries(fields).filter(([k, f]) => f.kind !== 'internal' && !skip.includes(k) && (f.when?.(owner) ?? true)), plain = list.filter(([, f]) => !f.advanced), more = list.filter(([, f]) => f.advanced);
  const wanted = more.some(([k]) => focus === `${root}/${k}` || focus?.startsWith(`${root}/${k}/`)), [open, setOpen] = useState(false);
  const changed = more.some(([k, f]) => isChanged(f, owner[k], factoryAt(project, [...path, k], f)));
  const row = ([k, f]: [string, Field]) => <Row key={k} field={f} name={k} path={[...path, k]} />;
  return (
    <>
      {fields.map?.kind === 'ref' && fields.map.ref === 'map' && 'x' in fields && 'y' in fields && !skip.includes('map') && <Place path={path} />}
      {plain.map(row)}
      {more.length > 0 && (
        <details open={open || wanted} onToggle={e => { setOpen(e.currentTarget.open); }}>
          <summary><ChevronRight size={14} />{t(S.advanced)}{changed && <span className="dot" title={t(S.changed)} />}</summary>
          <div className="grid">{more.map(row)}</div>
        </details>
      )}
    </>
  );
}
