// Revisa los valores contra sus descriptores: tipo, rango, opciones y claves que nadie conoce. En un formulario nada de esto
// puede pasar, así que `validate` no lo mira; quien escribe el proyecto de otra forma (un agente) sí lo necesita.
import { EFFECTS } from './descriptors/battle';
import { CONDITIONS, EVENT_FIELDS, PAGE_FIELDS, ROUTE_STEPS } from './descriptors/events';
import { CUES, DOCS, MANIFEST_FIELDS, META_FIELDS, SHAPES } from './descriptors/system';
import { l, type Field, type Fields, type L } from './fields';
import type { DocName, Project } from './project';
import { commandsOf, type Path } from './walk';

export interface Misfit { path: Path; text: L }
type Bag = Record<string, unknown>;
type Variants = Readonly<Record<string, { fields: Fields }>>;
const isBag = (v: unknown): v is Bag => !!v && typeof v === 'object' && !Array.isArray(v);
const DIRS = ['up', 'down', 'left', 'right'];
const quote = (v: unknown): string => { const s = JSON.stringify(v) ?? String(v); return s.length > 60 ? `${s.slice(0, 57)}…` : s; };

class Check {
  readonly out: Misfit[] = [];
  private readonly commands: Variants;
  constructor(p: Pick<Project, 'plugins'>) { this.commands = commandsOf(p); }

  private bad(path: Path, es: string, en: string) { this.out.push({ path, text: l(es, en) }); }
  private wants(path: Path, v: unknown, es: string, en: string) { this.bad(path, `se esperaba ${es} y hay ${quote(v)}`, `expected ${en}, got ${quote(v)}`); }

  /** `tag`: la clave que dice qué variante es, que no está entre sus campos. `must`: lo obligatorio tiene que estar. */
  fields(fields: Fields, v: unknown, path: Path, tag = '', must = false) {
    if (!isBag(v)) { this.wants(path, v, 'un objeto', 'an object'); return; }
    for (const k of Object.keys(v)) if (k !== tag && !Object.hasOwn(fields, k)) { const known = Object.keys(fields).join(', '); this.bad([...path, k], `no existe el campo «${k}»; hay: ${known || 'ninguno'}`, `unknown field “${k}”; known: ${known || 'none'}`); }
    for (const [k, f] of Object.entries(fields)) {
      if (v[k] !== undefined) this.value(f, v[k], [...path, k]);
      else if (must && !f.optional && f.kind !== 'internal' && (!f.when || f.when(v))) this.bad([...path, k], `falta «${k}»`, `“${k}” is missing`);
    }
  }
  private each(v: unknown, path: Path, one: (x: unknown, path: Path) => void) { if (Array.isArray(v)) v.forEach((x, i) => { one(x, [...path, i]); }); else this.wants(path, v, 'una lista', 'a list'); }
  private variant(all: Variants, tag: string, v: unknown, path: Path) {
    const id = isBag(v) ? v[tag] : undefined;
    if (typeof id !== 'string' || !Object.hasOwn(all, id)) { this.bad(path, `«${tag}» tiene que ser uno de: ${Object.keys(all).join(', ')}`, `“${tag}” must be one of: ${Object.keys(all).join(', ')}`); return; }
    this.fields(all[id].fields, v, path, tag, true);
    const c = v as Bag;
    if (tag === 't' && id === 'choice' && Array.isArray(c.options) && Array.isArray(c.branches) && c.options.length !== c.branches.length) this.bad(path, `hay ${c.options.length} opciones y ${c.branches.length} ramas`, `there are ${c.options.length} options and ${c.branches.length} branches`);
  }
  commandsIn(v: unknown, path: Path) { this.each(v, path, (c, at) => { this.variant(this.commands, 't', c, at); }); }

  value(f: Field, v: unknown, path: Path) {
    const string = () => { if (typeof v !== 'string') this.wants(path, v, 'un texto', 'text'); };
    switch (f.kind) {
      case 'text': case 'rich': case 'template': string(); break;
      case 'number': {
        if (typeof v !== 'number' || !Number.isFinite(v)) { this.wants(path, v, 'un número', 'a number'); break; }
        if (f.int && !Number.isInteger(v)) this.wants(path, v, 'un entero', 'an integer');
        if (f.min !== undefined && v < f.min) this.wants(path, v, `${f.min} o más`, `${f.min} or more`);
        if (f.max !== undefined && v > f.max) this.wants(path, v, `${f.max} o menos`, `${f.max} or less`);
        break;
      }
      case 'bool': if (typeof v !== 'boolean') this.wants(path, v, 'true o false', 'true or false'); break;
      case 'choice': if (!f.options.some(o => o.value === v)) { const all = f.options.map(o => quote(o.value)).join(', '); this.wants(path, v, `uno de ${all}`, `one of ${all}`); } break;
      case 'dir': if (!DIRS.includes(v as string)) this.wants(path, v, `uno de ${DIRS.join(', ')}`, `one of ${DIRS.join(', ')}`); break;
      case 'ref': if (f.ref === 'map' || f.ref === 'event' ? !Number.isInteger(v) : typeof v !== 'string') this.wants(path, v, f.ref === 'map' || f.ref === 'event' ? 'un número' : 'un id', f.ref === 'map' || f.ref === 'event' ? 'a number' : 'an id'); break;
      case 'refs': this.each(v, path, (x, at) => { if (typeof x !== 'string' && typeof x !== 'number') this.wants(at, x, 'un id', 'an id'); }); break;
      case 'formula': if (typeof v !== 'string' && typeof v !== 'number') this.wants(path, v, 'un número o una fórmula', 'a number or a formula'); break;
      case 'color': if (f.format === 'css' ? typeof v !== 'string' : f.format === 'number' ? !Number.isInteger(v) : !(Array.isArray(v) && v.length === 3 && v.every(n => typeof n === 'number'))) this.wants(path, v, f.format === 'css' ? 'un color como "#ff8800"' : f.format === 'number' ? 'un color como número' : 'tres números', f.format === 'css' ? 'a color like "#ff8800"' : f.format === 'number' ? 'a color as a number' : 'three numbers'); break;
      case 'object': this.fields(f.fields, v, path); break;
      case 'list': this.each(v, path, (x, at) => { if (Object.keys(f.fields).length) this.fields(f.fields, x, at, '', true); }); break;
      case 'numbers': this.each(v, path, (x, at) => { if (typeof x !== 'number' || !Number.isFinite(x)) this.wants(at, x, 'un número', 'a number'); }); if (f.length && Array.isArray(v) && v.length !== f.length) this.wants(path, v, `${f.length} números`, `${f.length} numbers`); break;
      case 'record': if (isBag(v)) for (const [k, x] of Object.entries(v)) this.value(f.value, x, [...path, k]); else this.wants(path, v, 'un objeto', 'an object'); break;
      case 'commands': this.commandsIn(v, path); break;
      case 'branches': this.each(v, path, (x, at) => { this.commandsIn(x, at); }); break;
      case 'options': this.each(v, path, (x, at) => { if (typeof x !== 'string') this.wants(at, x, 'un texto', 'text'); }); break;
      case 'cond': this.variant(CONDITIONS, 'k', v, path); break;
      case 'conds': this.each(v, path, (x, at) => { this.variant(CONDITIONS, 'k', x, at); }); break;
      case 'steps': this.each(v, path, (x, at) => { this.variant(ROUTE_STEPS, 'm', x, at); }); break;
      case 'effects': this.each(v, path, (x, at) => { this.variant(EFFECTS, 'e', x, at); }); break;
      case 'target': if (v !== 'this' && v !== 'player' && !Number.isInteger(v)) this.wants(path, v, '"this", "player" o el número de un evento', '"this", "player" or an event number'); break;
      case 'learn': this.each(v, path, (x, at) => { if (!Array.isArray(x) || x.length !== 2 || !Number.isInteger(x[0]) || typeof x[1] !== 'string') this.wants(at, x, '[nivel, habilidad]', '[level, skill]'); }); break;
      case 'graphic': {
        const g = isBag(v) ? v : {};
        if (!(g.kind === 'none' || (g.kind === 'char' && typeof g.key === 'string' && DIRS.includes(g.dir as string)) || (g.kind === 'tile' && Number.isInteger(g.gid)))) this.wants(path, v, '{kind:"none"}, {kind:"char",key,dir} o {kind:"tile",gid}', '{kind:"none"}, {kind:"char",key,dir} or {kind:"tile",gid}');
        break;
      }
      case 'internal': break;
    }
  }

  part(p: Project, part: Path) {
    if (part[0] === 'manifest') { this.fields(MANIFEST_FIELDS, p.manifest, part); return; }
    if (part[0] === 'maps') {
      const m = p.maps[Number(part[1])];
      if (!m) return;
      this.fields(META_FIELDS, m.meta, [...part, 'meta']);
      m.events.forEach((e, i) => {
        const at = [...part, 'events', i];
        this.fields(EVENT_FIELDS, e, at, '', true);
        if (!e.pages.length) this.bad([...at, 'pages'], 'un evento necesita al menos una página', 'an event needs at least one page');
        e.pages.forEach((g, j) => { this.fields(PAGE_FIELDS, g, [...at, 'pages', j]); });
      });
      return;
    }
    const name = part[1] as DocName, doc = DOCS[name], value = p.data[name] as unknown as Bag;
    if (doc.shape === 'one') { this.fields(doc.fields, value, part); return; }
    for (const [id, e] of Object.entries(value)) {
      this.fields(doc.fields, e, [...part, id]);
      if (name !== 'cutaways') continue;
      const c = e as { shapes: Bag[]; cues: Bag[] };
      c.shapes.forEach((s, i) => { const at = [...part, id, 'shapes', i]; if (typeof s.kind === 'string' && Object.hasOwn(SHAPES, s.kind)) this.fields((SHAPES as Variants)[s.kind].fields, s.values, [...at, 'values']); else this.bad(at, `«kind» tiene que ser uno de: ${Object.keys(SHAPES).join(', ')}`, `“kind” must be one of: ${Object.keys(SHAPES).join(', ')}`); });
      c.cues.forEach((q, i) => { const at = [...part, id, 'cues', i]; if (typeof q.do === 'string' && Object.hasOwn(CUES, q.do)) { const { do: _, at: when, ...rest } = q; if (typeof when !== 'number' && !('at' in (CUES as Variants)[q.do].fields)) this.wants([...at, 'at'], when, 'un número', 'a number'); this.fields((CUES as Variants)[q.do].fields, 'at' in (CUES as Variants)[q.do].fields ? { ...rest, at: when } : rest, at); } else this.bad(at, `«do» tiene que ser uno de: ${Object.keys(CUES).join(', ')}`, `“do” must be one of: ${Object.keys(CUES).join(', ')}`); });
    }
  }
}

/** Lo que no calza en una parte del proyecto: `['manifest']`, `['data', documento]` o `['maps', id]`. */
export function checkFields(p: Project, part: Path): Misfit[] { const c = new Check(p); c.part(p, part); return c.out; }
