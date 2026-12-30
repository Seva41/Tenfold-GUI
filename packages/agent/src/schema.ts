// Qué campos tiene cada cosa, sacado de los descriptores: un agente pregunta solo por lo que va a escribir.
import { CONDITIONS, commandsOf, CUES, DOCS, EFFECTS, EVENT_FIELDS, EVENT_TEMPLATES, MANIFEST_FIELDS, META_FIELDS, PAGE_FIELDS, ROUTE_STEPS, SHAPES, settingFields, type Field, type Fields, type Project, type Variant } from '@tenfold-studio/core';
import { AgentError } from './host';
import { isDoc } from './paths';
import { js } from './render';

const range = (f: Extract<Field, { kind: 'number' }>) => (f.min !== undefined || f.max !== undefined ? ` ${f.min ?? ''}..${f.max ?? ''}` : '');
function type(f: Field): string {
  switch (f.kind) {
    case 'text': return f.suggest ? `text (${f.suggest.map(o => js(o.value)).join('|')}…)` : 'text';
    case 'rich': return 'rich text';
    case 'number': return `${f.int ? 'int' : 'number'}${range(f)}${f.unit === 'percent' ? ' (fraction: 0.5 is 50%)' : f.unit === 'frames' ? ' frames (60 = 1 s)' : f.unit ? ` ${f.unit}` : ''}${f.ordinal ? ' (from 0)' : ''}`;
    case 'bool': return 'bool';
    case 'choice': return f.options.map(o => js(o.value)).join('|');
    case 'dir': return '"up"|"down"|"left"|"right"';
    case 'ref': return f.ref === 'image' || f.ref === 'audioFile' || f.ref === 'battleback' ? 'file in assets/' : `${f.ref} ${f.ref === 'map' || f.ref === 'event' ? 'number' : 'id'}${f.free ? ' (new names allowed)' : ''}`;
    case 'refs': return `list of ${f.ref} ids`;
    case 'formula': return `number or formula with ${f.vars.join(', ')}`;
    case 'template': return `text with ${f.holes.map(h => `{${h}}`).join(' ')}`;
    case 'color': return f.format === 'css' ? 'css color' : f.format === 'number' ? 'color as a number' : '[r,g,b]';
    case 'numbers': return f.length ? `[${f.labels?.map(x => x.en).join(', ') ?? `${f.length} numbers`}]` : 'list of numbers';
    case 'object': return 'object'; case 'list': return 'list of objects';
    case 'record': return `object: ${f.key} → ${f.value.kind === 'object' ? 'object' : type(f.value)}${f.known ? ` (keys: ${f.known.map(o => o.value).join(', ')})` : ''}`;
    case 'commands': return 'list of commands'; case 'branches': return 'one list of commands per option'; case 'options': return 'list of texts';
    case 'cond': return 'condition'; case 'conds': return 'list of conditions'; case 'steps': return 'list of steps'; case 'effects': return 'list of effects';
    case 'target': return '"this"|"player"|event number'; case 'learn': return 'list of [level, skill id]';
    case 'graphic': return '{kind:"none"} | {kind:"char",key:<character>,dir} | {kind:"tile",gid}';
    case 'internal': return 'internal';
  }
}
export function fieldLines(fields: Fields, pad = ''): string[] {
  return Object.entries(fields).filter(([, f]) => f.kind !== 'internal').flatMap(([k, f]) => {
    const kids = f.kind === 'object' || f.kind === 'list' ? f.fields : f.kind === 'record' && (f.value.kind === 'object' || f.value.kind === 'list') ? f.value.fields : null;
    return [`${pad}${k}${f.optional ? '?' : ''}: ${type(f)} — ${f.label.en}${f.help ? `. ${f.help.en}` : ''}`, ...(kids ? fieldLines(kids, `${pad}  `) : [])];
  });
}

type Variants = Readonly<Record<string, Variant>>;
const short = (all: Variants) => Object.entries(all).map(([id, v]) => `${id}(${Object.entries(v.fields).filter(([, f]) => f.kind !== 'internal').map(([k, f]) => `${k}${f.optional ? '?' : ''}`).join(', ')}) ${v.label.en}`);
const LANGUAGES = { command: 't', condition: 'k', effect: 'e', step: 'm', shape: 'kind', cue: 'do' } as const;
type Language = keyof typeof LANGUAGES;
const variants = (p: Project, of: Language): Variants => ({ command: commandsOf(p), condition: CONDITIONS, effect: EFFECTS, step: ROUTE_STEPS, shape: SHAPES, cue: CUES } as unknown as Record<Language, Variants>)[of];

export const TOPICS = 'manifest, map, event, page, templates, commands, conditions, effects, steps, shapes, cues, plugins, a document (enemies, skills…) or one variant (command:say, effect:dmg)';
export function schemaLines(p: Project, of: string): string[] {
  const [kind, id] = of.split(/:(.*)/s) as [string, string | undefined], lang = kind.replace(/s$/, '') as Language;
  if (Object.hasOwn(LANGUAGES, lang)) {
    const all = variants(p, lang), tag = LANGUAGES[lang];
    if (!id) return [`${lang}s are objects like {${tag}:"${Object.keys(all)[0]}", …}. Ask for ${lang}:<name> to see its fields.`, ...short(all)];
    if (!Object.hasOwn(all, id)) throw new AgentError(`No ${lang} “${id}”. There are: ${Object.keys(all).join(', ')}`);
    return [`{${tag}:"${id}", …} — ${all[id].label.en}${all[id].help ? `. ${all[id].help.en}` : ''}`, ...fieldLines(all[id].fields)];
  }
  switch (of) {
    case 'manifest': return fieldLines(MANIFEST_FIELDS);
    case 'map': return ['Fields of maps/<id>/meta. Tiles, passage and regions change with the paint operation; size with the map operation.', ...fieldLines(META_FIELDS)];
    case 'event': return ['An event has pages. The last page whose conditions are met is the one in use.', ...fieldLines(EVENT_FIELDS), 'pages: list of pages', ...fieldLines(PAGE_FIELDS, '  ')];
    case 'page': return fieldLines(PAGE_FIELDS);
    case 'templates': return Object.entries(EVENT_TEMPLATES).map(([k, t]) => `${k} — ${t.label.en}. ${t.help.en}`);
    case 'plugins': return Object.values(p.plugins).flatMap(m => [`${m.id} — ${m.name}${p.manifest.plugins.includes(m.id) ? '' : ' (off)'}`, ...fieldLines(settingFields(m), '  ')]);
    default: if (isDoc(of)) { const lines = fieldLines(DOCS[of].fields); return [DOCS[of].shape === 'many' ? `Each entry of ${of}/<id>:` : `Fields of ${of}:`, ...(lines.length ? lines : ['(no described fields: read it to see its shape)'])]; }
  }
  throw new AgentError(`Unknown topic “${of}”. Topics: ${TOPICS}`);
}
