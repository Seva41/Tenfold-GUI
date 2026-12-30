// Los plugins del proyecto. El editor los compila a un módulo cada uno; aquí se cargan (solo si hay), se les da la API de
// `plugin-api.d.ts` y se juntan sus comandos y sus cambios a las escenas. Un plugin que falla se avisa y no detiene el juego.
import { activePlugins, settingValues, type AnyCmd } from '@tenfold-studio/core';
import type { CustomCmd } from 'tenfold-engine/events/dsl';
import type { Ctx } from 'tenfold-engine/events/interp';
import type Phaser from 'phaser';
import * as flow from './flow';
import type { CommandContext, Fields, PluginApi } from './plugin-api';
import { assetUrl, PROJECT_URL, session } from './session';

type Run = (fields: Fields, ctx: CommandContext) => Promise<boolean | void> | boolean | void;
type AnyClass = abstract new (...args: never[]) => unknown;
type Change = (Base: AnyClass) => AnyClass;
export type SceneName = 'map' | 'battle' | 'ui' | 'title' | 'cutaway';

const commands = new Map<string, Run>(), changes: Record<SceneName, { id: string; change: Change }[]> = { map: [], battle: [], ui: [], title: [], cutaway: [] };
const scenes: { id: string; make: () => unknown }[] = [], starts: { id: string; run: (game: unknown) => void }[] = [];
const menu: { id: string; label: string | (() => string); run: () => Promise<void> | void }[] = [];
const trouble = (id: string, e: unknown) => { console.error(`Plugin «${id}»: ${e instanceof Error ? e.message : String(e)}`); };

// Los módulos que un plugin puede importar: las mismas copias que usa el juego, y solo se piden si alguno las necesita.
const engine = import.meta.glob(['../../../node_modules/tenfold-engine/src/**/*.ts', '!**/*.d.ts']);
const loaders: Record<string, () => Promise<unknown>> = { phaser: () => import('phaser') };
for (const [file, load] of Object.entries(engine)) loaders[`tenfold-engine/${file.replace(/^.*\/tenfold-engine\/src\//, '').replace(/\.ts$/, '')}`] = load;
const shared: Record<string, unknown> = {};
/** Lo llama el encabezado de cada plugin compilado, antes de su código. */
async function need(names: readonly string[]) {
  await Promise.all(names.map(async n => {
    if (n in shared) return;
    const load = loaders[n];
    if (!load) throw new Error(`no existe el módulo «${n}»`);
    // Hereda del módulo en vez de copiarlo: así un valor que cambia (los textos del idioma) se ve al día.
    shared[n] = Object.create(await load() as object, { __esModule: { value: true } });
  }));
}

function api(id: string, settings: Record<string, unknown>): PluginApi {
  const extend = (scene: SceneName) => (change: (Base: never) => unknown) => { changes[scene].push({ id, change: change as unknown as Change }); };
  return {
    id, settings, get project() { return session().project; }, get save() { return session().save; },
    command: (name, run) => { commands.set(`${id}:${name}`, run); },
    say: async (text, who) => { await flow.ui().say({ text, ...(who ? { who } : {}) }); }, choice: (options, cancel) => flow.ui().choice(options, cancel), toast: text => { void flow.ui().toast(text); },
    sound: name => { session().se(name); }, run: (cmds, map, event) => flow.runCommands(cmds as AnyCmd[], map ?? session().save.map, event ?? 0), asset: assetUrl, map: flow.map, ui: flow.ui,
    extendMap: extend('map'), extendBattle: extend('battle'), extendUi: extend('ui'), extendTitle: extend('title'), extendCutaway: extend('cutaway'),
    addMenuEntry: (label, run) => { menu.push({ id, label, run }); }, addScene: make => { scenes.push({ id, make }); }, onStart: run => { starts.push({ id, run }); },
  };
}

export async function loadPlugins(): Promise<void> {
  const { project } = session(), list = activePlugins(project);
  if (!list.length) return;
  Object.assign(globalThis, { tenfoldModules: shared, tenfoldNeed: need });
  // De a uno y en orden: el segundo puede apoyarse en lo que cambió el primero.
  for (const m of list) {
    try {
      const mod = await import(/* @vite-ignore */ new URL(`${PROJECT_URL}plugins/${encodeURIComponent(m.id)}.js`, location.href).href) as { default?: (api: PluginApi) => unknown };
      if (typeof mod.default !== 'function') throw new Error('main.ts no exporta una función por defecto');
      await mod.default(api(m.id, settingValues(project, m)));
    } catch (e) { trouble(m.id, e); }
  }
}

/** La clase de una escena con los cambios de los plugins encima. */
export function extended<T extends AnyClass>(scene: SceneName, Base: T): T {
  let out: AnyClass = Base;
  for (const { id, change } of changes[scene]) {
    try { const next = change(out); if (typeof next === 'function') out = next; else throw new Error(`el cambio a la escena «${scene}» no devolvió una clase`); } catch (e) { trouble(id, e); }
  }
  return out as T;
}
export const pluginScenes = (): Phaser.Scene[] => scenes.flatMap(({ id, make }) => { try { return [make() as Phaser.Scene]; } catch (e) { trouble(id, e); return []; } });
export function pluginsReady(game: Phaser.Game) { for (const { id, run } of starts) try { run(game); } catch (e) { trouble(id, e); } }

/** Las entradas que los plugins suman al menú principal. */
export const pluginMenu = (): { label: () => string; run: () => Promise<void> }[] => menu.map(({ id, label, run }) => ({
  label: () => { try { return typeof label === 'function' ? label() : label; } catch (e) { trouble(id, e); return id; } },
  run: async () => { try { await run(); } catch (e) { trouble(id, e); } },
}));

/** Corre un comando de un plugin. `undefined`: ninguno lo atiende. */
export function pluginCommand(cmd: CustomCmd, ctx: Ctx<CustomCmd>): Promise<boolean | void> | undefined {
  const run = commands.get(cmd.t);
  if (!run) return undefined;
  return (async () => { try { return await run(cmd as unknown as Fields, ctx as unknown as CommandContext); } catch (e) { trouble(cmd.t.split(':')[0], e); } })();
}
