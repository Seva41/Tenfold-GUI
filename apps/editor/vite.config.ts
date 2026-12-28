import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// La interfaz. En desarrollo la app la pide a este servidor a través de su propio protocolo (electron/protocol.ts).
export default defineConfig({
  root: import.meta.dirname, base: './', plugins: [react()],
  server: { port: 5290, strictPort: true, hmr: { protocol: 'ws', host: '127.0.0.1', port: 5290 }, host: '127.0.0.1' },
  // El simulador corre en un worker que comparte módulos con la interfaz.
  worker: { format: 'es' },
  build: { outDir: 'dist/renderer', emptyOutDir: true, target: 'es2023', chunkSizeWarningLimit: 1500 },
});
