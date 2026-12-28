// Un comando, una condición o una ruta en una línea legible, y el nombre de un lugar del proyecto. Lo que se ve en las listas
// del editor sale del `summary` de cada descriptor.
import type { Effect } from 'tenfold-engine/battle/types';
import { EFFECTS } from './descriptors/battle';
import { CONDITIONS, ROUTE_STEPS } from './descriptors/events';
import { DOCS } from './descriptors/system';
import type { Field, Lang, RefKind, Variant } from './fields';
import type { DocName, Project } from './project';
import { commandsOf, resolveField, type Path } from './walk';

type Bag = Record<string, unknown>;
const DOC_OF: Partial<Record<RefKind, DocName>> = Object.fromEntries(Object.entries(DOCS).flatMap(([doc, d]) => ('ref' in d ? [[d.ref, doc]] : [])));

/** El nombre legible de un id. */
export function nameOf(p: Project, kind: RefKind, id: string): string {
  if (kind === 'map') return p.maps[Number(id)]?.meta.name || id;
  const doc = DOC_OF[kind], e = doc && (p.data[doc] as unknown as Record<string, { name?: string; title?: string } | undefined>)[id];
  return (e && (e.name ?? e.title)) || id;
}

/** Un texto del juego sin sus códigos de color ni botones. */
export const plainText = (s: string, hero = '…'): string => s.replace(/\\[CI]\[\d+\]/gi, '').replace(/\\N\[1\]/gi, () => hero).replace(/\\[G{}^!.|]/g, '').replace(/<br>|\n/gi, ' ').replace(/<\/?center>/gi, '').trim();

const WORDS = {
  es: { on: 'encendido', off: 'apagado', yes: 'sí', no: 'no', none: '—', player: 'el jugador', this: 'este evento', event: 'evento', and: ' y ', or: ' o ', page: 'página', start: 'Partida nueva' },
  en: { on: 'on', off: 'off', yes: 'yes', no: 'no', none: '—', player: 'the player', this: 'this event', event: 'event', and: ' and ', or: ' or ', page: 'page', start: 'New game' },
} as const;
const DIR_NAMES: Record<Lang, Record<string, string>> = { es: { up: 'arriba', down: 'abajo', left: 'izquierda', right: 'derecha' }, en: { up: 'up', down: 'down', left: 'left', right: 'right' } };
const ARROWS: Record<string, string> = { up: '↑', down: '↓', left: '←', right: '→' };

export class Describe {
  private readonly w: (typeof WORDS)[Lang];
  /** Quien va primero al empezar: es el nombre que sale donde un texto dice \N[1]. */
  private readonly hero: string;
  /** `map`: el mapa de los eventos que se nombran por su número. */
  constructor(private readonly p: Project, private readonly lang: Lang, private readonly map?: number) { this.w = WORDS[lang]; this.hero = p.data.actors[p.manifest.start.party[0]]?.name || '…'; }

  private value(field: Field, v: unknown, key: string): string {
    const { w, p } = this, list = Array.isArray(v) ? v as unknown[] : [];
    if (v === undefined || v === '') return field.kind === 'text' && field.optional ? '' : w.none;
    switch (field.kind) {
      case 'text': case 'rich': case 'template': return plainText(String(v), this.hero);
      case 'number': return field.unit === 'frames' ? `${Math.round(Number(v) / 6) / 10} s` : field.unit === 'percent' ? `${Math.round(Number(v) * 100)} %` : String(v);
      case 'bool': return field.label.en === 'On' ? (v ? w.on : w.off) : v ? w.yes : w.no;
      case 'choice': return field.options.find(o => o.value === v)?.label[this.lang].toLowerCase() ?? String(v);
      case 'dir': return DIR_NAMES[this.lang][String(v)] ?? String(v);
      case 'ref': return nameOf(p, field.ref, String(v));
      case 'refs': return list.map(x => nameOf(p, field.ref, String(x))).join(', ') || w.none;
      case 'numbers': return list.join(', ');
      case 'options': return list.map(o => plainText(String(o), this.hero) || w.none).join(' / ');
      case 'list': return list.map(x => { const k = Object.keys(field.fields)[0]; return this.value(field.fields[k], (x as Bag)[k], k); }).join(', ') || w.none;
      case 'cond': return this.cond(v);
      case 'conds': return list.map(c => this.cond(c)).join(key === 'any' ? w.or : w.and) || w.none;
      case 'steps': return this.steps(list);
      case 'target': return v === 'player' ? w.player : v === 'this' ? w.this : this.event(Number(v));
      default: return typeof v === 'object' ? w.none : String(v);
    }
  }
  private event(id: number) { const e = this.map === undefined ? undefined : this.p.maps[this.map]?.events.find(x => x.id === id); return e?.name || `${this.w.event} ${id}`; }

  variant(v: Variant, owner: Bag): string {
    return v.summary[this.lang].replace(/\{(\w+)\}/g, (_, k: string) => (v.fields[k] ? this.value(resolveField(v.fields[k], owner), owner[k], String(owner.k ?? k)) : '')).replace(/^[\s:]+|[\s:]+$/g, '');
  }
  cond(c: unknown): string { const v = (CONDITIONS as Readonly<Record<string, Variant>>)[String((c as Bag | null)?.k)]; return v ? this.variant(v, c as Bag) : this.w.none; }
  /** Un efecto con lo que de verdad hace: solo nombra lo que está puesto. */
  effect(e: Effect): string {
    const es = this.lang === 'es', pct = (n: number) => `${Math.round(n * 100)} %`, name = EFFECTS[e.e]?.label[this.lang] ?? e.e;
    if (e.e === 'dmg') return [`${name} ×${e.power}`, e.element && nameOf(this.p, 'element', e.element), (e.hits ?? 1) > 1 && (es ? `${e.hits} golpes` : `${e.hits} hits`), e.pierce && (es ? 'ignora la defensa' : 'ignores defense'), e.drain && (es ? `absorbe ${pct(e.drain)}` : `drains ${pct(e.drain)}`)].filter(Boolean).join(', ');
    if (e.e === 'heal') return `${name} ${[e.flat && String(e.flat), e.power && (es ? `×${e.power} de magia` : `×${e.power} magic`), e.pct && (es ? `${pct(e.pct)} de la vida` : `${pct(e.pct)} of HP`)].filter(Boolean).join(' + ') || this.w.none}`;
    const v = (EFFECTS as Readonly<Record<string, Variant>>)[e.e];
    return v ? this.variant(v, e as unknown as Bag) : e.e;
  }
  /** Una ruta como flechas; lo que no es un paso, con su nombre. */
  steps(list: readonly unknown[]): string {
    const parts = list.map(s => { const o = s as Bag; return o.m === 'move' ? ARROWS[String(o.dir)] ?? '?' : ` ${this.variant((ROUTE_STEPS as Readonly<Record<string, Variant>>)[String(o.m)] ?? ROUTE_STEPS.forward, o).toLowerCase()} `; });
    return parts.join('').replace(/ {2}/g, ', ').trim() || this.w.none;
  }

  /** Dónde queda una ruta del proyecto: «Aldea › Cofre › página 2». */
  place(path: Path): string {
    const { p } = this;
    if (path[0] === 'manifest') return this.w.start;
    if (path[0] === 'maps') {
      const m = p.maps[Number(path[1])], e = path[2] === 'events' ? m?.events[Number(path[3])] : undefined, page = path[4] === 'pages' && (e?.pages.length ?? 0) > 1 ? `${this.w.page} ${Number(path[5]) + 1}` : '';
      return [m?.meta.name ?? String(path[1]), e && (e.name || `${this.w.event} ${e.id}`), page].filter(Boolean).join(' › ');
    }
    const doc = DOCS[path[1] as DocName];
    return doc && 'ref' in doc && path[2] !== undefined ? nameOf(p, doc.ref, String(path[2])) : String(path[1] ?? '');
  }
}
/** Una línea por comando. Para muchos seguidos conviene guardar el `Describe`. */
export const describeCommand = (p: Project, c: { t: string }, lang: Lang, map?: number): string => { const v = commandsOf(p)[c.t]; return v ? new Describe(p, lang, map).variant(v, c as unknown as Bag) : c.t; };
