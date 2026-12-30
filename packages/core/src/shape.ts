// La forma de un proyecto recién leído: que donde va una lista haya una lista y donde va una ficha, una ficha. Sin esto, un
// archivo editado a mano o mal mezclado con git falla mucho después, lejos de su causa, o se guarda con datos de menos. No
// opina de los valores (de eso se ocupa `validate`): solo de lo que haría imposible trabajar con el proyecto.
import { CUES, DOC_NAMES, DOCS, MANIFEST_FIELDS, META_FIELDS, SHAPES } from './descriptors/system';
import { EVENT_FIELDS, PAGE_FIELDS } from './descriptors/events';
import type { Field, Fields } from './fields';
import type { RawProject } from './migrate';
import type { DocName } from './project';

/** El archivo y, adentro, la ruta de lo que está mal. */
export interface Misshape { file: string; at: string }
type Bag = Record<string, unknown>;
const isBag = (v: unknown): v is Bag => !!v && typeof v === 'object' && !Array.isArray(v);

/** Listas sin las que una ficha no se puede usar, aunque su descriptor no lo diga. */
const NEEDED: Partial<Record<DocName, readonly string[]>> = { troops: ['members'], tutorials: ['lines'], cutaways: ['shapes', 'cues', 'view'], common: ['cmds'] };
/** Más casillas que estas no es un mapa: es un número mal escrito, y acabaría con la memoria. */
export const MAX_CELLS = 4_000_000;

class Bad extends Error { constructor(readonly at: string) { super(at); } }
const need = (ok: boolean, at: string) => { if (!ok) throw new Bad(at); };

function field(f: Field, v: unknown, at: string) {
  // Lo que falta tiene valor de fábrica o lo dice la revisión.
  if (v === undefined) return;
  switch (f.kind) {
    case 'object': need(isBag(v), at); fields(f.fields, v as Bag, at); break;
    case 'record': need(isBag(v), at); for (const [k, x] of Object.entries(v as Bag)) field(f.value, x, `${at}.${k}`); break;
    case 'list': need(Array.isArray(v), at); if (Object.keys(f.fields).length) (v as unknown[]).forEach((x, i) => { need(isBag(x), `${at}[${i}]`); fields(f.fields, x as Bag, `${at}[${i}]`); }); break;
    case 'refs': case 'numbers': case 'commands': case 'conds': case 'steps': case 'effects': case 'branches': case 'options': case 'learn': need(Array.isArray(v), at); break;
    case 'cond': case 'graphic': need(isBag(v), at); break;
    default: break;
  }
}
function fields(all: Fields, owner: Bag, at: string) { for (const [k, f] of Object.entries(all)) field(f, owner[k], at ? `${at}.${k}` : k); }

function doc(name: DocName, v: unknown) {
  need(isBag(v), '');
  const { shape, fields: own } = DOCS[name], all = v as Bag;
  if (shape === 'one') { fields(own, all, ''); if (name === 'audio') audio(all); return; }
  for (const [id, entry] of Object.entries(all)) {
    need(isBag(entry), id);
    const e = entry as Bag;
    for (const k of NEEDED[name] ?? []) need(Array.isArray(e[k]), `${id}.${k}`);
    fields(own, e, id);
    if (name !== 'cutaways') continue;
    (e.shapes as Bag[]).forEach((s, i) => { need(isBag(s.values) && Array.isArray(s.colors), `${id}.shapes[${i}]`); fields((SHAPES as Record<string, { fields: Fields } | undefined>)[String(s.kind)]?.fields ?? {}, s.values as Bag, `${id}.shapes[${i}].values`); });
    (e.cues as unknown[]).forEach((c, i) => { need(isBag(c), `${id}.cues[${i}]`); fields((CUES as Record<string, { fields: Fields } | undefined>)[String((c as Bag).do)]?.fields ?? {}, c as Bag, `${id}.cues[${i}]`); });
  }
}
/** Lo que el sonido guarda sin descriptor. */
function audio(a: Bag) {
  if (a.sfxAliases !== undefined) { need(Array.isArray(a.sfxAliases), 'sfxAliases'); (a.sfxAliases as unknown[]).forEach((x, i) => { need(Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'string', `sfxAliases[${i}]`); }); }
  if (a.songs === undefined) return;
  need(isBag(a.songs), 'songs');
  for (const [id, s] of Object.entries(a.songs as Bag)) { need(isBag(s), `songs.${id}`); for (const k of ['intro', 'loop']) need(Array.isArray((s as Bag)[k]) && ((s as Bag)[k] as unknown[]).every(isBag), `songs.${id}.${k}`); }
}

const cells = (v: unknown, at: string, must = false) => { need(Array.isArray(v) || (!must && v === undefined), at); };
function tiled(v: unknown) {
  need(isBag(v), '');
  const t = v as Bag;
  size(t);
  need(Array.isArray(t.layers), 'layers'); need(Array.isArray(t.tilesets), 'tilesets');
  // Tiled puede guardar las casillas comprimidas en un texto: eso se puede abrir, y la revisión dice que las medidas no calzan.
  (t.layers as unknown[]).forEach((y, i) => { need(isBag(y), `layers[${i}]`); const l = y as Bag; if (l.type === 'tilelayer') need(Array.isArray(l.data) || typeof l.data === 'string', `layers[${i}].data`); });
  (t.tilesets as unknown[]).forEach((s, i) => { need(isBag(s), `tilesets[${i}]`); });
}
function size(o: Bag) {
  for (const k of ['width', 'height']) need(Number.isInteger(o[k]) && (o[k] as number) > 0, k);
  need((o.width as number) * (o.height as number) <= MAX_CELLS, 'width');
}
function meta(v: unknown) {
  need(isBag(v), '');
  const m = v as Bag;
  size(m);
  cells(m.collision, 'collision', true); for (const k of ['counter', 'regions', 'brush']) cells(m[k], k);
  fields(META_FIELDS, m, '');
}
function events(v: unknown) {
  need(Array.isArray(v), '');
  (v as unknown[]).forEach((e, i) => {
    const at = `[${i}]`;
    need(isBag(e), at); need(Array.isArray((e as Bag).pages), `${at}.pages`);
    fields(EVENT_FIELDS, e as Bag, at);
    ((e as Bag).pages as unknown[]).forEach((q, j) => { const here = `${at}.pages[${j}]`; need(isBag(q), here); need(Array.isArray((q as Bag).cmds), `${here}.cmds`); fields(PAGE_FIELDS, q as Bag, here); });
  });
}

/** Lo primero que no tiene la forma que debería, o `null`. */
export function checkShape(p: RawProject): Misshape | null {
  const parts: [string, () => void][] = [
    ['tenfold.json', () => { fields(MANIFEST_FIELDS, p.manifest, ''); if (p.manifest.plugins !== undefined) need(Array.isArray(p.manifest.plugins), 'plugins'); }],
    ...DOC_NAMES.filter(n => p.data[n] !== undefined).map((n): [string, () => void] => [`data/${n}.json`, () => { doc(n, p.data[n]); }]),
    ...Object.entries(p.maps).flatMap(([id, m]): [string, () => void][] => [[`maps/map${id}.json`, () => { tiled(m.tiled); }], [`maps/map${id}.meta.json`, () => { meta(m.meta); }], [`maps/map${id}.events.json`, () => { events(m.events); }]]),
  ];
  for (const [file, check] of parts) try { check(); } catch (e) { if (e instanceof Bad) return { file, at: e.at }; throw e; }
  return null;
}
