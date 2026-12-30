// El proceso principal: la ventana del editor, la del juego, los menús y el disco. La interfaz no toca archivos: los pide por
// los canales de `api.ts`, y solo de la carpeta abierta.
import './esbuild-path';
import type { PlayAsk, Reply } from '@tenfold-studio/agent';
import { activePlugins, emptyProject, EXPORT_TARGETS, laterVersion, MANIFEST_FILE, PLUGIN_ID, type Project, parse, serialize, slug, starterProject, TiledError, type Files } from '@tenfold-studio/core';
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeTheme, net, protocol, screen, session, shell, type IpcMainInvokeEvent, type MenuItemConstructorOptions } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AgentLink } from './agent';
import { readGuides } from './agent-files';
import { AgentGame, type Loaded } from './agent-play';
import type { EditorApi, MenuCommand, Opened, Recent } from './api';
import type { ExportDone } from './export';
import { cancelExport, exporting, serveWeb, startExport, stopWeb } from './exporter';
import { fence, gameWindow } from './game-window';
import { ICON_SIZES, type IconSet } from './icons';
import { AUDIO, IMAGES, importFiles, importTiledFiles } from './imports';
import { changedOwn } from './own-files';
import { compilePlugin, createPlugin, importPlugin, pluginFiles, words, writePlugin, writeTypes } from './plugins';
import { createFolder, ProjectFolder, readJson, writeAtomic } from './project-fs';
import { Recovery } from './recovery';
import { skipped } from './walk-files';
import { EDITOR, editorHandler, GAME, previewHandler } from './protocol';

const DEV = app.isPackaged ? undefined : process.env.TENFOLD_DEV_URL;
/** Las pruebas responden solas los cuadros del sistema; con la app instalada hay que pedirlo a propósito. */
const TESTING = !app.isPackaged || process.env.TENFOLD_TEST === '1';
// La carpeta de datos no sigue al nombre de la app: con otra se perderían los recientes y lo que quedó por recuperar. Las
// pruebas usan la suya, para no tocar los de verdad: por variable o, con la app instalada, con `--user-data-dir`.
if (!app.isPackaged && process.env.TENFOLD_USER_DATA) app.setPath('userData', process.env.TENFOLD_USER_DATA);
else if (!app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', path.join(app.getPath('appData'), 'Tenfold'));
const here = import.meta.dirname ?? __dirname;
const resource = (name: string, dev: string) => (app.isPackaged ? path.join(process.resourcesPath, name) : path.resolve(here, dev));
const PLAYER = resource('player', '../../../packages/player/dist'), TEMPLATES = resource('templates', '../../../templates'), DESKTOP = resource('desktop', '../../../node_modules/tenfold-engine/desktop'), LICENSES = resource('licenses.txt', 'licenses.txt'), DIST = path.join(here, 'renderer');
const WORKER = app.isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked/dist/export-worker.cjs') : path.join(here, 'export-worker.cjs');
declare const __ELECTRON_CHECKSUMS__: Record<string, string>, __VERSION__: string, __OWN_FILES__: Record<string, string>;

protocol.registerSchemesAsPrivileged([EDITOR, GAME].map(scheme => ({ scheme, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } })));

const es = () => state.lang === 'es', t = (a: string, b: string) => (es() ? a : b);
const state = { lang: (app.getLocale?.() ?? '').startsWith('es') ? 'es' as const : 'en' as const, name: null as string | null, dirty: false } as { lang: 'es' | 'en'; name: string | null; dirty: boolean };
let win: BrowserWindow | null = null, game: BrowserWindow | null = null, folder: ProjectFolder | null = null, recovery: Recovery | null = null, watcher: fs.FSWatcher | null = null;
/** Lo que se está jugando, y el paquete de cada vista previa. */
let playing: Pick<Loaded, 'bundle' | 'plugins'> = { bundle: '{}', plugins: new Map() };
const previews = new Map<string, string>();

// ---------- Recientes y recuperación ----------

const data = (name: string) => path.join(app.getPath('userData'), name);
type Stored = Omit<Recent, 'exists'>;
const recents = () => readJson<Stored[]>(data('recents.json'), []).filter(r => typeof r?.dir === 'string');
const listRecents = (): Recent[] => recents().map(r => ({ ...r, exists: fs.existsSync(path.join(r.dir, MANIFEST_FILE)) }));
const setRecents = (list: Stored[]) => { writeAtomic(data('recents.json'), JSON.stringify(list.slice(0, 12), null, 2)); };
const hash = (s: string) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 20);

// ---------- Proyecto ----------

let exported: ExportDone | null = null;
/** Volver a leer el mismo proyecto no corta una exportación: ya tiene todo lo que necesita. */
function closeFolder(same = false) { if (!same) { cancelExport(); stopWeb(); exported = null; } watcher?.close(); watcher = null; folder = null; recovery = null; previews.clear(); playing = { bundle: '{}', plugins: new Map() }; game?.destroy(); if (!same) { agentGame.close(); link.closed(); } }

function openFolder(dir: string): Opened {
  const next = new ProjectFolder(dir), files = next.read();
  // Se revisa que se pueda leer antes de dejar el que estaba abierto.
  const name = parse(files).manifest.name;
  // Quien abre otro (o vuelve a leer este) ya decidió no quedarse con lo que no guardó. Lo que quedó de una vez anterior no se
  // toca: todavía no se le preguntó.
  recovery?.clear();
  closeFolder(folder?.root === next.root);
  folder = next;
  recovery = new Recovery(data('recovery'), next.root);
  watch(next);
  link.opened(next.root);
  setRecents([{ dir: next.root, name, at: Date.now() }, ...recents().filter(r => r.dir !== next.root)]);
  return { dir: next.root, files, assets: next.assets(), recovery: recovery.pending() };
}

function watch(f: ProjectFolder) {
  let timer: NodeJS.Timeout | undefined, before = f.assets().join('\n');
  const look = () => {
    if (folder !== f) return;
    try {
      const files = f.changedOutside(), assets = f.assets(), now = assets.join('\n');
      if (files.length || now !== before) { before = now; win?.webContents.send('outside', { files, assets }); }
    } catch { /* la carpeta desapareció a mitad de camino: el próximo guardado lo dirá */ }
  };
  try { watcher = fs.watch(f.root, { recursive: true }, (_, name) => { if (name && skipped(name)) return; clearTimeout(timer); timer = setTimeout(look, 300); }); watcher.on('error', () => { watcher?.close(); }); } catch { /* sin aviso de cambios, pero se puede trabajar */ }
}

async function pickFolder(title: string, button: string, at?: string): Promise<string | null> {
  // En las pruebas no hay a quién preguntarle.
  if (TESTING && process.env.TENFOLD_PICK) return process.env.TENFOLD_PICK;
  const r = await dialog.showOpenDialog(win!, { title, buttonLabel: button, properties: ['openDirectory', 'createDirectory'], defaultPath: at && fs.existsSync(at) ? at : app.getPath('documents') });
  return r.canceled ? null : r.filePaths[0] ?? null;
}

async function pickFiles(title: string, name: string, extensions: string[], many: boolean): Promise<string[] | null> {
  if (TESTING && process.env.TENFOLD_PICK_FILES) return process.env.TENFOLD_PICK_FILES.split(path.delimiter).filter(f => extensions.includes(path.extname(f).slice(1).toLowerCase()));
  const r = await dialog.showOpenDialog(win!, { title, buttonLabel: t('Importar', 'Import'), properties: ['openFile', ...(many ? ['multiSelections' as const] : [])], filters: [{ name, extensions }] });
  return r.canceled || !r.filePaths.length ? null : r.filePaths;
}

function create(o: Parameters<EditorApi['create']>[0], parent: string): Opened {
  const name = String(o.name).trim().slice(0, 80) || 'Tenfold', lang = o.lang === 'es' ? 'es' : 'en', dir = createFolder(parent, slug(name));
  const village = path.join(TEMPLATES, 'village');
  fs.cpSync(path.join(village, 'assets'), path.join(dir, 'assets'), { recursive: true });
  let files: Files;
  if (o.template === 'village') {
    const p = parse(new ProjectFolder(village).read());
    files = serialize({ ...p, manifest: { ...p.manifest, name, id: slug(name) } });
  } else files = serialize({ ...emptyProject(lang), ...starterProject(lang, name) });
  for (const [rel, text] of Object.entries(files)) writeAtomic(path.join(dir, rel), text);
  return openFolder(dir);
}

// ---------- Ventanas ----------

const GROUND = () => (nativeTheme.shouldUseDarkColors ? '#17191c' : '#eef1f4');
function openEditor() {
  const area = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: Math.min(1440, area.width), height: Math.min(900, area.height), minWidth: 960, minHeight: 600, show: false, title: 'Tenfold Studio', backgroundColor: GROUND(),
    titleBarStyle: 'hidden', ...(process.platform === 'darwin' ? { trafficLightPosition: { x: 16, y: 16 } } : { titleBarOverlay: overlay() }),
    webPreferences: { preload: path.join(here, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  fence(win.webContents, `${EDITOR}://app/`, true);
  // Si la interfaz se cae o se vuelve a cargar, el proyecto deja de estar abierto; la copia de lo que no se guardó queda.
  const lost = () => { link.drop('The editor was reloaded'); if (!folder) return; closeFolder(); Object.assign(state, { name: null, dirty: false }); buildMenu(); };
  win.webContents.on('did-navigate', lost);
  win.webContents.on('render-process-gone', (_, d) => {
    if (d.reason === 'clean-exit' || !win) return;
    const open = !!folder;
    lost();
    void dialog.showMessageBox(win, {
      type: 'error', message: t('El editor se cerró de improviso', 'The editor closed unexpectedly'), buttons: [t('Volver a abrir', 'Reopen')],
      detail: open ? t('Al abrir el proyecto otra vez podrás recuperar los cambios que no guardaste.', 'When you open the project again, you can restore the changes you hadn’t saved.') : '',
    }).then(() => win?.loadURL(`${EDITOR}://app/`));
  });
  win.once('ready-to-show', () => { win?.show(); });
  win.on('close', e => { if (state.dirty) { e.preventDefault(); void askClose(); } });
  win.on('closed', () => { win = null; closeFolder(); if (quitting) app.quit(); });
  void win.loadURL(`${EDITOR}://app/`);
}
/** En macOS cerrar la ventana no cierra la app: hay que acordarse de que se pidió salir mientras se pregunta por los cambios. */
let quitting = false;
const overlay = () => ({ color: GROUND(), symbolColor: nativeTheme.shouldUseDarkColors ? '#ffffff' : '#16181b', height: 48 });

async function askClose() {
  const r = await dialog.showMessageBox(win!, {
    type: 'warning', message: t(`¿Guardar los cambios de «${state.name ?? ''}»?`, `Save the changes to “${state.name ?? ''}”?`), detail: t('Si no los guardas, se perderán.', 'If you don’t save them, they’ll be lost.'),
    buttons: [t('Guardar', 'Save'), t('No guardar', 'Don’t save'), t('Cancelar', 'Cancel')], defaultId: 0, cancelId: 2,
  });
  if (r.response === 0) command('save-and-close');
  if (r.response === 1) { recovery?.clear(); state.dirty = false; win?.close(); }
  if (r.response === 2) quitting = false;
}

/** Con la app instalada, el reproductor y lo que exporta tienen que ser los que vinieron con ella (own-files.ts). */
function ownFiles() {
  if (app.isPackaged && changedOwn({ player: PLAYER, desktop: DESKTOP, worker: WORKER }, __OWN_FILES__).length) throw new Error(t('Los archivos de Tenfold Studio cambiaron o están incompletos. Vuelve a instalarlo.', 'Tenfold Studio’s files were changed or are incomplete. Install it again.'));
}
let previewed = false;

/** Un paquete listo para jugarse: con sus plugins compilados. */
async function loadGame(f: ProjectFolder, b: string): Promise<Loaded> {
  ownFiles();
  const { project } = JSON.parse(b) as { project: Project }, on = activePlugins(project).filter(m => PLUGIN_ID.test(m.id));
  if (on.length) writeTypes(f);
  const made = await Promise.all(on.map(async m => [m, await compilePlugin(f, m)] as const));
  return { bundle: b, plugins: new Map(made.filter(([, c]) => c.code).map(([m, c]) => [m.id, c.code])), errors: made.flatMap(([, c]) => c.errors), screen: project.manifest.screen, title: project.manifest.name };
}

function openGame({ screen: size }: Loaded) {
  if (!folder) return;
  if (game) { void game.loadURL(`${GAME}://play/`); game.focus(); return; }
  const w = game = gameWindow({
    // Cada proyecto juega en su propia sesión: sus partidas guardadas no se mezclan con las de otro.
    partition: `persist:game-${hash(folder.root)}`, screen: size, title: state.name ?? 'Tenfold Studio', onError: m => { win?.webContents.send('play-error', m); },
    serve: { player: PLAYER, folder: () => folder, bundle: () => playing.bundle, plugin: id => playing.plugins.get(id) },
  });
  w.on('closed', () => { if (game === w) game = null; });
  void w.loadURL(`${GAME}://play/`);
}

// ---------- Versiones ----------

const REPO = 'Seva41/Tenfold-Studio';
/** La última versión publicada. No se busca sola: el editor no se conecta a nada que no le pidan. */
async function newest(): Promise<{ current: string; latest: string; newer: boolean }> {
  const r = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { accept: 'application/vnd.github+json' }, credentials: 'omit' });
  const { tag_name: tag } = r.ok ? await r.json() as { tag_name?: unknown } : {};
  if (typeof tag !== 'string') throw new Error(t('No se pudo saber si hay una versión nueva. Inténtalo más tarde.', 'Couldn’t check for a new version. Try again later.'));
  const latest = tag.replace(/^v/, ''), current = app.isPackaged ? app.getVersion() : __VERSION__;
  return { current, latest, newer: laterVersion(latest, current) };
}
async function askUpdates() {
  if (!win) return;
  try {
    const { current, latest, newer } = await newest();
    const r = await dialog.showMessageBox(win, {
      type: 'info', message: newer ? t(`Hay una versión nueva: ${latest}`, `A new version is available: ${latest}`) : t('Tienes la última versión', 'You have the latest version'), detail: t(`Versión instalada: ${current}`, `Installed version: ${current}`),
      buttons: newer ? [t('Ver la descarga', 'View download'), t('Ahora no', 'Not now')] : [t('Aceptar', 'OK')], defaultId: 0, cancelId: newer ? 1 : 0,
    });
    if (newer && r.response === 0) await shell.openExternal(`https://github.com/${REPO}/releases/latest`);
  } catch (e) { dialog.showErrorBox('Tenfold Studio', e instanceof Error ? e.message : String(e)); }
}

// ---------- Menú ----------

const command = (c: MenuCommand) => { win?.webContents.send('command', c); };
function buildMenu() {
  const mac = process.platform === 'darwin', open = !!state.name;
  const item = (label: string, c: MenuCommand, accelerator?: string, enabled = true): MenuItemConstructorOptions => ({ label, accelerator, enabled, click: () => { command(c); } });
  const updates = (): MenuItemConstructorOptions => ({ label: t('Buscar actualizaciones…', 'Check for updates…'), click: () => { void askUpdates(); } });
  const menu: MenuItemConstructorOptions[] = [
    ...(mac ? [{ label: 'Tenfold Studio', submenu: [{ role: 'about' }, updates(), { type: 'separator' }, item(t('Ajustes…', 'Settings…'), 'settings', 'Cmd+,', open), { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] } as MenuItemConstructorOptions] : []),
    { label: t('Archivo', 'File'), submenu: [
      item(t('Proyecto nuevo…', 'New project…'), 'new', 'CmdOrCtrl+N'), item(t('Abrir…', 'Open…'), 'open', 'CmdOrCtrl+O'), item(t('Abrir el ejemplo…', 'Open the example…'), 'example'), { type: 'separator' },
      item(t('Guardar', 'Save'), 'save', 'CmdOrCtrl+S', open), item(t('Cerrar proyecto', 'Close project'), 'close-project', undefined, open), ...(mac ? [] : [{ type: 'separator' }, item(t('Ajustes…', 'Settings…'), 'settings', 'Ctrl+,', open), { type: 'separator' }, { role: 'quit' }] as MenuItemConstructorOptions[]),
    ] },
    { label: t('Edición', 'Edit'), submenu: [
      item(t('Deshacer', 'Undo'), 'undo', 'CmdOrCtrl+Z', open), item(t('Rehacer', 'Redo'), 'redo', mac ? 'Cmd+Shift+Z' : 'Ctrl+Y', open), { type: 'separator' },
      { role: 'cut', label: t('Cortar', 'Cut') }, { role: 'copy', label: t('Copiar', 'Copy') }, { role: 'paste', label: t('Pegar', 'Paste') }, { role: 'selectAll', label: t('Seleccionar todo', 'Select all') }, { type: 'separator' },
      item(t('Buscar…', 'Search…'), 'search', 'CmdOrCtrl+K', open),
    ] },
    { label: t('Juego', 'Game'), submenu: [item(t('Jugar', 'Play'), 'play', mac ? 'Cmd+P' : 'F5', open), item(t('Exportar…', 'Export…'), 'export', 'CmdOrCtrl+E', open)] },
    { label: t('Ventana', 'Window'), submenu: [{ role: 'minimize' }, { role: 'togglefullscreen' }, ...(mac ? [] : [updates()]), ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }] as MenuItemConstructorOptions[])] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(menu));
}

// ---------- Agentes ----------

const GUIDES = { studio: resource('guides/studio', '../../../docs'), engine: resource('guides/engine', '../../../node_modules/tenfold-engine/docs') };
const agentGame = new AgentGame({ player: PLAYER, folder: () => folder });
const link = new AgentLink({
  data: app.getPath('userData'), version: app.isPackaged ? app.getVersion() : __VERSION__, script: app.isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked/dist/agent.cjs') : path.join(here, 'agent.cjs'),
  send: a => { if (!win || win.webContents.isCrashed()) return false; win.webContents.send('agent-ask', a); return true; },
  changed: s => { win?.webContents.send('agent-status', s); }, stopped: () => { agentGame.close(); },
});

// ---------- Canales ----------

/** Solo responde a la ventana del editor: el juego no tiene preload, y aunque lo tuviera, aquí no entra. */
function handle(channel: keyof EditorApi, fn: (...args: never[]) => unknown) {
  ipcMain.handle(channel, (e: IpcMainInvokeEvent, ...args: unknown[]) => {
    if (!win || e.sender !== win.webContents || !e.senderFrame?.url.startsWith(`${EDITOR}://app/`)) throw new Error('Canal cerrado');
    return fn(...args as never[]);
  });
}
const need = () => { if (!folder) throw new Error('No hay un proyecto abierto'); return folder; };

function channels() {
  handle('open', async () => { const dir = await pickFolder(t('Abrir un proyecto', 'Open a project'), t('Abrir', 'Open')); return dir && openFolder(dir); });
  handle('openRecent', (dir: string) => { if (!recents().some(r => r.dir === dir)) throw new Error('No está en la lista de recientes'); return openFolder(dir); });
  handle('reload', () => openFolder(need().root));
  handle('create', async (o: Parameters<EditorApi['create']>[0]) => { const parent = await pickFolder(t('¿Dónde se guarda el proyecto?', 'Where should the project go?'), t('Crear aquí', 'Create here')); return parent && create(o, parent); });
  handle('close', () => { closeFolder(); });
  handle('save', (r: Parameters<EditorApi['save']>[0]) => {
    const f = need(), out = f.save(r);
    if (out.ok) { recovery?.clear(); setRecents(recents().map(x => (x.dir === f.root ? { ...x, name: state.name ?? x.name, at: Date.now() } : x))); }
    return out;
  });
  handle('recovery', (files: Files | null) => { need(); if (files) recovery!.write(files); else recovery!.clear(); });
  handle('dropRecovery', (id: string) => { need(); return recovery!.drop(String(id)); });
  handle('recents', listRecents);
  handle('forgetRecent', (dir: string) => { setRecents(recents().filter(r => r.dir !== dir)); return listRecents(); });
  handle('play', async (b: string) => {
    const f = need(), made = await loadGame(f, String(b));
    if (folder !== f) return [];
    playing = made;
    openGame(made);
    return made.errors;
  });
  handle('agent', () => link.status());
  handle('setAgent', (v: Parameters<EditorApi['setAgent']>[0]) => { need(); return link.set({ ...(typeof v.on === 'boolean' ? { on: v.on } : {}), ...(typeof v.plugins === 'boolean' ? { plugins: v.plugins } : {}) }); });
  handle('newAgentKey', () => link.renew());
  handle('copyAgent', (how: 'command' | 'http') => { need(); clipboard.writeText(link.config(how === 'http' ? 'http' : 'command')); });
  handle('agentReply', (id: number, r: Reply) => { link.answer(id, r); });
  handle('agentPlay', (ask: PlayAsk, b: string | null) => { const f = need(); return agentGame.ask(ask, b === null ? undefined : () => loadGame(f, String(b))); });
  handle('guides', () => readGuides(GUIDES));
  handle('preview', (slot: string, b: string | null) => { if (!/^[a-z0-9-]{1,40}$/.test(slot)) throw new Error('Marco no válido'); if (b === null) { previews.delete(slot); return; } need(); if (!previewed) { ownFiles(); previewed = true; } previews.set(slot, String(b)); });
  handle('writeSong', (name: string, bytes: Uint8Array, own: string | null) => { const f = need(); return { path: f.writeSong(String(name), new Uint8Array(bytes), typeof own === 'string' ? own : null), assets: f.assets() }; });
  words.t = t;
  const manifestOf = (id: string) => { try { return JSON.parse(pluginFiles(need(), id)['plugin.json']) as { main?: string }; } catch { return {}; } };
  const check = async (id: string) => (await compilePlugin(need(), { id, main: manifestOf(id).main ?? 'main.ts' })).errors;
  handle('pluginFiles', (id: string) => pluginFiles(need(), id));
  handle('createPlugin', (id: string, files: Record<string, string>) => { createPlugin(need(), id, files); });
  handle('importPlugin', async () => { const from = await pickFolder(t('Importar un plugin', 'Import a plugin'), t('Importar', 'Import')); return from && importPlugin(need(), from); });
  handle('writePlugin', (id: string, file: string, text: string) => { writePlugin(need(), id, String(file), String(text)); return check(id); });
  handle('checkPlugin', check);
  handle('removePlugin', async (id: string) => { const f = need(), dir = PLUGIN_ID.test(id) ? f.resolve(`plugins/${id}`) : null; if (dir && fs.existsSync(dir)) await shell.trashItem(dir); f.forget(`plugins/${id}`); });
  handle('revealPlugin', (id: string) => { const dir = PLUGIN_ID.test(id) ? need().resolve(`plugins/${id}/plugin.json`) : null; if (dir) shell.showItemInFolder(dir); });
  handle('importFiles', async (o: Parameters<EditorApi['importFiles']>[0]) => {
    const f = need(), image = o.kind === 'image';
    if (!/^[a-z]+$/.test(o.to)) throw new Error('Carpeta no válida');
    const files = await pickFiles(image ? t('Importar una imagen', 'Import an image') : t('Importar un sonido', 'Import a sound'), image ? t('Imágenes', 'Images') : t('Sonidos', 'Sounds'), image ? IMAGES : AUDIO, !!o.many);
    return files && { added: importFiles(f, files, o.kind, o.to), assets: f.assets() };
  });
  handle('importTiled', async () => {
    const f = need(), files = await pickFiles(t('Importar mapas de Tiled', 'Import Tiled maps'), t('Mapas de Tiled', 'Tiled maps'), ['tmx', 'json', 'tmj'], true);
    // En las pruebas no hay a quién preguntarle.
    const allow = (file: string, map: string) => (TESTING && !!process.env.TENFOLD_PICK_FILES) || dialog.showMessageBoxSync(win!, {
      type: 'question', message: t(`«${map}» usa un archivo de otra carpeta`, `“${map}” uses a file from another folder`), detail: `${file}\n\n${t('Se copiará al proyecto. Acepta solo si reconoces el archivo.', 'It will be copied to the project. Continue only if you recognize the file.')}`,
      buttons: [t('Importar', 'Import'), t('Cancelar', 'Cancel')], defaultId: 1, cancelId: 1, noLink: true,
    }) === 0;
    try { return files && { maps: importTiledFiles(f, files, allow), assets: f.assets() }; } catch (e) { throw e instanceof TiledError ? new Error(e.text[state.lang]) : e; }
  });
  handle('exportGame', async (o: Parameters<EditorApi['exportGame']>[0]) => {
    const f = need(), targets = EXPORT_TARGETS.filter(x => o.targets.includes(x) && (process.platform === 'darwin' || !x.startsWith('mac')));
    const icons = Object.fromEntries(ICON_SIZES.map(s => [s, o.icons[s] instanceof Uint8Array ? new Uint8Array(o.icons[s]) : null])) as unknown as IconSet;
    if (exporting() || !targets.length || Object.values(icons).includes(null as never)) throw new Error('No se puede exportar así');
    const { project } = JSON.parse(String(o.bundle)) as { project: Project };
    if (activePlugins(project).some(m => !PLUGIN_ID.test(m.id))) throw new Error('Plugin no válido');
    ownFiles();
    const parent = await pickFolder(t('¿Dónde se guarda el juego exportado?', 'Where should the exported game go?'), t('Exportar aquí', 'Export here'), readJson<{ dir?: string }>(data('export.json'), {}).dir);
    if (!parent || folder !== f) return null;
    writeAtomic(data('export.json'), JSON.stringify({ dir: parent }));
    // Lo anterior se va a reemplazar: en Windows no se puede mientras se esté sirviendo.
    stopWeb();
    const r = await startExport(WORKER, {
      root: f.root, bundle: String(o.bundle), icons, targets, zip: !!o.zip, lang: state.lang, parent, player: PLAYER, desktop: DESKTOP, licenses: LICENSES,
      electron: { version: process.versions.electron, checksums: __ELECTRON_CHECKSUMS__ },
    }, p => { win?.webContents.send('export', p); });
    if (r) exported = r;
    return r;
  });
  handle('cancelExport', cancelExport);
  handle('revealExport', () => { if (exported) shell.showItemInFolder(path.join(exported.dir, exported.made[0]?.path ?? '')); });
  handle('tryWeb', async () => { const web = exported?.made.find(m => m.target === 'web'); if (web) { const url = await serveWeb(path.join(exported!.dir, web.path)); if (!TESTING) await shell.openExternal(url); return url; } return ''; });
  handle('reveal', () => { shell.showItemInFolder(path.join(need().root, MANIFEST_FILE)); });
  handle('status', (s: Parameters<EditorApi['status']>[0]) => {
    const menu = s.lang !== state.lang || (s.name === null) !== (state.name === null);
    Object.assign(state, { lang: s.lang === 'es' ? 'es' : 'en', name: s.name, dirty: !!s.dirty });
    nativeTheme.themeSource = ['light', 'dark'].includes(s.theme) ? s.theme : 'system';
    win?.setTitle(s.name ?? 'Tenfold Studio');
    if (process.platform === 'darwin') win?.setDocumentEdited(state.dirty); else win?.setTitleBarOverlay(overlay());
    if (menu) buildMenu();
  });
  handle('quit', (saved: boolean) => { if (!saved) { quitting = false; return; } state.dirty = false; win?.close(); });
  handle('checkUpdates', askUpdates);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus(); });
  void app.whenReady().then(() => {
    protocol.handle(GAME, previewHandler({ player: PLAYER, folder: () => folder, bundle: slot => previews.get(slot) }));
    protocol.handle(EDITOR, editorHandler({ dist: DIST, dev: DEV, folder: () => folder }));
    session.defaultSession.setPermissionRequestHandler((_, __, done) => { done(false); });
    session.defaultSession.setPermissionCheckHandler(() => false);
    channels(); buildMenu(); openEditor();
    app.on('activate', () => { if (!win) openEditor(); });
  });
  app.on('before-quit', () => { quitting = true; });
  app.on('will-quit', () => { link.leave(); });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
