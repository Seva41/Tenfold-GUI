// Cambios a los eventos de un mapa: crear (vacíos o desde una plantilla), copiar entre mapas y proyectos, y las listas de
// comandos. Una plantilla solo escribe un evento normal: después se edita entero como cualquier otro.
import type { Cond, Dir, Graphic } from 'tenfold-engine/events/dsl';
import type { AnyCmd } from './descriptors/events';
import { initFields, l, type L, type Lang, type Variant } from './fields';
import { tileOf, useTileset, gidOf } from './mapedit';
import { mapIds, type GameEvent, type GamePage, type MapDoc, type Project } from './project';
import { START_TILES } from './starter';
import { Walk } from './walk';

export const newPage = (o: Partial<GamePage> = {}): GamePage => ({ conds: [], graphic: { kind: 'none' }, trigger: 'action', priority: 'same', through: false, move: 'fixed', cmds: [], ...o });
export const nextEventId = (map: Pick<MapDoc, 'events'>): number => Math.max(0, ...map.events.map(e => e.id)) + 1;
/** Un comando recién puesto, con sus valores iniciales. */
export const newCommand = (t: string, v: Variant): AnyCmd => ({ t, ...initFields(v.fields) }) as AnyCmd;

// ---------- Plantillas ----------

export type TemplateId = 'person' | 'sign' | 'chest' | 'door' | 'shop' | 'recruit' | 'boss' | 'bed' | 'block' | 'plate' | 'blank';
interface Made { name: string; pages: GamePage[]; /** El comando que conviene completar primero, en la primera página. */ focus?: (string | number)[] }
interface TemplateDef { label: L; help: L; icon: string; make: (p: Project, lang: Lang, at: { map: number; x: number; y: number }) => Made }

const SELF_A: Cond = { k: 'self', key: 'A', v: true };
const first = (o: Record<string, unknown>) => Object.keys(o)[0] ?? '';
/** El dibujo que mejor calza por su nombre; si ninguno calza, uno cualquiera del mismo tipo. */
function look(p: Project, names: RegExp, object: boolean, dir: Dir = 'down'): Graphic {
  const all = Object.entries(p.data.graphics.characters), key = (all.find(([k]) => names.test(k)) ?? all.find(([, c]) => !!c.object === object))?.[0];
  return key ? { kind: 'char', key, dir } : { kind: 'none' };
}
const HEROES = (p: Project) => new Set(Object.values(p.data.actors).map(a => a.character));
/** Alguien que no sea del equipo. */
function person(p: Project): Graphic {
  const own = HEROES(p), foes = /slime|enem|foe|monster|boss|jefe/i, all = Object.entries(p.data.graphics.characters).filter(([k, c]) => !c.object && !foes.test(k));
  const key = (all.find(([k]) => !own.has(k)) ?? all[0])?.[0];
  return key ? { kind: 'char', key, dir: 'down' } : { kind: 'none' };
}

export const EVENT_TEMPLATES: Readonly<Record<TemplateId, TemplateDef>> = {
  person: { label: l('Persona', 'Person'), help: l('Un personaje con quien hablar.', 'A character to talk to.'), icon: 'user', make: (p, lang) => { const name = lang === 'es' ? 'Persona' : 'Person'; return { name, pages: [newPage({ graphic: person(p), move: 'random', cmds: [{ t: 'say', who: name, text: lang === 'es' ? '¡Hola!' : 'Hello!' }] })], focus: ['cmds', 0] }; } },
  sign: { label: l('Cartel', 'Sign'), help: l('Muestra un texto cuando el jugador lo lee.', 'Shows some text when the player reads it.'), icon: 'signpost', make: (p, lang) => ({ name: lang === 'es' ? 'Cartel' : 'Sign', pages: [newPage({ graphic: look(p, /sign|cartel|letrero/i, true), cmds: [{ t: 'say', text: lang === 'es' ? 'Escribe aquí lo que dice.' : 'Write here what it says.' }] })], focus: ['cmds', 0] }) },
  chest: {
    label: l('Cofre', 'Chest'), help: l('Da un objeto una sola vez y queda abierto.', 'Gives an item once and stays open.'), icon: 'package-open',
    make: (p, lang) => {
      const id = first(p.data.items), closed = look(p, /^(?!.*(open|abiert)).*(chest|cofre)/i, true), open = look(p, /(chest|cofre).*(open|abiert)/i, true);
      return { name: lang === 'es' ? 'Cofre' : 'Chest', focus: ['cmds', 0], pages: [
        newPage({ graphic: closed, cmds: [{ t: 'item', id, n: 1 }, { t: 'say', text: lang === 'es' ? '¡Encontraste algo!' : 'You found something!' }, { t: 'self', key: 'A', v: true }] }), newPage({ conds: [SELF_A], graphic: open }),
      ] };
    },
  },
  door: {
    label: l('Puerta o salida', 'Door or exit'), help: l('Lleva a otro lugar cuando el jugador la pisa.', 'Takes the player somewhere else when stepped on.'), icon: 'door-open',
    make: (p, lang, at) => { const map = mapIds(p).find(id => id !== at.map) ?? at.map, m = p.maps[map].meta; return { name: lang === 'es' ? 'Puerta' : 'Door', pages: [newPage({ trigger: 'touch', priority: 'below', cmds: [{ t: 'transfer', map, x: Math.floor(m.width / 2), y: Math.floor(m.height / 2) }] })], focus: ['cmds', 0] }; },
  },
  shop: {
    label: l('Vendedor', 'Shopkeeper'), help: l('Saluda y abre una tienda.', 'Greets the player and opens a shop.'), icon: 'store',
    make: (p, lang) => ({ name: lang === 'es' ? 'Vendedor' : 'Shopkeeper', pages: [newPage({ graphic: person(p), cmds: [{ t: 'say', who: lang === 'es' ? 'Vendedor' : 'Shopkeeper', text: lang === 'es' ? 'Mira lo que tengo.' : 'Take a look.' }, { t: 'shop', goods: Object.values(p.data.items).filter(i => i.price > 0).slice(0, 4).map(i => ({ id: i.id })) }] })], focus: ['cmds', 1] }),
  },
  recruit: {
    label: l('Compañero que se une', 'Companion who joins'), help: l('Ofrece unirse al equipo.', 'Offers to join the party.'), icon: 'user-plus',
    make: (p, lang) => {
      const ids = Object.keys(p.data.actors), actor = ids.find(id => !p.manifest.start.party.includes(id)) ?? ids[0] ?? '', a = p.data.actors[actor], name = a?.name ?? '';
      const graphic: Graphic = a?.character ? { kind: 'char', key: a.character, dir: 'down' } : { kind: 'none' };
      return { name: name || (lang === 'es' ? 'Compañero' : 'Companion'), focus: ['cmds', 1, 'branches', 0, 0], pages: [
        newPage({ graphic, cmds: [{ t: 'say', who: name, text: lang === 'es' ? '¿Puedo ir contigo?' : 'Can I come with you?' }, { t: 'choice', options: lang === 'es' ? ['Vamos', 'Ahora no'] : ['Let’s go', 'Not now'], cancel: 1, branches: [[{ t: 'party', actor, add: true }, { t: 'self', key: 'A', v: true }], []] }] }),
        newPage({ conds: [SELF_A], priority: 'below' }),
      ] };
    },
  },
  boss: {
    label: l('Jefe', 'Boss'), help: l('Un combate del que no se puede huir. Desaparece al vencerlo.', 'A battle the player can’t escape. Disappears once defeated.'), icon: 'skull',
    make: (p, lang) => {
      const troops = Object.entries(p.data.troops), troop = (troops.find(([, t]) => t.members.some(m => p.data.enemies[m.enemy]?.boss)) ?? troops[0])?.[0] ?? '';
      return { name: p.data.troops[troop]?.name ?? (lang === 'es' ? 'Jefe' : 'Boss'), focus: ['cmds', 1], pages: [
        newPage({ graphic: look(p, /boss|jefe|slime|enem|monster/i, false), cmds: [{ t: 'say', text: lang === 'es' ? '¡No pasarás!' : 'You shall not pass!' }, { t: 'battle', troop, canEscape: false, canLose: false, win: [{ t: 'self', key: 'A', v: true }] }] }),
        newPage({ conds: [SELF_A], priority: 'below' }),
      ] };
    },
  },
  bed: {
    label: l('Cama', 'Bed'), help: l('Cura a todos y ofrece guardar la partida.', 'Heals everyone and offers to save the game.'), icon: 'bed',
    make: (_, lang) => ({ name: lang === 'es' ? 'Cama' : 'Bed', focus: ['cmds', 0], pages: [newPage({ priority: 'below', cmds: [
      { t: 'say', text: lang === 'es' ? '¿Descansar un rato?' : 'Rest for a while?' },
      { t: 'choice', options: lang === 'es' ? ['Sí', 'No'] : ['Yes', 'No'], cancel: 1, branches: [[{ t: 'tint', rgb: [-255, -255, -255], frames: 30 }, { t: 'wait', frames: 60 }, { t: 'healAll' }, { t: 'tint', rgb: [0, 0, 0], frames: 30 }, { t: 'wait', frames: 30 }, { t: 'save' }], []] },
    ] })] }),
  },
  block: { label: l('Bloque que se empuja', 'Pushable block'), help: l('Se mueve una casilla cuando el jugador lo empuja.', 'Moves one tile when the player pushes it.'), icon: 'box', make: (p, lang) => ({ name: lang === 'es' ? 'Bloque' : 'Block', pages: [newPage({ graphic: look(p, /block|bloque|crate|caja/i, true), push: true })] }) },
  plate: {
    label: l('Placa de presión', 'Pressure plate'), help: l('Enciende un interruptor cuando tiene un bloque encima.', 'Turns on a switch when there’s a block on it.'), icon: 'square-dot',
    make: (p, lang, at) => { const m = p.maps[at.map], set = m.tiled.tilesets.find(t => p.data.tilesets[t.name]?.image === 'tiles/starter.png'), gid = set ? gidOf(m.tiled, set.name, START_TILES.plate) : 0; return { name: lang === 'es' ? 'Placa' : 'Plate', pages: [newPage({ graphic: gid ? { kind: 'tile', gid } : { kind: 'none' }, priority: 'below', plate: lang === 'es' ? 'Placa' : 'Plate' })] }; },
  },
  blank: { label: l('Evento vacío', 'Blank event'), help: l('Un evento sin contenido.', 'An event with nothing in it.'), icon: 'square-dashed', make: (_, lang) => ({ name: lang === 'es' ? 'Evento' : 'Event', pages: [newPage()] }) },
};

/** Pone un evento de plantilla en una casilla. Devuelve su lugar en la lista y la ruta del comando por completar. */
export function placeTemplate(p: Project, map: number, x: number, y: number, id: TemplateId, lang: Lang): { index: number; focus?: (string | number)[] } {
  const { name, pages, focus } = EVENT_TEMPLATES[id].make(p, lang, { map, x, y }), { events } = p.maps[map];
  events.push({ id: nextEventId(p.maps[map]), name, x, y, pages });
  return { index: events.length - 1, focus: focus && ['pages', 0, ...focus] };
}

// ---------- Copiar y pegar ----------

/** Lo que va al portapapeles: sirve también en otro mapa y en otro proyecto. */
export type Clip = { tenfold: 'event'; event: GameEvent; /** De qué tileset es cada tile que usa; por su imagen se reconoce en otro proyecto. */ tiles: Record<number, { set: string; tile: number; image?: string }> } | { tenfold: 'commands'; cmds: AnyCmd[] };
export function copyEvent(p: Project, map: MapDoc, e: GameEvent): string {
  const tiles: Extract<Clip, { tenfold: 'event' }>['tiles'] = {};
  for (const q of e.pages) if (q.graphic.kind === 'tile') { const t = tileOf(map.tiled, q.graphic.gid); if (t) tiles[q.graphic.gid] = { ...t, image: p.data.tilesets[t.set]?.image }; }
  return JSON.stringify({ tenfold: 'event', event: e, tiles } satisfies Clip);
}
export const copyCommands = (cmds: readonly AnyCmd[]): string => JSON.stringify({ tenfold: 'commands', cmds: [...cmds] } satisfies Clip);

const isBag = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isCmds = (v: unknown): v is AnyCmd[] => Array.isArray(v) && v.every(c => isBag(c) && typeof c.t === 'string');
/** Un evento leído de afuera, con lo que le falte; `null` si no es un evento. */
export function readEvent(v: unknown): GameEvent | null {
  if (!isBag(v) || !Array.isArray(v.pages) || !v.pages.length) return null;
  const pages: GamePage[] = [];
  for (const q of v.pages) {
    if (!isBag(q) || (q.cmds !== undefined && !isCmds(q.cmds))) return null;
    const page = newPage(q as Partial<GamePage>);
    if (!Array.isArray(page.conds) || !page.conds.every(c => isBag(c) && typeof c.k === 'string') || !isBag(page.graphic)) return null;
    pages.push(page);
  }
  const n = (x: unknown) => (Number.isInteger(x) && Number(x) >= 0 ? Number(x) : 0);
  return { id: n(v.id), name: typeof v.name === 'string' ? v.name : '', x: n(v.x), y: n(v.y), pages };
}
export function readClip(text: string): Clip | null {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!isBag(v)) return null;
  if (v.tenfold === 'commands') return isCmds(v.cmds) ? { tenfold: 'commands', cmds: v.cmds } : null;
  const event = v.tenfold === 'event' ? readEvent(v.event) : null;
  return event && { tenfold: 'event', event, tiles: isBag(v.tiles) ? v.tiles as Extract<Clip, { tenfold: 'event' }>['tiles'] : {} };
}
/** Pega un evento copiado en una casilla, con número propio. Devuelve su lugar en la lista. */
export function pasteEvent(p: Project, mapId: number, x: number, y: number, clip: Extract<Clip, { tenfold: 'event' }>): number {
  const map = p.maps[mapId], e = structuredClone(clip.event), old = e.id, id = nextEventId(map);
  Object.assign(e, { id, x, y });
  for (const q of e.pages) if (q.graphic.kind === 'tile') {
    const t = clip.tiles[q.graphic.gid], { tilesets } = p.data, name = t && [t.set, ...Object.keys(tilesets)].find(k => tilesets[k] && (!t.image || tilesets[k].image === t.image));
    if (name) useTileset(map, name, tilesets[name]);
    const gid = name ? gidOf(map.tiled, name, t.tile) : 0;
    q.graphic = gid ? { kind: 'tile', gid } : { kind: 'none' };
  }
  // Lo que se decía a sí mismo por su número sigue siendo él.
  new Walk(p, ({ field, value, set }) => { if (field.kind === 'target' && value === old) set(id); }).event(e, []);
  map.events.push(e);
  return map.events.length - 1;
}
/** Dos eventos en la misma casilla no se pueden distinguir en el mapa: la más cercana que esté libre. */
export function freeCell(map: MapDoc, x: number, y: number): [number, number] {
  const taken = new Set(map.events.map(e => `${e.x},${e.y}`)), { width, height } = map.meta;
  for (let r = 0; r < Math.max(width, height); r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const cx = x + dx, cy = y + dy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) === r && cx >= 0 && cy >= 0 && cx < width && cy < height && !taken.has(`${cx},${cy}`)) return [cx, cy];
  }
  return [x, y];
}
