// Descriptores: cada comando, condición, efecto o ficha del motor se describe con sus campos (qué es, cómo se llama, de
// dónde sale su valor, si es avanzado). De ahí salen el formulario del editor, la revisión, los valores iniciales, las
// referencias («dónde se usa») y el cambio de nombre de un id. Nada de esto conoce la pantalla.
//
// `FieldsOf<T>` obliga a describir todos los campos de un tipo del motor: si una versión nueva suma uno, no compila hasta
// darle lugar.

/** Un texto del editor en sus dos idiomas. */
export interface L { es: string; en: string }
export type Lang = keyof L;
export const l = (es: string, en: string): L => ({ es, en });

/** A qué apunta un campo que guarda un id. */
export type RefKind =
  | 'actor' | 'skill' | 'enemy' | 'troop' | 'item' | 'status' | 'element' | 'slot'
  | 'map' | 'event' | 'flag' | 'var' | 'self' | 'plate'
  | 'character' | 'face' | 'icon' | 'foeArt' | 'battleback'
  | 'music' | 'sfx' | 'tutorial' | 'cutaway' | 'common' | 'tileset' | 'image' | 'audioFile';

export interface Option { value: string | number; label: L }

interface Base {
  label: L;
  help?: L;
  /** Va plegado en «Avanzado». */
  advanced?: boolean;
  /** Puede faltar: el motor tiene un valor por defecto (el que se describe en `placeholder`). */
  optional?: boolean;
  placeholder?: L;
  /** Solo tiene sentido con ciertos valores de los demás campos. */
  when?: (owner: Record<string, unknown>) => boolean;
}

export type Field = Base & (
  | { kind: 'text'; init?: string; multiline?: boolean; max?: number; /** Nombres que ya existen: se elige uno en vez de escribirlo. */ suggest?: readonly Option[] }
  /** Texto del juego, con códigos de color y botones. */
  | { kind: 'rich'; init?: string }
  /** `scale`: cómo se muestra (100 para porcentajes guardados como fracción; 1/60 para cuadros en segundos). */
  | { kind: 'number'; init?: number; min?: number; max?: number; step?: number; int?: boolean; unit?: 'percent' | 'frames' | 'ms' | 'px' | 's'; /** Se guarda desde 0 y se muestra desde 1. */ ordinal?: boolean }
  | { kind: 'bool'; init?: boolean }
  | { kind: 'choice'; init?: string | number; options: readonly Option[] }
  | { kind: 'dir'; init?: string }
  | { kind: 'ref'; ref: RefKind; init?: string | number; /** Puede inventarse uno nuevo al escribirlo (interruptores, variables). */ free?: boolean }
  | { kind: 'refs'; ref: RefKind }
  /** Una fórmula con estas variables. */
  | { kind: 'formula'; vars: readonly string[]; init?: string | number }
  /** Un texto con huecos: `{name} se levanta.` */
  | { kind: 'template'; holes: readonly string[]; init?: string }
  | { kind: 'color'; format: 'css' | 'number' | 'rgb'; init?: string | number | readonly number[] }
  | { kind: 'object'; fields: Fields }
  | { kind: 'list'; fields: Fields; itemLabel?: L; init?: readonly unknown[] }
  | { kind: 'numbers'; init?: readonly number[]; length?: number; labels?: readonly L[] }
  /** Un registro: clave (id de `ref`, si se sabe de qué) → valor. */
  | { kind: 'record'; key: RefKind | 'text'; value: Field; /** Claves que se ofrecen por su nombre (se puede escribir otra). */ known?: readonly Option[] }
  /** Listas de los lenguajes del motor, cada una con su registro de variantes. */
  | { kind: 'commands' } | { kind: 'conds' } | { kind: 'cond' } | { kind: 'steps' } | { kind: 'effects' }
  /** Casos especiales con su propio control: ramas de una elección, objetivo, lugar en un mapa, aprendizaje. */
  | { kind: 'branches' } | { kind: 'options' } | { kind: 'target' } | { kind: 'learn' } | { kind: 'graphic' }
  /** Lo lleva el editor y no se muestra (por ejemplo, el id de una ficha). */
  | { kind: 'internal'; init?: unknown }
);

export type Fields = Readonly<Record<string, Field>>;
/** Todas las claves de un tipo, también las que solo tiene una parte de una unión. */
export type KeysOf<T> = T extends unknown ? keyof T & string : never;
/** Un campo por cada clave del tipo, también las opcionales. */
export type FieldsOf<T, Except extends string = never> = { readonly [K in Exclude<KeysOf<T>, Except>]: Field };

/** Una variante de un lenguaje del motor (un comando, un efecto…). */
export interface Variant {
  label: L;
  /** Nombre del ícono (Lucide). */
  icon: string;
  group: string;
  help?: L;
  advanced?: boolean;
  fields: Fields;
  /** Resumen en una línea: `{campo}` se reemplaza por su valor legible. */
  summary: L;
}

// ---------- Atajos para escribir campos ----------

type Extra = Partial<Omit<Base, 'label'>>;
type Of<K extends Field['kind']> = Extract<Field, { kind: K }>;
type Opts<K extends Field['kind']> = Extra & Partial<Omit<Of<K>, 'kind' | keyof Base>>;

export const f = {
  text: (label: L, o: Opts<'text'> = {}): Field => ({ kind: 'text', label, ...o }),
  rich: (label: L, o: Opts<'rich'> = {}): Field => ({ kind: 'rich', label, ...o }),
  num: (label: L, init: number, o: Opts<'number'> = {}): Field => ({ kind: 'number', label, init, ...o }),
  int: (label: L, init: number, o: Opts<'number'> = {}): Field => ({ kind: 'number', label, init, int: true, ...o }),
  pct: (label: L, init: number, o: Opts<'number'> = {}): Field => ({ kind: 'number', label, init, unit: 'percent', min: 0, max: 1, step: 0.01, ...o }),
  bool: (label: L, init = false, o: Opts<'bool'> = {}): Field => ({ kind: 'bool', label, init, ...o }),
  choice: (label: L, options: readonly Option[], o: Opts<'choice'> = {}): Field => ({ kind: 'choice', label, options, init: options[0].value, ...o }),
  dir: (label: L, o: Opts<'dir'> = {}): Field => ({ kind: 'dir', label, ...o }),
  ref: (label: L, ref: RefKind, o: Opts<'ref'> = {}): Field => ({ kind: 'ref', label, ref, ...o }),
  refs: (label: L, ref: RefKind, o: Extra = {}): Field => ({ kind: 'refs', label, ref, ...o }),
  formula: (label: L, vars: readonly string[], init: string | number, o: Extra = {}): Field => ({ kind: 'formula', label, vars, init, ...o }),
  template: (label: L, holes: readonly string[], init: string, o: Extra = {}): Field => ({ kind: 'template', label, holes, init, ...o }),
  color: (label: L, format: Of<'color'>['format'], init?: Of<'color'>['init'], o: Extra = {}): Field => ({ kind: 'color', label, format, init, ...o }),
  object: (label: L, fields: Fields, o: Extra = {}): Field => ({ kind: 'object', label, fields, ...o }),
  list: (label: L, fields: Fields, o: Opts<'list'> = {}): Field => ({ kind: 'list', label, fields, ...o }),
  numbers: (label: L, o: Opts<'numbers'> = {}): Field => ({ kind: 'numbers', label, ...o }),
  record: (label: L, key: Of<'record'>['key'], value: Field, o: Extra & { known?: readonly Option[] } = {}): Field => ({ kind: 'record', label, key, value, ...o }),
  is: (kind: 'commands' | 'conds' | 'cond' | 'steps' | 'effects' | 'branches' | 'options' | 'target' | 'learn' | 'graphic', label: L, o: Extra = {}): Field => ({ kind, label, ...o }),
  internal: (init?: unknown): Field => ({ kind: 'internal', label: l('', ''), init }),
};

/** El valor inicial de un campo. */
export function initOf(field: Field): unknown {
  switch (field.kind) {
    case 'text': case 'rich': case 'template': return field.init ?? '';
    case 'number': return field.init ?? 0;
    case 'bool': return field.init ?? false;
    case 'choice': return field.init ?? field.options[0]?.value;
    case 'dir': return field.init ?? 'down';
    case 'ref': return field.init ?? (field.ref === 'map' || field.ref === 'event' ? 0 : '');
    case 'formula': return field.init ?? 0;
    case 'color': return structuredClone(field.init) ?? (field.format === 'css' ? '#ffffff' : field.format === 'number' ? 0xffffff : [0, 0, 0]);
    case 'object': return initFields(field.fields);
    case 'numbers': return [...(field.init ?? new Array<number>(field.length ?? 0).fill(0))];
    case 'list': return structuredClone(field.init ?? []);
    case 'record': return {};
    case 'refs': case 'commands': case 'conds': case 'steps': case 'effects': case 'learn': return [];
    case 'options': return ['', ''];
    case 'branches': return [[], []];
    case 'cond': return { k: 'flag', name: '', v: true };
    case 'target': return 'this';
    case 'graphic': return { kind: 'none' };
    case 'internal': return structuredClone(field.init);
  }
}

/** Un objeto nuevo con los campos obligatorios en su valor inicial (los opcionales quedan fuera). */
export function initFields(fields: Fields): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, field] of Object.entries(fields)) if (!field.optional) out[k] = initOf(field);
  return out;
}
