// Arma el instalador del editor para este sistema en `release/`. Antes: `npm run build` (lo hace `npm run dist`).
// Uso: npx tsx tools/dist.ts [--arm64] [--x64] [--dir]   (por defecto, este procesador; --dir: la app sin instalador)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { build, Arch, Platform } from 'electron-builder';
import { root } from '../tests/util';

const args = new Set(process.argv.slice(2)), mac = process.platform === 'darwin';
if (!mac && process.platform !== 'win32') throw new Error('Los instaladores se arman en macOS o en Windows');
const arches = (['arm64', 'x64'] as const).filter(a => args.has(`--${a}`)), list = arches.length ? arches : [process.arch as 'arm64' | 'x64'];
// Solo se firma con el certificado que se pida: nunca con uno que aparezca en el llavero de quien compila.
if (!process.env.CSC_LINK && !process.env.CSC_NAME) process.env.CSC_IDENTITY_AUTO_DISCOVERY = 'false';
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8')) as { packages: Record<string, { version: string; integrity: string }> };

// npm solo instala el esbuild de este procesador; el de otro se pide aparte y se compara con el package-lock.
for (const arch of list) {
  const name = `@esbuild/${process.platform}-${arch}`, { version, integrity } = lock.packages[`node_modules/${name}`], to = path.join(root, 'apps/editor/build/bin', `${mac ? 'mac' : 'win'}-${arch}`), work = `${to}.tmp`;
  fs.rmSync(to, { recursive: true, force: true }); fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(work, { recursive: true }); fs.mkdirSync(to, { recursive: true });
  const [pack] = JSON.parse(execFileSync('npm', ['pack', `${name}@${version}`, '--json'], { cwd: work, encoding: 'utf8', shell: !mac })) as { filename: string; integrity: string }[];
  if (pack.integrity !== integrity) throw new Error(`${name}: la descarga no calza con package-lock.json`);
  execFileSync('tar', ['-xzf', fs.readdirSync(work).find(f => f.endsWith('.tgz'))!], { cwd: work });
  const file = mac ? 'esbuild' : 'esbuild.exe';
  fs.copyFileSync(path.join(work, 'package', mac ? 'bin/esbuild' : file), path.join(to, file)); fs.chmodSync(path.join(to, file), 0o755);
  fs.rmSync(work, { recursive: true, force: true });
}
const made = await build({
  projectDir: path.join(root, 'apps/editor'), config: path.join(root, 'apps/editor/electron-builder.config.mjs'),
  targets: (mac ? Platform.MAC : Platform.WINDOWS).createTarget(args.has('--dir') ? 'dir' : null, ...list.map(a => Arch[a])),
});
for (const f of made.filter(x => !x.endsWith('.blockmap'))) console.log(`${path.relative(root, f)} (${Math.round(fs.statSync(f).size / 1e6)} MB)`);
