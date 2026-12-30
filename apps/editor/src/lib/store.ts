// El estado del editor: el proyecto abierto, su historia para deshacer y dónde está mirando quien lo usa. Todo cambio al
// proyecto pasa por `change`: así se puede deshacer, se revisa y queda en la copia de recuperación.
import { changes, type DocName, isProjectFile, makeBundle, ownFile, parse, pluginPath, ProjectError, serialize, songHash, validate, type Files, type L, type Lang, type Problem, type Project, type StartPoint, type Trial } from '@tenfold-studio/core';
import { applyPatches, enablePatches, freeze, produce, produceWithPatches, setAutoFreeze, type Draft, type Patch } from 'immer';
import { create } from 'zustand';
import type { Opened, Recent, Template } from '../../electron/api';
import { api } from './api';
import { forgetSounds } from './audio';
import { forgetImages } from './draw';
import { songFile, staleSongs } from './songs';
import { S } from './strings';

enablePatches();
setAutoFreeze(true);

export type SectionId = 'project' | 'maps' | 'actors' | 'battle' | 'items' | 'story' | 'interface' | 'sound' | 'cutaways' | 'plugins' | 'settings';
export type SettingsTab = 'game' | 'options' | 'keys' | 'editor';
export type StoryTab = 'common' | 'flags' | 'vars' | 'walk';
export type InterfaceTab = 'look' | 'menus' | 'title' | 'tutorials' | 'credits' | 'texts';
export type SoundTab = 'music' | 'sfx' | 'moments' | 'zones';
/** Las pestañas de las secciones de datos: casi siempre, el documento que editan. */
export type DataTab = DocName | 'simulator';
export type Theme = 'system' | 'light' | 'dark';
/** Un cambio en la historia. Los seguidos con la misma `key` (escribir en un campo) son uno solo, con un paso por cada uno. */
interface Entry { label: L; steps: { patches: Patch[]; inverse: Patch[] }[]; key?: string; at: number }
export interface Notice { id: number; text: L; tone: 'info' | 'error' }

export interface State {
  lang: Lang; theme: Theme;
  recents: Recent[];
  project: Project | null;
  dir: string;
  /** Los archivos tal como están en el disco. */
  disk: Files;
  assets: ReadonlySet<string>;
  /** Cambia cada vez que cambia `assets/`: vuelve a pedir los dibujos. */
  assetsAt: number;
  past: Entry[]; future: Entry[];
  /** El último cambio que ya está en el disco. */
  saved: Entry | null | 'never';
  savedAt: number | null;
  problems: Problem[];
  playErrors: string[];
  /** Canciones que se están dibujando. */
  baking: boolean;
  outside: string[];
  recovery: Opened['recovery'];
  section: SectionId; tab: SettingsTab | StoryTab | InterfaceTab | SoundTab | DataTab;
  /** La ficha elegida en una lista de la sección. */
  pick: string;
  /** Campo al que hay que llevar la vista (`manifest/start/map`). */
  focus: string | null;
  palette: boolean; exporting: boolean; problemsOpen: boolean; creating: Template | null;
  conflict: string[];
  notices: Notice[];
}

const pref = <T extends string>(key: string, allowed: readonly T[], or: T): T => { const v = localStorage.getItem(key) as T | null; return v && allowed.includes(v) ? v : or; };
const blank = { project: null, dir: '', disk: {}, assets: new Set<string>(), assetsAt: 0, past: [], future: [], saved: null, savedAt: null, problems: [], playErrors: [], baking: false, outside: [], recovery: null, section: 'project', tab: 'game', pick: '', focus: null, palette: false, exporting: false, problemsOpen: false, conflict: [] } satisfies Partial<State>;

export const useStore = create<State>(() => ({
  ...blank, lang: pref('lang', ['es', 'en'], navigator.language.startsWith('es') ? 'es' : 'en'), theme: pref('theme', ['system', 'light', 'dark'], 'system'), recents: [], creating: null, notices: [],
}));
const get = useStore.getState, set = useStore.setState;

export const isDirty = (s: State) => !!s.project && s.saved !== (s.past.at(-1) ?? null);

// ---------- Avisos ----------

let notices = 0;
export function notify(text: L, tone: Notice['tone'] = 'info') {
  const id = ++notices;
  set(s => ({ notices: [...s.notices.slice(-2), { id, text, tone }] }));
  setTimeout(() => { set(s => ({ notices: s.notices.filter(n => n.id !== id) })); }, tone === 'error' ? 8000 : 3000);
}
const both = (s: string): L => ({ es: s, en: s });
/** Un error en palabras de quien usa el editor. */
export function explain(e: unknown): L {
  if (e instanceof ProjectError) return S.projectError[e.code](e.file, e.detail);
  const said = e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e);
  // El proceso principal revisa el proyecto antes: su error llega como texto.
  const [, code, file, detail] = /^(missing|json|newer|shape): (\S.*?\.json) ?(.*)$/s.exec(said) ?? [];
  return code ? S.projectError[code as ProjectError['code']](file, detail) : both(said);
}
async function attempt<T>(run: () => Promise<T>): Promise<T | undefined> { try { return await run(); } catch (e) { console.error(e); notify(explain(e), 'error'); return undefined; } }

// ---------- Cambios ----------

const MERGE_MS = 1000, MAX_UNDO = 500;
export function change(label: L, recipe: (p: Draft<Project>) => void, key?: string) {
  const s = get();
  if (!s.project) return;
  const [project, patches, inverse] = produceWithPatches(s.project, recipe);
  if (!patches.length) return;
  const top = s.past.at(-1), at = Date.now();
  // El que ya está guardado no se toca: si no, el proyecto parecería guardado con un cambio de más.
  // Un trazo (`!…`) es uno solo aunque dure más.
  const joins = !!top && !!key && top.key === key && (key.startsWith('!') || at - top.at < MERGE_MS) && top !== s.saved;
  // Los pasos se suman a la misma lista: copiarla en cada uno haría cada vez más lento un trazo largo. La entrada sí es otra
  // (`saved` las compara), y la que se reemplaza ya no se usa.
  if (joins) top.steps.push({ patches, inverse });
  const entry: Entry = joins ? { ...top, at } : { label, steps: [{ patches, inverse }], key, at };
  const past = [...(joins ? s.past.slice(0, -1) : s.past), entry], cut = past.length > MAX_UNDO;
  // Si lo guardado queda más atrás de lo que se puede deshacer, ya no se puede volver a ello.
  set({ project, past: past.slice(-MAX_UNDO), future: [], ...(cut && (s.saved === null || s.saved === past[0]) ? { saved: 'never' as const } : {}) });
}
export function undo() {
  const { project, past, future } = get(), e = past.at(-1);
  if (project && e) set({ project: applyPatches(project, e.steps.toReversed().flatMap(x => x.inverse)), past: past.slice(0, -1), future: [e, ...future] });
}
export function redo() {
  const { project, past, future } = get(), e = future[0];
  if (project && e) set({ project: applyPatches(project, e.steps.flatMap(x => x.patches)), past: [...past, e], future: future.slice(1) });
}

/** Un cambio que no hizo quien usa el editor (el archivo de una canción, un plugin del disco): no entra en la historia. */
const settle = (recipe: (p: Draft<Project>) => void) => { const { project } = get(); if (project) set({ project: produce(project, recipe) }); };

// ---------- Abrir, guardar, jugar ----------

/** Dibuja en `assets/music/` las canciones del compositor que cambiaron. Si una falla se avisa y se sigue con las demás. */
async function render() {
  const { project, dir } = get(), ids = project ? staleSongs(project.data.audio.songs) : [];
  if (!project || !ids.length) return;
  set({ baking: true });
  try {
    for (const id of ids) {
      const song = project.data.audio.songs[id];
      await attempt(async () => {
        const f = await songFile(id, song), now = get().project?.data.audio;
        // Pudo cambiar de nombre o borrarse mientras se dibujaba.
        if (get().dir !== dir || !now?.songs[id]) return;
        const r = await api.writeSong(id, f.bytes, ownFile(now, id));
        // Mientras tanto se pudo abrir otro proyecto, borrar la canción o cambiarla: la huella es la de lo que se dibujó.
        if (get().dir !== dir) return;
        set({ assets: new Set(r.assets) });
        settle(p => {
          const s = p.data.audio.songs[id], track = p.data.audio.music[id];
          if (!s || !track) return;
          s.made = songHash(song);
          Object.assign(track, { url: r.path, loopStart: Math.round(f.loopStart * 1e5) / 1e5, loopEnd: Math.round(f.loopEnd * 1e5) / 1e5 });
        });
      });
    }
  } finally { set({ baking: false }); }
}

let rendering: Promise<void> | null = null;
/** De a uno: quien llega mientras se dibuja espera, y después solo hace lo que siga faltando. */
async function bake() {
  while (rendering) await rendering;
  rendering = render();
  try { await rendering; } finally { rendering = null; }
}

function show(o: Opened) {
  // Congelado entero: así nada lo cambia por fuera de `change`, y lo que no cambió no se vuelve a escribir ni a revisar.
  const project = freeze(parse(o.files), true);
  set({ ...blank, project, dir: o.dir, disk: o.files, assets: new Set(o.assets), assetsAt: Date.now(), recovery: o.recovery, creating: null });
}
/** Lo que no se guardó se pierde al abrir otro: primero se pregunta. */
const leave = () => !isDirty(get()) || window.confirm(S.leave[get().lang]);

export const openProject = () => attempt(async () => { if (!leave()) return; const o = await api.open(); if (o) show(o); });
export const openRecent = (dir: string) => attempt(async () => { if (!leave()) return; const o = await api.openRecent(dir); if (o) show(o); });
export const createProject = (o: { template: Template; name: string; lang: Lang }) => attempt(async () => { if (!leave()) return; const r = await api.create(o); if (r) show(r); });
export const loadRecents = () => attempt(async () => { set({ recents: await api.recents() }); });
export const forgetRecent = (dir: string) => attempt(async () => { set({ recents: await api.forgetRecent(dir) }); });
export const closeProject = () => attempt(async () => { if (!leave()) return; await api.recovery(null); await api.close(); set(blank); await loadRecents(); });
export const reload = () => attempt(async () => { const { section, tab } = get(); show(await api.reload()); set({ section, tab }); });

export const save = (force = false): Promise<boolean> => attempt(async () => {
  await bake();
  const s = get();
  if (!s.project) return false;
  const top = s.past.at(-1) ?? null, { write, remove } = changes(s.disk, s.project), r = await api.save({ write, remove, force });
  if (!r.ok) { set({ conflict: r.conflicts }); return false; }
  const disk = { ...s.disk, ...write };
  for (const f of remove) delete disk[f];
  set({ disk, saved: top, savedAt: Date.now(), conflict: [], outside: [] });
  return true;
}).then(ok => ok ?? false);

/** `from`: empieza en esa casilla, sin pasar por el título. */
export const play = (from?: StartPoint) => launch({ from });
/** Solo un combate, con el equipo que se diga. `edit`: algo que se suma al proyecto para esta prueba y no queda en él. */
export const playTrial = (trial: Trial, edit?: (p: Project) => Project) => launch({ trial }, edit);
let launching = false;
const launch = (o: { from?: StartPoint; trial?: Trial }, edit?: (p: Project) => Project) => attempt(async () => {
  // Ya se pidió: se va a abrir cuando esté lista la música.
  if (launching) return;
  launching = true;
  try { if (get().baking) notify(S.waiting); await bake(); } finally { launching = false; }
  const { project } = get();
  if (!project) return;
  set({ playErrors: [] });
  const errors = await api.play(makeBundle(edit ? edit(project) : project, { dev: true, ...(o.from ? { from: o.from } : {}), ...(o.trial ? { trial: o.trial } : {}) }));
  if (errors.length) { set(x => ({ playErrors: [...errors, ...x.playErrors], problemsOpen: true })); notify(S.pluginErrors, 'error'); }
});

/** El proyecto como está en pantalla, con sus canciones ya dibujadas: lo que se exporta. */
export async function prepare(): Promise<Project | null> { await bake(); return get().project; }

export const recover = () => attempt(async () => {
  const { recovery, disk } = get();
  if (!recovery || !leave()) return;
  // La copia no trae los plugins: son archivos que ya están en el disco.
  const plugins = Object.fromEntries(Object.entries(disk).filter(([f]) => f.startsWith('plugins/')));
  set({ project: freeze(parse({ ...plugins, ...recovery.files }), true), past: [], future: [], saved: 'never', recovery: null });
  // Pasa a la copia de esta vez antes de borrar la de antes: en ningún momento queda sin copia.
  await api.recovery(recovery.files);
  set({ recovery: await api.dropRecovery(recovery.id) });
});
export const discardRecovery = () => attempt(async () => { const { recovery } = get(); if (recovery) set({ recovery: await api.dropRecovery(recovery.id) }); });

// ---------- Plugins ----------
// Viven en el disco y se escriben al momento: ni se deshacen ni esperan a «Guardar». Lo que sí es del proyecto es cuáles
// están encendidos y sus ajustes.

/** Vuelve a leer el `plugin.json` de un plugin (o lo olvida, si ya no está). */
export async function readPlugin(id: string) {
  const text = (await api.pluginFiles(id))['plugin.json'] as string | undefined, path = pluginPath(id), { disk } = get(), next = { ...disk };
  if (text === undefined) delete next[path]; else next[path] = text;
  if (!isProjectFile(path)) return;
  const { plugins } = parse(next);
  set({ disk: next });
  settle(p => { if (plugins[id]) p.plugins[id] = plugins[id]; else delete p.plugins[id]; });
}
/** Corre algo sobre un plugin y deja el proyecto al día. Devuelve si salió bien. */
export const withPlugin = (id: string, run: () => Promise<unknown>) => attempt(async () => { await run(); await readPlugin(id); return true; });
export { attempt };

/** Trae archivos al proyecto. Devuelve sus rutas en `assets/`. */
export const bring = (kind: 'image' | 'audio', to: string, many = false) => attempt(async () => { const r = await api.importFiles({ kind, to, many }); if (r) set({ assets: new Set(r.assets), assetsAt: Date.now() }); return r?.added; });
export const bringTiled = () => attempt(async () => { const r = await api.importTiled(); if (r) set({ assets: new Set(r.assets), assetsAt: Date.now() }); return r?.maps; });

export const setLang = (lang: Lang) => { localStorage.setItem('lang', lang); set({ lang }); };
export const setTheme = (theme: Theme) => { localStorage.setItem('theme', theme); set({ theme }); };
export const go = (section: SectionId, more: Partial<Pick<State, 'tab' | 'focus' | 'pick'>> = {}) => { set({ section, palette: false, focus: null, ...more }); };

// ---------- Lo que se mantiene al día solo ----------

let checking: ReturnType<typeof setTimeout> | undefined, copying: ReturnType<typeof setTimeout> | undefined, copyBy = 0;
/** La copia de recuperación espera una pausa, pero no para siempre: quien trabaja sin parar también la tiene. */
const COPY_MS = 2000, COPY_MAX = 10_000;
/** La revisión nunca puede dejar al editor a medias: si falla, ese es el problema que se muestra. */
function check(project: Project, assets: ReadonlySet<string>): Problem[] {
  try { return validate(project, assets); } catch (e) { console.error(e); const why = e instanceof Error ? e.message : String(e); return [{ level: 'error', code: 'check', text: S.uncheckable(why), path: ['manifest'] }]; }
}
useStore.subscribe((s, before) => {
  if (before.project && (!s.project || s.dir !== before.dir)) { forgetImages(); forgetSounds(); }
  if (s.project !== before.project || s.assets !== before.assets) {
    clearTimeout(checking);
    checking = setTimeout(() => { const { project, assets } = get(); set({ problems: project ? check(project, assets) : [] }); }, before.project ? 250 : 0);
  }
  if (s.project !== before.project && s.dir === before.dir && isDirty(s)) {
    const now = Date.now();
    clearTimeout(copying);
    copyBy ||= now + COPY_MAX;
    copying = setTimeout(() => { copyBy = 0; void keepCopy(); }, Math.max(0, Math.min(COPY_MS, copyBy - now)));
  }
  if (!s.project || s.saved !== before.saved) { clearTimeout(copying); copyBy = 0; }
  const now = { name: s.project?.manifest.name ?? null, dirty: isDirty(s), lang: s.lang, theme: s.theme };
  if (now.name !== (before.project?.manifest.name ?? null) || now.dirty !== isDirty(before) || s.lang !== before.lang || s.theme !== before.theme) void api.status(now);
});

/** Deja al día la copia de recuperación. */
export async function keepCopy() { const { project } = get(); try { if (project && isDirty(get())) await api.recovery(serialize(project)); } catch (e) { console.error(e); } }

/** Conecta el menú de la app y los avisos del proceso principal. */
export function connect(): () => void {
  const s = get();
  void api.status({ name: s.project?.manifest.name ?? null, dirty: isDirty(s), lang: s.lang, theme: s.theme });
  void loadRecents();
  const off = [
    api.onCommand(c => {
      const open = !!get().project;
      switch (c) {
        case 'new': set({ creating: 'starter' }); break;
        case 'example': set({ creating: 'village' }); break;
        case 'open': void openProject(); break;
        case 'save': void save(); break;
        case 'undo': undo(); break;
        case 'redo': redo(); break;
        case 'play': void play(); break;
        case 'export': if (open) set({ exporting: true, palette: false }); break;
        case 'search': if (open) set(x => ({ palette: !x.palette })); break;
        case 'settings': if (open) go('settings'); break;
        case 'close-project': void closeProject(); break;
        case 'save-and-close': void save().then(ok => api.quit(ok)); break;
      }
    }),
    api.onOutside(({ files, assets }) => {
      set({ assets: new Set(assets), assetsAt: Date.now() });
      if (!files.length) return;
      // Sin nada pendiente, lo de afuera es lo que vale.
      if (!isDirty(get())) void reload().then(() => { notify(S.reloaded); }); else set({ outside: files });
    }),
    api.onPlayError(m => { set(x => ({ playErrors: [...x.playErrors, m].slice(-20) })); }),
  ];
  return () => { off.forEach(f => { f(); }); };
}
