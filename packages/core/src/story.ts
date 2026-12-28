// «Probar la historia»: el recorrido automático del motor (`dev/walker`) sobre un proyecto. Juega sin gráficos, da los
// combates por ganados y dice hasta dónde llegó: qué pasos dio, qué mapas y eventos no alcanzó nunca y si pasó por los
// créditos. No reemplaza a jugarlo: avisa de una puerta que nadie puede abrir.
import { Walker, headlessHost, type WalkState } from 'tenfold-engine/dev/walker';
import type { Cmd, CustomCmd, MapEvent } from 'tenfold-engine/events/dsl';
import { activePage, run, type Ctx, type Host } from 'tenfold-engine/events/interp';
import { mapIds, type Project } from './project';
import { Save } from './save';
import type { PlayerCmd } from './descriptors/events';

export interface StoryStep { map: number; event: number; name: string; /** Lo primero que dijo. */ text: string; /** Hizo falta cambiar la formación o probar varias acciones. */ hard: boolean }
export interface StoryReport {
  steps: StoryStep[];
  /** Llegó a los créditos o a volver al título. */
  ending: 'credits' | 'title' | null;
  /** Por qué se detuvo: no quedaba nada por hacer, se cortó, o llegó al tope de pasos. */
  why: 'done' | 'stopped' | 'limit';
  maps: { reached: number[]; missed: number[] };
  /** Eventos con comandos que nunca corrieron, en mapas a los que sí se llegó. */
  missed: { map: number; event: number; name: string; x: number; y: number }[];
  /** Comandos de plugins que el recorrido se saltó: no sabe qué hacen. */
  skipped: string[];
  /** Eventos que repiten sin fin y hubo que cortar. */
  endless: { map: number; event: number }[];
}
export interface StoryOptions {
  maxSteps?: number;
  onStep?: (s: StoryStep, n: number) => void;
  /** Se pregunta entre pasos. */
  stop?: () => boolean | Promise<boolean>;
}

const TICK = '~tick';
/** Vueltas de un bucle antes de darlo por infinito. */
const MAX_LOOPS = 300;
class Endless extends Error {}

/** Pone una marca al comienzo de cada bucle: sin ella, uno sin salida dejaría el recorrido colgado. */
function guard(cmds: Cmd<CustomCmd>[]): Cmd<CustomCmd>[] {
  return cmds.map(c => {
    const o: Record<string, unknown> = { ...c };
    for (const k of ['then', 'else', 'cmds', 'win', 'lose', 'escape']) if (Array.isArray(o[k])) o[k] = guard(o[k] as Cmd<CustomCmd>[]);
    if (Array.isArray(o.branches)) o.branches = (o.branches as Cmd<CustomCmd>[][]).map(guard);
    if (c.t === 'loop') o.cmds = [{ t: TICK }, ...(o.cmds as Cmd<CustomCmd>[])];
    return o as unknown as Cmd<CustomCmd>;
  });
}

const clone = (s: Save): Save => Object.assign(Object.create(Object.getPrototypeOf(s) as object) as Save, s, {
  flags: { ...s.flags }, vars: { ...s.vars }, self: { ...s.self }, items: { ...s.items }, party: [...s.party], reserve: [...s.reserve], actors: structuredClone(s.actors), names: { ...s.names },
});

export async function walkStory(p: Project, o: StoryOptions = {}): Promise<StoryReport> {
  const events = new Map(mapIds(p).map(id => {
    const { meta } = p.maps[id];
    // Un evento de acción sobre una casilla bloqueada (una cama) se usa desde al lado, como uno sólido.
    const beside = (e: { x: number; y: number }, trigger: string) => trigger === 'action' && meta.collision[e.y * meta.width + e.x] === 15;
    return [id, p.maps[id].events.map(e => ({ ...e, pages: e.pages.map(g => ({ ...g, cmds: guard(g.cmds as unknown as Cmd<CustomCmd>[]), ...(beside(e, g.trigger) ? { priority: 'same', through: false } : {}) })) }) as unknown as MapEvent<CustomCmd>)];
  }));
  const common = new Map(Object.entries(p.data.common).map(([id, c]) => [id, guard(c.cmds as unknown as Cmd<CustomCmd>[])]));
  const ran = new Set<string>(), skipped = new Set<string>(), endless = new Map<string, { map: number; event: number }>();
  let ending: StoryReport['ending'] = null;
  /** Lo que termina la partida solo cuenta si el recorrido eligió ese camino: se anota en la propia partida. */
  const ENDED = '~ending';

  const exec = async (cmds: Cmd<CustomCmd>[], ctx: Ctx<CustomCmd, Save & WalkState, Host>, depth: number): Promise<boolean> => {
    let loops = 0;
    const custom = async (raw: CustomCmd): Promise<boolean | void> => {
      if (raw.t === TICK) { if (++loops > MAX_LOOPS) throw new Endless(); return; }
      const c = raw as unknown as PlayerCmd;
      switch (c.t) {
        case 'common': { const list = common.get(c.id); if (list && depth < 50) await exec(list, ctx, depth + 1); return; }
        case 'gauntlet': return c.win ? exec(c.win as unknown as Cmd<CustomCmd>[], ctx, depth) : undefined;
        case 'title': ctx.state.flags[`${ENDED}:title`] = true; return true;
        case 'cutaway': case 'toast': case 'zone': case 'menu': case 'note': return;
        default: skipped.add(raw.t);
      }
    };
    return run(cmds, { ...ctx, custom });
  };

  const walker = new Walker<CustomCmd, Save & WalkState, unknown>({
    events,
    meta: map => { const m = p.maps[map]?.meta; return m ? { ...m, name: '' } : { width: 0, height: 0, collision: [], counter: [], name: '' }; },
    clone: s => clone(s), toJSON: s => s.toJSON(), fromJSON: d => Save.fromJSON(p, d),
    create: () => Save.fresh(p),
    activePage: (ev, s, map) => activePage(ev, s, map),
    fixed: p.data.interface.fixed,
    host: (s, answers, log) => headlessHost(s, answers, log, { credits: async () => { s.flags[`${ENDED}:credits`] = true; } }),
    run: async (cmds, ctx) => {
      ran.add(`${ctx.map}/${ctx.event}`);
      try { await exec(cmds, ctx, 0); } catch (e) {
        if (!(e instanceof Endless)) throw e;
        endless.set(`${ctx.map}/${ctx.event}`, { map: ctx.map, event: ctx.event });
      }
    },
  });

  const steps: StoryStep[] = [], max = o.maxSteps ?? 500, names = new Map(mapIds(p).flatMap(id => p.maps[id].events.map(e => [`${id}/${e.id}`, e.name] as const)));
  let why: StoryReport['why'] = 'done';
  walker.s = await walker.settle(walker.s);
  walker.remember();
  for (;;) {
    if (await o.stop?.()) { why = 'stopped'; break; }
    if (steps.length >= max) { why = 'limit'; break; }
    const label = await walker.step();
    if (label === null) break;
    // El motor describe el paso en una frase: de ahí salen el mapa, el evento y lo primero que se dijo.
    const at = [...label.matchAll(/mapa (\d+) «» evento (\d+) \(/g)].at(-1), map = Number(at?.[1] ?? 0), event = Number(at?.[2] ?? 0), name = names.get(`${map}/${event}`) ?? '';
    const step = { map, event, name, text: at ? label.slice(at.index + at[0].length + name.length + 1).replace(/^: /, '') : '', hard: label.startsWith('[') };
    steps.push(step);
    o.onStep?.(step, steps.length);
    if (walker.s.flags[`${ENDED}:credits`]) ending = 'credits'; else if (walker.s.flags[`${ENDED}:title`]) ending ??= 'title';
  }

  const reached = new Set([...walker.touched, ...walker.visited]), ids = mapIds(p);
  return {
    steps, ending, why, skipped: [...skipped].sort(), endless: [...endless.values()],
    maps: { reached: ids.filter(id => reached.has(id)), missed: ids.filter(id => !reached.has(id)) },
    missed: ids.filter(id => reached.has(id)).flatMap(id => p.maps[id].events.filter(e => e.pages.some(g => g.cmds.length) && !ran.has(`${id}/${e.id}`)).map(e => ({ map: id, event: e.id, name: e.name, x: e.x, y: e.y }))),
  };
}
