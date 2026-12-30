// Compila el proceso principal y el preload. Con `--dev` además levanta la interfaz con Vite y abre la app.
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { hashOwn } from './electron/own-files';

const here = import.meta.dirname;
const modules = path.join(here, '../../node_modules'), read = (file: string) => fs.readFileSync(path.join(modules, file), 'utf8');
// Las sumas de las versiones de Electron que se descargan al exportar: vienen con el paquete, no de donde se descarga.
const checksums = Object.fromEntries(Object.entries(JSON.parse(read('electron/checksums.json')) as Record<string, string>).filter(([f]) => /^electron-v[\d.]+-(darwin|win32)-(x64|arm64)\.zip$/.test(f)));
// Lo que un juego exportado lleva adentro y sus licencias, que tienen que ir con él.
fs.mkdirSync(path.join(here, 'dist'), { recursive: true });
fs.writeFileSync(path.join(here, 'dist/licenses.txt'), [['Tenfold Studio', '../LICENSE'], ['Tenfold Engine', 'tenfold-engine/LICENSE'], ['Phaser', 'phaser/LICENSE.md']].map(([name, file]) => `${name}\n${'='.repeat(name.length)}\n\n${read(file).trim()}\n`).join('\n\n'));
const compile = (entryPoints: Record<string, string>, own: Record<string, string> = {}) => build({
  entryPoints, outdir: path.join(here, 'dist'), outExtension: { '.js': '.cjs' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node22', external: ['electron', 'esbuild', '@electron/packager', '@electron/fuses'], logLevel: 'warning', define: { __OWN_FILES__: JSON.stringify(own), __VERSION__: JSON.stringify((JSON.parse(fs.readFileSync(path.join(here, 'package.json'), 'utf8')) as { version: string }).version), __ELECTRON_CHECKSUMS__: JSON.stringify(checksums), __PLUGIN_TYPES__: JSON.stringify(fs.readFileSync(path.join(here, '../../packages/player/src/plugin-api.d.ts'), 'utf8')), 'import.meta.dirname': '__dirname' },
});
await compile({ preload: path.join(here, 'electron/preload.ts'), 'export-worker': path.join(here, 'electron/export-worker.ts'), agent: path.join(here, 'electron/agent-cli.ts') });
// El principal, al final: lleva la huella de lo que queda fuera del `.asar`, también la del proceso que exporta (own-files.ts).
await compile({ main: path.join(here, 'electron/main.ts') }, hashOwn({ player: path.join(here, '../../packages/player/dist'), desktop: path.join(modules, 'tenfold-engine/desktop'), worker: path.join(here, 'dist/export-worker.cjs') }));
if (process.argv.includes('--dev')) {
  const server = await createServer({ configFile: path.join(here, 'vite.config.ts') });
  await server.listen();
  const electron = createRequire(import.meta.url)('electron') as unknown as string;
  spawn(electron, [here], { stdio: 'inherit', env: { ...process.env, TENFOLD_DEV_URL: 'http://127.0.0.1:5290' } }).on('exit', code => { void server.close().then(() => process.exit(code ?? 0)); });
}
