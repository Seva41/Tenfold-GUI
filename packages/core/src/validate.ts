// Revisión de un proyecto: referencias rotas, archivos que faltan, fórmulas con errores, eventos que nadie puede alcanzar…
// Cada problema dice dónde está, para que un clic lleve al lugar. `error` rompe el juego; `warn` conviene mirarlo.
import { arrivalsOf, lintMap } from 'tenfold-engine/dev/lint';
import { l, type L, type RefKind } from './fields';
import { checkFormula, type Expr, type FormulaError } from './formula';
import { mapIds, type MapDoc, type Project } from './project';
import { FILE_REFS, idsOf, looseRefs, refVisit, type Use } from './refs';
import { PLUGIN_ID } from './plugins';
import { songErrors } from './song';
import { aliasPattern } from './sounds';
import { commandsOf, Walk, type Path, type Spot } from './walk';

export interface Problem { level: 'error' | 'warn'; code: string; text: L; path: Path; /** Casilla, si es de un mapa. */ at?: { map: number; x: number; y: number } }

const REF_NAMES: Partial<Record<RefKind, L>> = {
  actor: l('el personaje', 'the character'), skill: l('la habilidad', 'the skill'), enemy: l('el enemigo', 'the enemy'), troop: l('el grupo', 'the troop'), item: l('el objeto', 'the item'), status: l('el estado', 'the status'),
  element: l('el elemento', 'the element'), slot: l('el espacio de equipo', 'the equipment slot'), map: l('el mapa', 'the map'), character: l('el gráfico', 'the graphic'), face: l('la cara', 'the face'), icon: l('el ícono', 'the icon'),
  tutorial: l('el tutorial', 'the tutorial'), cutaway: l('la cinemática', 'the cinematic'), common: l('el evento común', 'the common event'), tileset: l('el tileset', 'the tileset'), event: l('el evento', 'the event'),
};
/** Sin archivo suenan igual, sintetizados: no son un error. */
const SOFT: ReadonlySet<RefKind> = new Set<RefKind>(['music', 'sfx', 'flag', 'var', 'self', 'plate']);

/** Qué le pasa a una fórmula, en palabras. */
export const FORMULA_ERRORS: Record<FormulaError['code'], L> = {
  unknownVar: l('no existe la variable', 'unknown variable'), unknownFunction: l('no existe la función', 'unknown function'), args: l('cantidad incorrecta de valores en', 'wrong number of values in'),
  end: l('está incompleta', 'it is incomplete'), unexpected: l('elemento inesperado', 'unexpected'), deep: l('tiene demasiados niveles de paréntesis', 'too many nested levels'),
};

const LINT: Record<string, L> = {
  'transferencia que no se puede pisar': l('El jugador no puede pisar esta transferencia', 'The player can’t step on this transfer'), 'evento de contacto que no se puede pisar': l('El jugador no puede pisar este evento', 'The player can’t step on this event'),
  'transferencia inalcanzable': l('El jugador no puede llegar a esta transferencia', 'The player can’t reach this transfer'), 'evento de acción inalcanzable': l('El jugador no puede llegar a este evento', 'The player can’t reach this event'),
  'borde abierto sin transferencia': l('El jugador puede llegar al borde del mapa, pero no hay una transferencia', 'The player can reach the edge of the map, but there’s no transfer there'),
};

/** Lo que la revisión mira de una parte del proyecto. */
interface Seen { refs: Use[]; spots: Pick<Spot, 'field' | 'value' | 'path' | 'owner'>[] }
const seenMaps = new WeakMap<object, Seen & { id: number; meta: unknown; plugins: unknown }>();
function look(p: Project, run: (w: Walk) => void): Seen {
  const out: Seen = { refs: [], spots: [] }, ref = refVisit(u => { if (!SOFT.has(u.kind)) out.refs.push(u); });
  run(new Walk(p, s => {
    const { field, value, path, owner } = s;
    ref(s);
    if (field.kind === 'formula' || field.kind === 'commands' || field.kind === 'branches' || (field.kind === 'ref' && (field.ref === 'map' || value === ''))) out.spots.push({ field, value, path, owner });
  }));
  return out;
}
/** Lo de un mapa. Leer todos sus eventos es lo más caro de la revisión: mientras no cambie, se recuerda (solo si está congelado, como lo deja immer). */
function lookMap(p: Project, id: number): Seen {
  const { meta, events } = p.maps[id], had = seenMaps.get(events);
  if (had && had.id === id && had.meta === meta && had.plugins === p.plugins) return had;
  const seen = look(p, w => { w.map(id); });
  if (Object.isFrozen(events) && Object.isFrozen(meta) && Object.isFrozen(p.plugins)) seenMaps.set(events, { ...seen, id, meta, plugins: p.plugins });
  return seen;
}

type Lint = ReturnType<typeof lintMap>;
const reached = new WeakMap<object, { events: unknown; arrivals: string; found: Lint }>();
/** Lo que nadie alcanza en un mapa. Se recuerda igual que lo de `lookMap`. */
function reach(id: number, { meta, events }: MapDoc, to: [number, number][]): Lint {
  const arrivals = JSON.stringify(to), had = reached.get(meta);
  if (had && had.events === events && had.arrivals === arrivals) return had.found;
  const found = lintMap({ id, name: meta.name, width: meta.width, height: meta.height, collision: meta.collision, counter: meta.counter, events, arrivals: to });
  if (Object.isFrozen(meta) && Object.isFrozen(events)) reached.set(meta, { events, arrivals, found });
  return found;
}

/** `assets`: los archivos de la carpeta `assets/` (sin esa parte); sin la lista, no se revisan. */
export function validate(p: Project, assets?: ReadonlySet<string>): Problem[] {
  const out: Problem[] = [];
  const add = (level: Problem['level'], code: string, es: string, en: string, path: Path, at?: Problem['at']) => { out.push({ level, code, text: l(es, en), path, ...(at ? { at } : {}) }); };
  /** La casilla del evento al que pertenece una ruta. */
  const cell = (path: Path): Problem['at'] => {
    if (path[0] !== 'maps' || path[2] !== 'events') return undefined;
    const e = p.maps[Number(path[1])]?.events[Number(path[3])];
    return e && { map: Number(path[1]), x: e.x, y: e.y };
  };

  // Referencias
  const known = new Map<RefKind, Set<string>>();
  const ids = (kind: RefKind) => { let s = known.get(kind); if (!s) { s = new Set(idsOf(p, kind)); known.set(kind, s); } return s; };
  const parts = [look(p, w => { w.base(); }), ...mapIds(p).map(id => lookMap(p, id))], loose: Use[] = [];
  looseRefs(p, u => { if (!SOFT.has(u.kind)) loose.push(u); });
  for (const u of [...parts.flatMap(q => q.refs), ...loose]) {
    if (FILE_REFS.has(u.kind)) {
      // El archivo de una canción del compositor se escribe solo al guardar o jugar.
      if (assets && !assets.has(u.id) && !(u.path[1] === 'audio' && u.path[2] === 'music' && Object.hasOwn(p.data.audio.songs, String(u.path[3])))) add('error', 'file', `Falta el archivo «${u.id}»`, `The file “${u.id}” is missing`, u.path, cell(u.path));
      continue;
    }
    // Un objetivo es un evento del mismo mapa; en un evento común no se sabe de cuál.
    if (u.kind === 'event') { if (u.path[0] !== 'maps' || p.maps[Number(u.path[1])].events.some(e => e.id === Number(u.id))) continue; }
    else if (ids(u.kind).has(u.id)) continue;
    const name = REF_NAMES[u.kind] ?? l(u.kind, u.kind);
    add('error', 'ref', `No existe ${name.es} «${u.id}»`, `${name.en[0].toUpperCase()}${name.en.slice(1)} “${u.id}” doesn’t exist`, u.path, cell(u.path));
  }

  // Fórmulas y comandos
  const commands = commandsOf(p), off = new Set(Object.keys(p.plugins).filter(id => !p.manifest.plugins.includes(id)));
  const asleep = (v: unknown, path: Path) => {
    if (off.size && Array.isArray(v)) v.forEach((c: { t?: string } | null, i) => { const id = String(c?.t ?? '').split(':')[0]; if (off.has(id)) add('warn', 'plugin-off', `Este comando es de «${p.plugins[id].name}», que está desactivado`, `This command belongs to “${p.plugins[id].name}”, which is turned off`, [...path, i], cell(path)); });
  };
  const unknown = (v: unknown, path: Path) => {
    if (Array.isArray(v)) v.forEach((c: { t?: string } | null, i) => { if (!c?.t || !commands[c.t]) add('error', 'command', `Comando desconocido: ${c?.t ?? '?'}`, `Unknown command: ${c?.t ?? '?'}`, [...path, i], cell(path)); });
  };
  for (const { field, value, path, owner } of parts.flatMap(q => q.spots)) {
    if (field.kind === 'formula') {
      const e = checkFormula(value as Expr, field.vars);
      if (e) { const why = FORMULA_ERRORS[e.code]; add('error', 'formula', `Fórmula: ${why.es}${e.token && ` «${e.token}»`}`, `Formula: ${why.en}${e.token && ` “${e.token}”`}`, path); }
    } else if (field.kind === 'commands') { unknown(value, path); asleep(value, path); }
    else if (field.kind === 'branches' && Array.isArray(value)) value.forEach((b, i) => { unknown(b, [...path, i]); asleep(b, [...path, i]); });
    else if (field.kind === 'ref' && field.ref === 'map' && path[0] !== 'manifest' && typeof owner.x === 'number' && typeof owner.y === 'number') {
      const m = p.maps[Number(value)]?.meta;
      if (m && (owner.x >= m.width || owner.y >= m.height)) add('error', 'place', `El destino está fuera de «${m.name}»`, `The destination is outside “${m.name}”`, path, cell(path));
    } else if (field.kind === 'ref' && !field.optional && value === '' && !SOFT.has(field.ref)) add('warn', 'empty', `Falta elegir: ${field.label.es}`, `Nothing selected: ${field.label.en}`, path, cell(path));
  }

  // Plugins y canciones
  p.manifest.plugins.forEach(id => { if (!Object.hasOwn(p.plugins, id)) add('error', 'plugin', `Falta el plugin «${id}»`, `The plugin “${id}” is missing`, ['plugins', id]); });
  for (const id of Object.keys(p.plugins)) if (!PLUGIN_ID.test(id)) add('error', 'plugin-id', `La carpeta del plugin «${id}» solo puede usar minúsculas, números y guiones`, `The plugin folder “${id}” can only use lowercase letters, numbers and hyphens`, ['plugins', id]);
  for (const [id, s] of Object.entries(p.data.audio.songs)) for (const e of songErrors(s)) {
    const n = e.section + 1, [es, en] = e.what === 'chord' ? [`acorde desconocido «${e.text}»`, `unknown chord “${e.text}”`] : e.what === 'bar' ? ['un compás de la melodía tiene un error', 'a melody bar has an error'] : ['no tiene compases', 'it has no bars'];
    add('error', 'song', `Canción «${id}», sección ${n}: ${es}`, `Song “${id}”, section ${n}: ${en}`, ['data', 'audio', 'songs', id, e.part, e.section]);
  }

  p.data.audio.sfxAliases.forEach(([re], i) => { if (re && !aliasPattern(re)) add('error', 'alias', `Nombres alternativos: la expresión «${re}» tiene un error`, `Alternative names: the expression “${re}” has an error`, ['data', 'audio', 'sfxAliases', i]); });

  // Inicio
  const start = p.manifest.start, map = p.maps[start.map];
  if (!mapIds(p).length) add('error', 'maps', 'El juego no tiene mapas', 'The game has no maps', ['maps']);
  else if (map && (start.x >= map.meta.width || start.y >= map.meta.height)) add('error', 'start', 'La partida empieza fuera del mapa', 'The game starts outside the map', ['manifest', 'start']);
  else if (map && map.meta.collision[start.y * map.meta.width + start.x] === 15) add('error', 'start', 'La partida empieza en una casilla bloqueada', 'The game starts on a blocked tile', ['manifest', 'start'], { map: start.map, x: start.x, y: start.y });
  if (!start.party.length) add('error', 'party', 'El equipo inicial está vacío', 'The starting party is empty', ['manifest', 'start', 'party']);
  // El motor usa siempre esta habilidad para el ataque común.
  if (!p.data.skills.attack) add('error', 'attack', 'Falta la habilidad «attack», la del ataque común', 'The “attack” skill, the basic attack, is missing', ['data', 'skills']);
  for (const [id, t] of Object.entries(p.data.troops)) if (!t.members.length) add('warn', 'troop', `El grupo «${t.name || id}» no tiene enemigos`, `The troop “${t.name || id}” has no enemies`, ['data', 'troops', id]);

  // Mapas: medidas, ids repetidos y lo que nadie alcanza.
  const events = new Map(mapIds(p).map(id => [id, p.maps[id].events]));
  const arrivals = arrivalsOf(events, start);
  for (const id of mapIds(p)) {
    const { meta, tiled } = p.maps[id], n = meta.width * meta.height;
    if (tiled.width !== meta.width || tiled.height !== meta.height || meta.collision.length !== n || tiled.layers.some(y => y.type === 'tilelayer' && y.data.length !== n)) { add('error', 'size', `Las medidas del mapa «${meta.name}» no coinciden`, `The sizes of the map “${meta.name}” don’t match`, ['maps', id]); continue; }
    if (new Set(tiled.layers.map(y => y.name)).size !== tiled.layers.length) add('error', 'layers', `Dos capas de «${meta.name}» se llaman igual`, `Two layers of “${meta.name}” share a name`, ['maps', id]);
    const seen = new Set<number>();
    p.maps[id].events.forEach((e, i) => {
      if (seen.has(e.id)) add('error', 'event-id', `Hay dos eventos con el número ${e.id}`, `Two events share the number ${e.id}`, ['maps', id, 'events', i], { map: id, x: e.x, y: e.y });
      seen.add(e.id);
    });
    for (const q of reach(id, p.maps[id], arrivals.get(id) ?? [])) {
      // Un borde cerrado hacia afuera ya está resuelto.
      if (q.kind.startsWith('borde')) {
        const c = meta.collision[q.y * meta.width + q.x], open = [[q.y === meta.height - 1, 1], [q.x === 0, 2], [q.x === meta.width - 1, 4], [q.y === 0, 8]] as const;
        if (open.every(([edge, bit]) => !edge || c & bit)) continue;
      }
      const text = LINT[q.kind] ?? l(q.kind, q.kind), i = p.maps[id].events.findIndex(e => e.x === q.x && e.y === q.y);
      add('warn', 'lint', text.es, text.en, i < 0 ? ['maps', id] : ['maps', id, 'events', i], { map: id, x: q.x, y: q.y });
    }
  }
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'error' ? -1 : 1));
}
