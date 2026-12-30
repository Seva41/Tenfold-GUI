// La partida: interruptores, objetos, dinero y equipo vienen del motor (RpgState); aquí, dónde está el jugador, los nombres
// elegidos, el bestiario, lo recorrido del mapa mundi y el tiempo de juego.
import type { Setup } from './bundle';
import type { Project } from './project';
import { buildProgression } from './runtime';
import type { FoeLog } from 'tenfold-engine/battle/bestiary';
import type { Dir } from 'tenfold-engine/events/dsl';
import { RpgState } from 'tenfold-engine/rpg/state';
import { count, finite, int, isRecord, isStringList, numList, oneOf, own, record, str } from 'tenfold-engine/save/sanitize';

const DIRS = ['down', 'left', 'right', 'up'] as const;
const isFoeLog = (v: unknown): v is FoeLog => isRecord(v) && count(v.seen) && count(v.won) && finite(v.lv) && finite(v.hp) && Array.isArray(v.maps) && v.maps.every(finite);

export class Save extends RpgState {
  map: number;
  x: number;
  y: number;
  dir: Dir;
  hidden = false;
  /** Nombres que eligió el jugador. */
  names: Record<string, string> = {};
  foes: Record<string, FoeLog> = {};
  bestiary: Record<string, string[]> = {};
  /** Mapas visitados y casillas recorridas del mapa mundi. */
  visited: number[] = [];
  walked: number[] = [];
  /** Segundos de juego. */
  time = 0;
  readonly progression: ReturnType<typeof buildProgression>;

  constructor(readonly project: Project) {
    super();
    const s = project.manifest.start;
    this.map = s.map; this.x = s.x; this.y = s.y; this.dir = s.dir;
    this.progression = buildProgression(project);
  }

  override get maxActive() { return this.project?.manifest.start.maxActive ?? 4; }
  actorDef(id: string) { return own(this.project.data.actors, id); }
  itemDef(id: string) { return this.project.data.items[id]; }
  nameOf(id: string) { return own(this.names, id) ?? own(this.project.data.actors, id)?.name ?? id; }
  get heroName() { const first = this.project.manifest.start.party[0]; return first ? this.nameOf(first) : ''; }
  get everyone() { return [...this.party, ...this.reserve]; }
  get partyLevel() { const l = this.party.map(id => this.actor(id).level); return l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : 1; }

  /** Al unirse, el equipo inicial (si no trae nada puesto). */
  protected override onJoin(id: string) {
    const st = this.actor(id) as unknown as Record<string, unknown>, def = this.actorDef(id), slots = this.progression.slots;
    if (slots.some(s => st[s])) return;
    for (const slot of slots) { const item = def?.equipment?.[slot]; if (item && this.canEquip(id, slot, item)) st[slot] = item; }
    const s = this.stats(id);
    Object.assign(st, { hp: s.hp, mp: s.mp });
  }

  static fresh(project: Project): Save {
    const p = new Save(project), s = project.manifest.start;
    for (const id of s.party) if (own(project.data.actors, id)) p.join(id);
    p.gold = s.gold;
    for (const [id, n] of Object.entries(s.items)) if (n > 0 && own(project.data.items, id)) p.addItem(id, n);
    return p;
  }

  /** Adelanta una partida nueva para probar algo que pasa más tarde. */
  setUp(s: Setup) {
    const { actors, items } = this.project.data;
    for (const id of s.join ?? []) if (own(actors, id)) this.join(id);
    if (s.level !== undefined) for (const id of this.everyone) this.actors[id] = { ...this.actor(id), level: Math.max(1, Math.min(this.progression.maxLevel, Math.round(s.level))) };
    if (s.gold !== undefined) this.gold = Math.max(0, Math.round(s.gold));
    for (const [id, n] of Object.entries(s.items ?? {})) if (own(items, id) && n > 0) this.addItem(id, Math.round(n));
    Object.assign(this.flags, s.flags);
    Object.assign(this.vars, s.vars);
    this.healAll();
  }

  toJSON() {
    return {
      ...this.partyJSON(), actors: this.actors, map: this.map, x: this.x, y: this.y, dir: this.dir, hidden: this.hidden, names: this.names,
      foes: this.foes, bestiary: this.bestiary, visited: this.visited, walked: this.walked, time: Math.round(this.time),
    };
  }

  /** Lee una partida revisando cada valor: puede venir dañada, editada a mano o de una versión anterior del juego. */
  static fromJSON(project: Project, d: unknown): Save {
    const p = new Save(project), r = isRecord(d) ? d : {};
    p.readParty(r, id => !!own(project.data.actors, id));
    p.readActors(r.actors);
    for (const id of Object.keys(p.items)) if (!own(project.data.items, id)) delete p.items[id];
    if (!p.party.length) for (const id of project.manifest.start.party) p.join(id);
    const map = typeof r.map === 'number' ? own(project.maps as Record<string, Project['maps'][number]>, String(r.map)) : undefined;
    if (map) { p.map = map.meta.id; p.x = int(r.x, 0, map.meta.width - 1, 0); p.y = int(r.y, 0, map.meta.height - 1, 0); }
    p.dir = oneOf(DIRS, r.dir, p.dir);
    p.hidden = r.hidden === true;
    p.names = record(r.names, (v): v is string => typeof v === 'string' && !!v.trim(), v => str(v, '', 20));
    p.foes = record(r.foes, isFoeLog, f => ({ ...f, maps: [...f.maps] }));
    p.bestiary = record(r.bestiary, isStringList, l => [...l]);
    p.visited = numList(r.visited); p.walked = numList(r.walked);
    p.time = count(r.time) ? r.time : 0;
    return p;
  }
}
export type SaveData = ReturnType<Save['toJSON']>;
