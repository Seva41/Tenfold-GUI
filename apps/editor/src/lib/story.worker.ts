// «Probar la historia» fuera del hilo de la interfaz. Un pedido nuevo, o `stop`, corta el que está corriendo.
import type { Project } from '@tenfold-studio/core';
import { walkStory, type StoryReport, type StoryStep } from '@tenfold-studio/core/story';

export type StoryAsk = { id: number; project: Project; maxSteps: number } | { stop: true };
export type StoryNews = { id: number } & ({ kind: 'step'; step: StoryStep; n: number } | { kind: 'end'; report: StoryReport } | { kind: 'error'; message: string });

const scope = self as unknown as { onmessage: ((e: MessageEvent<StoryAsk>) => void) | null; postMessage: (n: StoryNews) => void };
let current = 0;
scope.onmessage = async ({ data }) => {
  if ('stop' in data) { current = 0; return; }
  const { id, project, maxSteps } = data;
  current = id;
  let last = performance.now();
  try {
    const report = await walkStory(project, {
      maxSteps, onStep: (step, n) => { scope.postMessage({ id, kind: 'step', step, n }); },
      stop: async () => { if (performance.now() - last > 60) { await new Promise<void>(done => { setTimeout(done, 0); }); last = performance.now(); } return current !== id; },
    });
    scope.postMessage({ id, kind: 'end', report });
  } catch (e) { scope.postMessage({ id, kind: 'error', message: e instanceof Error ? e.message : String(e) }); }
};
