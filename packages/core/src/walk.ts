// Recorre un proyecto campo por campo siguiendo los descriptores. De aquí salen la revisión, «dónde se usa», el cambio de
// nombre de un id y la búsqueda: un campo nuevo en un descriptor entra solo en todos.
import { EFFECTS } from './descriptors/battle';
import { COMMANDS, CONDITIONS, EVENT_FIELDS, PAGE_FIELDS, ROUTE_STEPS } from './descriptors/events';
import { CUES, DOC_NAMES, DOCS, MANIFEST_FIELDS, META_FIELDS, SHAPES } from './descriptors/system';
import { f, l, type Field, type Fields, type RefKind, type Variant } from './fields';
import { mapIds, type DocName, type PluginCommand, type PluginManifest, type Project } from './project';

export type Path = readonly (string | number)[];
type Bag = Record<string, unknown>;

/** Un valor del proyecto con su campo. `set` lo cambia en el lugar. */
export interface Spot { field: Field; value: unknown; path: Path; owner: Bag; set: (v: unknown) => void }
export type Visit = (s: Spot) => void;

const isBag = (v: unknown): v is Bag => !!v && typeof v === 'object' && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Un campo declarado en un `plugin.json`, como descriptor. Uno mal escrito queda como texto. */
export function pluginField(raw: unknown, key: string): Field {
  const r = isBag(raw) ? raw : {}, text = typeof r.label === 'string' ? r.label : key, label = l(text, text), optional = r.optional === true;
  switch (r.kind) {
    case 'number': return f.num(label, Number(r.init) || 0, { optional });
    case 'bool': return f.bool(label, r.init === true, { optional });
    case 'choice': {
      const options = list(r.options).map(o => (isBag(o) ? { value: String(o.value), label: l(String(o.label ?? o.value), String(o.label ?? o.value)) } : { value: String(o), label: l(String(o), String(o)) }));
      return options.length ? f.choice(label, options, { optional }) : f.text(label, { optional });
    }
    case 'ref': return f.ref(label, String(r.ref) as RefKind, { optional });
    case 'rich': return f.rich(label, { optional });
    case 'dir': return f.dir(label, { optional });
    case 'commands': case 'cond': case 'target': return f.is(r.kind, label, { optional });
    default: return f.text(label, { optional, init: typeof r.init === 'string' ? r.init : '', ...(r.multiline === true ? { multiline: true } : {}) });
  }
}
export function pluginVariant(plugin: PluginManifest, c: PluginCommand): Variant {
  const both = (s: string) => l(s, s);
  return { label: both(c.label), icon: c.icon ?? 'puzzle', group: 'plugin', help: c.help ? both(c.help) : both(plugin.name), summary: both(c.summary ?? c.label), fields: Object.fromEntries(Object.entries(c.fields ?? {}).map(([k, v]) => [k, pluginField(v, k)])) };
}

/** Todos los comandos que un proyecto puede usar: los del motor, los del reproductor y los de sus plugins. */
export function commandsOf(p: Pick<Project, 'plugins'>): Record<string, Variant> {
  const out: Record<string, Variant> = { ...COMMANDS };
  for (const plugin of Object.values(p.plugins)) for (const [name, c] of Object.entries(plugin.commands ?? {})) out[`${plugin.id}:${name}`] = pluginVariant(plugin, c);
  return out;
}

/** El campo de verdad cuando depende de los demás: el nombre de un sonido es una pista o un efecto según su tipo. */
export function resolveField(field: Field, owner: Bag): Field {
  if (field.kind === 'ref' && field.ref === 'music' && owner.t === 'audio' && (owner.kind === 'se' || owner.kind === 'me')) return { ...field, ref: 'sfx' };
  return field;
}

export class Walk {
  private readonly commands: Record<string, Variant>;
  constructor(private readonly project: Project, private readonly visit: Visit) { this.commands = commandsOf(project); }

  fields(fields: Fields, owner: unknown, path: Path) {
    if (!isBag(owner)) return;
    for (const [k, field] of Object.entries(fields)) if (owner[k] !== undefined) this.value(resolveField(field, owner), owner[k], [...path, k], owner, v => { owner[k] = v; });
  }

  private variant(variants: Readonly<Record<string, { fields: Fields }>>, v: unknown, tag: string, path: Path) {
    if (isBag(v)) this.fields(variants[String(v[tag])]?.fields ?? {}, v, path);
  }

  cmds(v: unknown, path: Path) { list(v).forEach((c, i) => { this.variant(this.commands, c, 't', [...path, i]); }); }

  value(field: Field, value: unknown, path: Path, owner: Bag, set: (v: unknown) => void) {
    this.visit({ field, value, path, owner, set });
    const each = (variants: Readonly<Record<string, { fields: Fields }>>, tag: string) => { list(value).forEach((v, i) => { this.variant(variants, v, tag, [...path, i]); }); };
    switch (field.kind) {
      case 'object': this.fields(field.fields, value, path); break;
      case 'list': list(value).forEach((v, i) => { this.fields(field.fields, v, [...path, i]); }); break;
      case 'record':
        if (isBag(value)) for (const k of Object.keys(value)) this.value(field.value, value[k], [...path, k], value, v => { value[k] = v; });
        break;
      case 'commands': this.cmds(value, path); break;
      case 'branches': list(value).forEach((b, i) => { this.cmds(b, [...path, i]); }); break;
      case 'cond': this.variant(CONDITIONS, value, 'k', path); break;
      case 'conds': each(CONDITIONS, 'k'); break;
      case 'steps': each(ROUTE_STEPS, 'm'); break;
      case 'effects': each(EFFECTS, 'e'); break;
      default: break;
    }
  }

  /** El manifiesto y la base de datos. */
  base() {
    const p = this.project;
    this.fields(MANIFEST_FIELDS, p.manifest, ['manifest']);
    for (const name of DOC_NAMES) {
      const doc = DOCS[name], value = p.data[name] as unknown;
      if (doc.shape === 'one') this.fields(doc.fields, value, ['data', name]);
      else if (isBag(value)) for (const id of Object.keys(value)) this.fields(doc.fields, value[id], ['data', name, id]);
    }
    for (const [id, c] of Object.entries(p.data.cutaways)) {
      c.shapes.forEach((s, i) => { this.fields(SHAPES[s.kind]?.fields ?? {}, s.values, ['data', 'cutaways', id, 'shapes', i, 'values']); });
      c.cues.forEach((cue, i) => { this.fields(CUES[cue.do]?.fields ?? {}, cue, ['data', 'cutaways', id, 'cues', i]); });
    }
  }
  all() { this.base(); for (const id of mapIds(this.project)) this.map(id); }

  map(id: number) {
    const m = this.project.maps[id];
    this.fields(META_FIELDS, m.meta, ['maps', id, 'meta']);
    m.events.forEach((e, i) => { this.event(e, ['maps', id, 'events', i]); });
  }

  event(e: unknown, path: Path) {
    if (!isBag(e)) return;
    this.fields(EVENT_FIELDS, e, path);
    list(e.pages).forEach((page, j) => { this.fields(PAGE_FIELDS, page, [...path, 'pages', j]); });
  }
}

export const walkProject = (p: Project, visit: Visit): void => { new Walk(p, visit).all(); };

/** El campo que hay en una ruta del manifiesto o de la base de datos. Dentro de un lenguaje (comandos, efectos) no se busca. */
export function fieldAt(path: Path): Field | undefined {
  const doc = path[0] === 'data' ? DOCS[path[1] as DocName] : undefined, fields = path[0] === 'manifest' ? MANIFEST_FIELDS : doc?.fields;
  if (!fields) return undefined;
  let at: Field | undefined = f.object(l('', ''), fields);
  for (const k of path.slice(doc ? (doc.shape === 'many' ? 3 : 2) : 1)) {
    at = at.kind === 'object' ? at.fields[k] : at.kind === 'list' ? f.object(at.label, at.fields) : at.kind === 'record' ? at.value : undefined;
    if (!at) return undefined;
  }
  return at;
}
