// Exportar un juego: la misma compilación del reproductor que usa «Jugar», con el proyecto adentro. La web es una carpeta que se
// sube tal cual; las apps de escritorio llevan esa carpeta en la plantilla de escritorio del motor. Corre en un proceso aparte
// (`export-worker.ts`) y no importa Electron: también se prueba en Node. No escribe nada en el proyecto.
import { activePlugins, bundleId, dataFolder, desktopText, fileName, gamePage, isSealed, makeSeal, numericVersion, SEAL_FILE, usedAssets, windowSize, type ExportTarget, type Lang, type Project } from '@tenfold-studio/core';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { icns, ico, type IconSet } from './icons';
import { compilePlugin, words } from './plugins';
import { ProjectFolder } from './project-fs';
import { zipFolder } from './zip';

const run = promisify(execFile);
export interface ExportJob {
  root: string; bundle: string; icons: IconSet; targets: readonly ExportTarget[]; zip: boolean; lang: Lang;
  /** Carpeta que eligió quien exporta: adentro se crea la del juego. */
  parent: string;
  player: string; desktop: string; licenses: string;
  electron: { version: string; checksums: Record<string, string> };
}
export type ExportStep = 'files' | 'download' | 'build' | 'zip' | 'done';
export interface ExportProgress { target: ExportTarget; step: ExportStep; /** De 0 a 1, si se sabe. */ part?: number; /** Va en el primer aviso: dónde se está armando. */ dir?: string }
/** `path` y `zip` son rutas dentro de `dir`. */
export interface ExportDone { dir: string; made: { target: ExportTarget; path: string; zip?: string; /** Lo que pesa el zip. */ bytes?: number }[] }
/** La carpeta donde se arma todo antes de pasar a su lugar: si algo se corta, se borra entera. */
export const TEMP = '.tenfold-tmp';
const MARK = '.tenfold-export.json';
const FOLDERS: Record<ExportTarget, string> = { web: 'web', windows: 'windows', 'mac-arm64': 'mac-apple-silicon', 'mac-intel': 'mac-intel' };

/** La carpeta de esta versión. Se reutiliza solo si la hizo una exportación: una con el mismo nombre que ya estaba no se toca. */
export function exportFolder(parent: string, name: string): string {
  for (let n = 1; ; n++) {
    const dir = path.join(parent, n === 1 ? name : `${name} (${n})`);
    if (!fs.existsSync(dir)) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, MARK), '{}\n'); return dir; }
    if (fs.existsSync(path.join(dir, MARK))) return dir;
  }
}
/** Borra lo que quedó a medias y, si no se llegó a terminar nada, también la carpeta. */
export function tidyExport(dir: string) {
  fs.rmSync(path.join(dir, TEMP), { recursive: true, force: true });
  if (fs.existsSync(dir) && fs.readdirSync(dir).every(f => f === MARK)) fs.rmSync(dir, { recursive: true, force: true });
}
const inside = (dir: string, of: string) => { const r = path.relative(of, dir); return !r || (!r.startsWith('..') && !path.isAbsolute(r)); };

/** El juego listo para una página: el reproductor, el proyecto, sus archivos y sus plugins ya compilados. */
export async function stageGame(job: ExportJob, to: string): Promise<void> {
  const folder = new ProjectFolder(job.root), { project } = JSON.parse(job.bundle) as { project: Project }, put = (rel: string, body: string | Uint8Array) => { const f = path.join(to, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
  // Los plugins primero: si uno no compila, no se arma nada.
  const plugins = await Promise.all(activePlugins(project).map(async m => [m.id, await compilePlugin(folder, m, true)] as const)), errors = plugins.flatMap(([, c]) => c.errors);
  if (errors.length) throw new Error(errors.join('\n'));
  fs.cpSync(job.player, to, { recursive: true });
  put('index.html', gamePage(fs.readFileSync(path.join(job.player, 'index.html'), 'utf8'), project.manifest));
  put('project/bundle.json', job.bundle);
  // Solo lo que el juego usa: ni borradores ni archivos sueltos. Un plugin puede armar el nombre de un archivo al vuelo: con
  // alguno encendido va todo.
  for (const [id, c] of plugins) put(`project/plugins/${id}.js`, c.code);
  for (const rel of plugins.length ? folder.assets() : usedAssets(folder.assets(), project)) { const from = folder.resolve(`assets/${rel}`); if (from) { const f = path.join(to, 'project/assets', rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.copyFileSync(from, f); } }
  put('icon.png', job.icons[256]);
  fs.copyFileSync(job.licenses, path.join(to, 'licenses.txt'));
  // Al final: la huella de lo que no se toca a mano. El juego la comprueba al abrir (packages/player/src/release.ts).
  const files = fs.readdirSync(to, { recursive: true, encoding: 'utf8' }).map(f => f.split(path.sep).join('/')).filter(f => isSealed(f) && fs.statSync(path.join(to, f)).isFile()).sort();
  put(SEAL_FILE, makeSeal(Object.fromEntries(files.map(f => [f, crypto.createHash('sha256').update(fs.readFileSync(path.join(to, f))).digest('hex')]))));
}

const MAIN = `// Abre el juego con la plantilla de escritorio de Tenfold Engine.
const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { id, ...game } = require('./game.json');
// Las partidas van en una carpeta con el id del juego: siguen ahí aunque cambie de nombre.
if (!app.commandLine.hasSwitch('user-data-dir')) {
  const data = path.join(app.getPath('appData'), 'Tenfold Games', id);
  fs.mkdirSync(data, { recursive: true });
  app.setPath('userData', data);
}
require('./tenfold-main.cjs').createDesktopApp({ ...game, dist: path.join(__dirname, 'game') });
`;
function stageDesktop(job: ExportJob, web: string, to: string) {
  const { manifest: m } = (JSON.parse(job.bundle) as { project: Project }).project, put = (rel: string, body: string | Uint8Array) => { fs.writeFileSync(path.join(to, rel), body); };
  fs.mkdirSync(to, { recursive: true });
  fs.cpSync(web, path.join(to, 'game'), { recursive: true });
  put('game/icon.ico', ico(job.icons));
  put('package.json', JSON.stringify({ name: dataFolder(m.id), productName: m.name, version: numericVersion(m.version), author: m.author, main: 'main.cjs' }, null, 2));
  put('game.json', JSON.stringify({ id: dataFolder(m.id), title: m.name, ...windowSize(m.screen), background: m.screen.background, text: desktopText(m) }, null, 2));
  put('main.cjs', MAIN);
  fs.copyFileSync(path.join(job.desktop, 'main.cjs'), path.join(to, 'tenfold-main.cjs'));
  fs.copyFileSync(path.join(job.desktop, 'preload.cjs'), path.join(to, 'preload.cjs'));
}

export async function exportGame(job: ExportJob, report: (p: ExportProgress) => void): Promise<ExportDone> {
  const { manifest: m } = (JSON.parse(job.bundle) as { project: Project }).project, name = fileName(m.name), version = fileName(m.version || '1.0');
  // Dentro del proyecto, el editor tomaría lo exportado por archivos del juego.
  if (inside(fs.realpathSync(job.parent), fs.realpathSync(job.root))) throw new Error(words.t('Elige una carpeta fuera del proyecto.', 'Choose a folder outside the project.'));
  const packager = job.targets.some(t => t !== 'web') ? await import('@electron/packager') : null, fuses = packager && await import('@electron/fuses');
  // Desde aquí, un `.asar` es un archivo como cualquiera: dentro de Electron, `fs` lo trata como una carpeta.
  (process as { noAsar?: boolean }).noAsar = true;
  const dir = exportFolder(job.parent, `${name} ${version}`), tmp = path.join(dir, TEMP), web = path.join(tmp, 'web'), app = path.join(tmp, 'app'), made: ExportDone['made'] = [];
  fs.rmSync(tmp, { recursive: true, force: true });
  try {
    report({ target: job.targets[0], step: 'files', dir });
    await stageGame(job, web);
    if (packager) {
      stageDesktop(job, web, app);
      fs.writeFileSync(path.join(tmp, 'icon.ico'), ico(job.icons)); fs.writeFileSync(path.join(tmp, 'icon.icns'), icns(job.icons));
    }
    for (const target of job.targets) {
      const out = path.join(dir, FOLDERS[target]), file = path.join(dir, `${name}-${version}-${FOLDERS[target]}.zip`);
      let ready = web, open = out;
      if (target === 'web') { ready = path.join(tmp, 'web-out'); fs.cpSync(web, ready, { recursive: true }); } else {
        const platform = target === 'windows' ? 'win32' as const : 'darwin' as const;
        report({ target, step: 'download', part: 0 });
        const [built] = await packager!.packager({
          dir: app, name, out: path.join(tmp, 'built'), tmpdir: path.join(tmp, 'work'), platform, arch: target === 'mac-arm64' ? 'arm64' : 'x64', electronVersion: job.electron.version, asar: true, prune: false, overwrite: true, quiet: true,
          icon: path.join(tmp, platform === 'win32' ? 'icon.ico' : 'icon.icns'), appVersion: numericVersion(m.version), appBundleId: bundleId(m.id), appCategoryType: 'public.app-category.role-playing-games',
          ...(m.author ? { appCopyright: `© ${m.author}` } : {}),
          // El empaquetador descompone las letras con tilde (ñ → n + ˜), y para Windows ese ya es otro nombre: se arma con uno simple.
          ...(platform === 'win32' ? { executableName: 'game', win32metadata: { OriginalFilename: `${name}.exe`, ...(m.author ? { CompanyName: m.author } : {}) } } : {}),
          download: { checksums: job.electron.checksums, downloadOptions: { quiet: true, getProgressCallback: async (p: { percent: number }) => { report({ target, step: p.percent < 1 ? 'download' : 'build', part: p.percent < 1 ? p.percent : undefined }); } } },
          afterInitialize: [async () => { report({ target, step: 'build' }); }],
        });
        if (platform === 'win32') fs.renameSync(path.join(built, 'game.exe'), path.join(built, `${name}.exe`));
        const exe = platform === 'win32' ? path.join(built, `${name}.exe`) : path.join(built, `${name}.app`);
        // El ejecutable solo sirve para abrir este juego: no hace de Node ni carga otro código.
        await fuses!.flipFuses(exe, { version: fuses!.FuseVersion.V1, [fuses!.FuseV1Options.RunAsNode]: false, [fuses!.FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false, [fuses!.FuseV1Options.EnableNodeCliInspectArguments]: false, [fuses!.FuseV1Options.OnlyLoadAppFromAsar]: true, [fuses!.FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true, [fuses!.FuseV1Options.GrantFileProtocolExtraPrivileges]: false });
        fs.copyFileSync(job.licenses, path.join(built, 'licenses.txt'));
        // Cambiar el ejecutable rompe su firma, y macOS no abre una app con la firma rota: se firma otra vez, sin identidad.
        if (platform === 'darwin') await run('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', exe]);
        ready = built; open = path.join(out, path.basename(exe));
      }
      let zip: string | undefined;
      if (job.zip) {
        report({ target, step: 'zip', part: 0 });
        const made = path.join(tmp, 'game.zip');
        if (target.startsWith('mac')) await run('/usr/bin/ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', path.join(ready, `${name}.app`), made]);
        else await zipFolder(ready, made, target === 'web' ? '' : name, (n, total) => { report({ target, step: 'zip', part: n / total }); });
        fs.rmSync(file, { force: true }); fs.renameSync(made, zip = file);
      }
      // Se armó en una carpeta temporal, que solo deja entrar a quien la creó.
      fs.chmodSync(ready, 0o755);
      fs.rmSync(out, { recursive: true, force: true });
      fs.renameSync(ready, out);
      made.push({ target, path: path.relative(dir, open), ...(zip ? { zip: path.basename(zip), bytes: fs.statSync(zip).size } : {}) });
      report({ target, step: 'done' });
    }
    return { dir, made };
  } finally { tidyExport(dir); }
}
