import { defineConfig } from 'vite';
import path from 'node:path';

export default defineConfig({
  base: './',
  publicDir: false,
  build: {
    commonjsOptions: { include: [/node_modules/, /shared[\\/]host-ui-localization\.cjs$/] },
    outDir: 'dist-terminal',
    emptyOutDir: true,
    rollupOptions: {
      input: path.resolve(__dirname, 'terminal.html'),
    },
  },
});
