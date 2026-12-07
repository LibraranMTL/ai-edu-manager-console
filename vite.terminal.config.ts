import { defineConfig } from 'vite';
import path from 'node:path';

export default defineConfig({
  base: './',
  publicDir: false,
  resolve: { alias: [{find:'./host-ui-locale', replacement:path.resolve(__dirname, 'src/terminal-ui-locale.ts')}] },
  build: {
    commonjsOptions: { include: [/node_modules/, /shared[\\/]host-ui-localization\.cjs$/] },
    outDir: 'dist-terminal',
    emptyOutDir: true,
    rollupOptions: {
      input: path.resolve(__dirname, 'terminal.html'),
    },
  },
});
