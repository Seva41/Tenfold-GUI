// Los instaladores del editor. Se arman con `npm run dist` (tools/dist.ts deja antes el esbuild de cada procesador).
// La firma se enciende sola si están las variables de entorno: docs/releasing.md.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const electron = JSON.parse(fs.readFileSync(new URL('../../node_modules/electron/package.json', import.meta.url), 'utf8')).version;
const { CSC_LINK, CSC_NAME, APPLE_API_KEY, APPLE_ID } = process.env, signed = !!(CSC_LINK || CSC_NAME);

/** El ícono con versión oscura lo compila `actool`, de Xcode 26 o posterior. Sin él sale el `.icns`, que macOS oscurece a su manera. */
function macIcon() {
  try { if (Number(/short-bundle-version<\/key>\s*<string>(\d+)/.exec(execFileSync('actool', ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))?.[1]) >= 26) return 'icon.icon'; } catch { /* no está */ }
  if (process.platform === 'darwin') console.warn('Sin Xcode 26 o posterior: el ícono sale sin su versión oscura');
  return 'icon.icns';
}

/** @type {import('electron-builder').Configuration} */
export default {
  appId: 'games.tenfold.editor', productName: 'Tenfold Studio', copyright: '© 2026 Sebastian Dinator',
  electronVersion: electron,
  directories: { output: '../../release', buildResources: 'build' },
  // La interfaz y el proceso principal ya están compilados en `dist`; de node_modules solo van las herramientas que corren en la app.
  files: ['dist/**', '!dist/licenses.txt', '!node_modules/@esbuild/**', '!**/*.{map,d.ts,md}', `!**/extract-zip/index.${process.platform === 'darwin' ? '{linux,win32}' : '{linux,darwin}'}*`],
  extraResources: [
    { from: '../../packages/player/dist', to: 'player' }, { from: '../../templates', to: 'templates' }, { from: '../../node_modules/tenfold-engine/desktop', to: 'desktop' },
    { from: 'dist/licenses.txt', to: 'licenses.txt' }, { from: '../../docs', to: 'guides/studio', filter: ['*.md'] }, { from: '../../node_modules/tenfold-engine/docs', to: 'guides/engine', filter: ['*.md'] }, { from: 'build/bin/${os}-${arch}', to: 'esbuild' },
  ],
  // El proceso que exporta trabaja con otros `.asar`: él y sus módulos van en archivos de verdad. A la conexión con agentes la corre el Node de cada quien, que no abre un `.asar`.
  asarUnpack: ['node_modules/**', 'dist/export-worker.cjs', 'dist/agent.cjs'],
  electronFuses: { runAsNode: false, enableNodeOptionsEnvironmentVariable: false, enableNodeCliInspectArguments: false, onlyLoadAppFromAsar: true, enableEmbeddedAsarIntegrityValidation: true, grantFileProtocolExtraPrivileges: false, resetAdHocDarwinSignature: !signed },
  artifactName: 'Tenfold-Studio-${version}-${os}-${arch}.${ext}',
  mac: {
    target: 'dmg', icon: macIcon(), category: 'public.app-category.developer-tools',
    // Sin certificado, `identity: null`: con '-' electron-builder toma cualquiera del llavero que lleve un guion en el nombre. La
    // firma sin identidad que pide Apple Silicon la pone `resetAdHocDarwinSignature`.
    ...(signed ? { hardenedRuntime: true, notarize: !!(APPLE_API_KEY || APPLE_ID) } : { identity: null, hardenedRuntime: false, notarize: false }),
  },
  win: { target: 'nsis' },
  nsis: { oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true, installerLanguages: ['en_US', 'es_ES'] },
  npmRebuild: false, publish: null,
};
