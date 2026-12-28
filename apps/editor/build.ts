// Compila el proceso principal y el preload. Con `--dev` además levanta la interfaz con Vite y abre la app.
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';

const here = import.meta.dirname;
await build({
  entryPoints: { main: path.join(here, 'electron/main.ts'), preload: path.join(here, 'electron/preload.ts') }, outdir: path.join(here, 'dist'), outExtension: { '.js': '.cjs' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node22', external: ['electron', 'esbuild'], logLevel: 'warning', define: { __PLUGIN_TYPES__: JSON.stringify(fs.readFileSync(path.join(here, '../../packages/player/src/plugin-api.d.ts'), 'utf8')), 'import.meta.dirname': '__dirname' },
});
if (process.argv.includes('--dev')) {
  const server = await createServer({ configFile: path.join(here, 'vite.config.ts') });
  await server.listen();
  const electron = createRequire(import.meta.url)('electron') as unknown as string;
  spawn(electron, [here], { stdio: 'inherit', env: { ...process.env, TENFOLD_DEV_URL: 'http://127.0.0.1:5290' } }).on('exit', code => { void server.close().then(() => process.exit(code ?? 0)); });
}
