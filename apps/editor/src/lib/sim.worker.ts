// El simulador, fuera del hilo de la interfaz: pelea de a tandas y avisa cómo va. Un pedido nuevo deja atrás al anterior.
import { Arena, atLevel, emptyResult, type Project, type Trial, type TrialResult } from '@tenfold-studio/core';

export interface SimAsk { id: number; project: Project; trial: Trial; fights: number; /** Niveles que se comparan, además del que se prueba. */ levels: readonly number[]; each: number }
export type SimNews = { id: number } & ({ kind: 'result'; result: TrialResult; done: boolean } | { kind: 'level'; level: number; win: number } | { kind: 'end' } | { kind: 'error'; message: string });

const scope = self as unknown as { onmessage: ((e: MessageEvent<SimAsk>) => void) | null; postMessage: (n: SimNews) => void };
let current = 0;
/** Deja pasar un mensaje: así un pedido nuevo corta el que está corriendo. */
const breathe = () => new Promise<void>(done => { setTimeout(done, 0); });

scope.onmessage = async ({ data: { id, project, trial, fights, levels, each } }) => {
  current = id;
  try {
    const arena = new Arena(project), out = emptyResult(trial);
    const batch = async (t: Trial, n: number, into: TrialResult, news?: () => void) => {
      let last = performance.now();
      for (let i = 0; i < n; i++) {
        await arena.fight(t, i + 1, into);
        if (performance.now() - last > 60) { news?.(); await breathe(); if (current !== id) return false; last = performance.now(); }
      }
      return true;
    };
    if (!await batch(trial, fights, out, () => { scope.postMessage({ id, kind: 'result', result: out, done: false }); })) return;
    scope.postMessage({ id, kind: 'result', result: out, done: true });
    for (const level of levels) {
      const t = atLevel(trial, level), r = emptyResult(t);
      if (!await batch(t, each, r)) return;
      scope.postMessage({ id, kind: 'level', level, win: r.wins / Math.max(1, r.fights) });
    }
    scope.postMessage({ id, kind: 'end' });
  } catch (e) { if (current === id) scope.postMessage({ id, kind: 'error', message: e instanceof Error ? e.message : String(e) }); }
};
