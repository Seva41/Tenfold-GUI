import { defineConfig } from 'vitest/config';

// El motor se publica como TypeScript: Vitest tiene que transformarlo aunque esté en node_modules.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'], server: { deps: { inline: [/tenfold/] } } } });
