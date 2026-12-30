// Dónde está cada cosa para `agent.cjs`, que corre con Node y no con Electron. Se importa antes que nada que use esbuild: con la
// app instalada, su programa va junto a los recursos.
import fs from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname ?? __dirname;
/** `resources/app.asar.unpacked/dist` con la app instalada; `apps/editor/dist` o `apps/editor/electron` en el repositorio. */
const resources = here.includes('app.asar.unpacked') ? path.resolve(here, '../..') : null;
const program = resources && path.join(resources, 'esbuild', process.platform === 'win32' ? 'esbuild.exe' : 'esbuild');
if (program && fs.existsSync(program)) process.env.ESBUILD_BINARY_PATH = program;

export const GUIDES: Record<string, string> = resources
  ? { studio: path.join(resources, 'guides/studio'), engine: path.join(resources, 'guides/engine') }
  : { studio: path.resolve(here, '../../../docs'), engine: path.resolve(here, '../../../node_modules/tenfold-engine/docs') };
