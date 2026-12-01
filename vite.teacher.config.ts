import { defineConfig } from 'vite';
import path from 'node:path';

export default defineConfig({
  base: './',
  publicDir: false,
  build: {
    outDir: 'dist-teacher',
    emptyOutDir: true,
    rollupOptions: { input: path.resolve(__dirname, 'teacher.html') },
  },
});
