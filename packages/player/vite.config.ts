import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Para desarrollar y probar el reproductor solo, sin el editor: sirve un proyecto de una carpeta en `/project/`
 * (`TENFOLD_PROJECT`, por defecto la aldea de ejemplo).
 */
function project(): Plugin {
  return {
    name: 'tenfold-project',
    async configureServer(server) {
      const root = path.resolve(process.env.TENFOLD_PROJECT ?? path.resolve(import.meta.dirname, '../../templates/village'));
      server.middlewares.use('/project/', (req, res, next) => {
        void (async () => {
          const url = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname).slice(1);
          if (url === 'bundle.json') {
            const { isProjectFile, makeBundle, parse } = await server.ssrLoadModule('@tenfold-gui/core') as typeof import('@tenfold-gui/core'), files: Record<string, string> = {};
            for (const f of fs.readdirSync(root, { recursive: true, encoding: 'utf8' })) { const p = f.split(path.sep).join('/'); if (isProjectFile(p)) files[p] = fs.readFileSync(path.join(root, f), 'utf8'); }
            res.setHeader('content-type', 'application/json');
            res.end(makeBundle(parse(files), { dev: true }));
            return;
          }
          const file = path.resolve(root, url);
          if (!file.startsWith(path.join(root, 'assets') + path.sep) || !fs.existsSync(file)) { res.statusCode = 404; res.end(); return; }
          res.end(fs.readFileSync(file));
        })().catch(next);
      });
    },
  };
}

// Rutas relativas: el mismo resultado sirve en el editor (protocolo propio), en una web y en la app de escritorio.
export default defineConfig({
  root: import.meta.dirname, base: './', plugins: [project()],
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2023', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 },
  optimizeDeps: { exclude: ['tenfold-engine'], include: ['phaser'] }, ssr: { noExternal: [/tenfold/] },
});
