// La carpeta de un proyecto para un agente, sin el editor abierto: el proyecto vive en la memoria de este proceso y va al disco
// cuando el agente guarda. Sin Electron.
import { AgentError, type AgentHost, type SaveOutcome } from '@tenfold-studio/agent';
import { atLevel, changes, isStale, parse, runTrial, songErrors, type Files, type L, type Project, type Trial } from '@tenfold-studio/core';
import { walkStory } from '@tenfold-studio/core/story';
import { freeze, produce } from 'immer';
import { compilePlugin, createPlugin, pluginFiles, writePlugin } from './plugins';
import type { ProjectFolder } from './project-fs';

interface Step { label: L; project: Project }
const MAX_UNDO = 200, LEVEL_FIGHTS = 200;

export class FolderHost implements AgentHost {
  readonly kind = 'folder' as const;
  private files: Files = {};
  private now!: Project;
  private saved!: Project;
  /** Cómo estaba el proyecto antes de cada cambio, y lo que se deshizo. */
  private past: Step[] = [];
  private future: Step[] = [];

  constructor(private readonly folder: ProjectFolder, private readonly o: { plugins: boolean; guides: () => Record<string, string> }) { this.load(); }

  private load() { this.files = this.folder.read(); this.now = this.saved = freeze(parse(this.files), true); this.past = []; this.future = []; }
  /** Antes de cada pedido: sin nada pendiente, lo que cambió por fuera es lo que vale. */
  sync() { if (!this.dirty() && this.folder.changedOutside().length) this.load(); }

  project() { return this.now; }
  assets() { return new Set(this.folder.assets()); }
  dirty() { return this.now !== this.saved; }
  change(label: L, recipe: (p: Project) => void) {
    const next = produce(this.now, p => { recipe(p as Project); });
    if (next === this.now) return;
    this.past = [...this.past, { label, project: this.now }].slice(-MAX_UNDO);
    this.future = [];
    this.now = next;
  }
  private step(from: Step[], to: Step[]): L | null {
    const s = from.pop();
    if (!s) return null;
    to.push({ label: s.label, project: this.now });
    this.now = s.project;
    return s.label;
  }
  undo() { return this.step(this.past, this.future); }
  redo() { return this.step(this.future, this.past); }

  save(): Promise<SaveOutcome> {
    const { write, remove } = changes(this.files, this.now), r = this.folder.save({ write, remove });
    if (!r.ok) return Promise.resolve({ ...r, note: 'To start from the new version, undo your changes and do them again' });
    this.files = { ...this.files, ...write };
    for (const f of remove) delete this.files[f];
    this.saved = this.now;
    // Dibujarlas usa el codificador del navegador, que aquí no hay.
    const { songs } = this.now.data.audio, stale = Object.keys(songs).filter(id => isStale(songs[id]) && !songErrors(songs[id]).length);
    return Promise.resolve({ ok: true, conflicts: [], ...(stale.length ? { note: `Songs whose audio file is out of date until someone saves in Tenfold Studio: ${stale.join(', ')}` } : {}) });
  }

  async simulate(trial: Trial, fights: number, levels: readonly number[]) {
    const out: [number, number][] = [], result = await runTrial(this.now, trial, fights), each = Math.min(fights, LEVEL_FIGHTS);
    for (const level of levels) { const r = await runTrial(this.now, atLevel(trial, level), each); out.push([level, r.wins / Math.max(1, r.fights)]); }
    return { result, levels: out };
  }
  story(maxSteps: number) { return walkStory(this.now, { maxSteps }); }
  docs() { return Promise.resolve(this.o.guides()); }

  canWritePlugins() { return this.o.plugins; }
  pluginFiles(id: string) { return Promise.resolve(pluginFiles(this.folder, id)); }
  createPlugin(id: string, files: Record<string, string>) { said(() => { createPlugin(this.folder, id, files); }); this.reread(id); return Promise.resolve(); }
  writePlugin(id: string, file: string, text: string) {
    if (!Object.keys(pluginFiles(this.folder, id)).length) throw new AgentError(`There is no plugin “${id}”. Use create first`);
    said(() => { writePlugin(this.folder, id, file, text); });
    this.reread(id);
    return this.checkPlugin(id);
  }
  async checkPlugin(id: string) {
    const files = pluginFiles(this.folder, id);
    if (!files['plugin.json']) throw new AgentError(`There is no plugin “${id}”`);
    let main: string | undefined;
    try { ({ main } = JSON.parse(files['plugin.json']) as { main?: string }); } catch { return ['plugin.json isn’t valid JSON']; }
    return (await compilePlugin(this.folder, { id, main: main ?? 'main.ts' })).errors;
  }
  /** Un plugin está en el disco, no en la historia: su `plugin.json` nuevo vale también para lo que se deshaga. */
  private reread(id: string) {
    const rel = `plugins/${id}/plugin.json`, text = pluginFiles(this.folder, id)['plugin.json'] as string | undefined, next = { ...this.files };
    if (text === undefined) delete next[rel]; else next[rel] = text;
    const m = parse(next).plugins[id], made = new Map<Project, Project>();
    const fix = (p: Project) => { let q = made.get(p); if (!q) { q = freeze(produce(p, d => { d.plugins[id] = m; }), true); made.set(p, q); } return q; };
    this.files = next;
    this.past = this.past.map(s => ({ ...s, project: fix(s.project) })); this.future = this.future.map(s => ({ ...s, project: fix(s.project) }));
    this.saved = fix(this.saved); this.now = fix(this.now);
  }
}
/** Un archivo mal nombrado o un `plugin.json` roto los puede corregir el agente. */
function said(run: () => void) { try { run(); } catch (e) { throw new AgentError(e instanceof Error ? e.message : String(e)); } }
