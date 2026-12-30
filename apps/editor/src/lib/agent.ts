// El proyecto abierto para un agente: las herramientas corren aquí, sobre lo mismo que está en pantalla, y cada cambio entra en
// la historia como uno más. Los pedidos llegan del proceso principal, que ya revisó quién los manda.
import { AgentError, Toolbox, type AgentHost } from '@tenfold-studio/agent';
import { makeBundle, type L, type TrialResult } from '@tenfold-studio/core';
import type { StoryReport } from '@tenfold-studio/core/story';
import { create } from 'zustand';
import type { AgentStatus } from '../../electron/api';
import { api } from './api';
import type { SimAsk, SimNews } from './sim.worker';
import { change, explain, isDirty, prepare, readPlugin, redo, save, undo, useStore } from './store';
import type { StoryAsk, StoryNews } from './story.worker';
import { SECTIONS } from './strings';
import { now, work } from './work';

export const useAgent = create<AgentStatus>(() => ({ on: false, plugins: false, last: null, error: '', command: null, url: '' }));

const LEVEL_FIGHTS = 200, MARK = 'Agent: ';
const get = useStore.getState;
/** Corre algo en un trabajador propio: el del simulador de la pantalla sigue siendo de quien la usa. */
function hire<N, R>(worker: Worker, ask: unknown, hear: (n: N, done: (r: R) => void, fail: (e: Error) => void) => void): Promise<R> {
  return new Promise<R>((done, fail) => {
    worker.onmessage = ({ data }: MessageEvent<N>) => { hear(data, done, fail); };
    worker.onerror = e => { fail(new Error(e.message || 'worker')); };
    worker.postMessage(ask);
  }).finally(() => { worker.terminate(); });
}
/** Lo que dice el proceso principal lo puede corregir el agente: un archivo mal nombrado, un juego que no está abierto. */
async function said<T>(run: Promise<T>): Promise<T> { try { return await run; } catch (e) { throw new AgentError(explain(e).en); } }
/** Un agente deshace lo suyo; lo que hizo la persona, no. */
function mine(l: L | undefined, what: string) { if (l && !l.en.startsWith(MARK)) throw new AgentError(`The step to ${what} was made by the person: ${l.en}. Ask them first`); return l ?? null; }

const host: AgentHost = {
  kind: 'studio',
  project: now,
  assets: () => get().assets,
  change: (label, recipe) => { change(label, recipe); },
  dirty: () => isDirty(get()),
  async save() {
    if (await save()) return { ok: true, conflicts: [] };
    const { conflict } = get();
    return { ok: false, conflicts: conflict, ...(conflict.length ? {} : { note: 'Not saved: Tenfold Studio is showing the reason to the person' }) };
  },
  undo: () => { const l = mine(get().past.at(-1)?.label, 'undo'); if (l) undo(); return l; },
  redo: () => { const l = mine(get().future[0]?.label, 'redo'); if (l) redo(); return l; },
  looking() {
    const p = now(), { section, tab } = get(), w = work();
    if (section === 'maps' && w.view === 'maps' && p.maps[w.map]) return [`maps/${w.map}${w.event === null ? '' : `/events/#${w.event}${w.page ? `/pages/${w.page}` : ''}`}${w.cell && w.event === null ? `, tile ${w.cell.join(',')}` : ''}`];
    const picked = (SECTIONS[section].docs as readonly string[]).includes(tab) ? w.picked[tab as keyof typeof w.picked] : undefined;
    return [picked ? `${tab}/${picked}` : `${SECTIONS[section].name.en}${tab in p.data ? `, ${tab}` : ''}`];
  },
  simulate(trial, fights, levels) {
    let result: TrialResult;
    const out: [number, number][] = [];
    return hire<SimNews, { result: TrialResult; levels: [number, number][] }>(new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' }), { id: 1, project: now(), trial, fights, levels, each: Math.min(fights, LEVEL_FIGHTS) } satisfies SimAsk, (n, done, fail) => {
      if (n.kind === 'result') ({ result } = n); else if (n.kind === 'level') out.push([n.level, n.win]); else if (n.kind === 'end') done({ result, levels: out }); else fail(new Error(n.message));
    });
  },
  story: maxSteps => hire<StoryNews, StoryReport>(new Worker(new URL('./story.worker.ts', import.meta.url), { type: 'module' }), { id: 1, project: now(), maxSteps } satisfies StoryAsk, (n, done, fail) => { if (n.kind === 'end') done(n.report); else if (n.kind === 'error') fail(new Error(n.message)); }),
  async play(ask) {
    if (ask.do !== 'start') return said(api.agentPlay(ask, null));
    const p = await prepare();
    if (!p) throw new AgentError('The project was closed');
    const { from, trial, setup } = ask;
    return said(api.agentPlay({ do: 'start' }, makeBundle(p, { dev: true, ...(from ? { from } : {}), ...(trial ? { trial } : {}), ...(setup ? { setup } : {}) })));
  },
  canWritePlugins: () => useAgent.getState().plugins,
  pluginFiles: id => said(api.pluginFiles(id)),
  createPlugin: async (id, files) => { await said(api.createPlugin(id, files)); await readPlugin(id); },
  async writePlugin(id, file, text) {
    if (!Object.keys(await said(api.pluginFiles(id))).length) throw new AgentError(`There is no plugin “${id}”. Use create first`);
    const errors = await said(api.writePlugin(id, file, text));
    await readPlugin(id);
    return errors;
  },
  async checkPlugin(id) { if (!(await said(api.pluginFiles(id)))['plugin.json']) throw new AgentError(`There is no plugin “${id}”`); return said(api.checkPlugin(id)); },
  docs: () => api.guides(),
};

/** Atiende a los agentes mientras la ventana esté abierta. */
export function connectAgent(): () => void {
  let box = new Toolbox(host), dir = '';
  const off = [
    api.onAgent(s => { useAgent.setState(s, true); }),
    api.onAgentAsk(async a => {
      const s = get();
      if (!s.project) { await api.agentReply(a.id, { text: 'The project is still opening. Try again', error: true }); return; }
      // Otro proyecto: lo que cada agente leyó del anterior ya no vale.
      if (s.dir !== dir) { box = new Toolbox(host); ({ dir } = s); }
      await api.agentReply(a.id, await box.reply(a.tool, a.args, a.client));
    }),
  ];
  void api.agent().then(s => { useAgent.setState(s, true); });
  return () => { off.forEach(f => { f(); }); };
}
