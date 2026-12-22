import { defineConfig } from 'vitest/config';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One self-contained index.html: it can be opened, hosted or published anywhere.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  test: { exclude: ['dist/**', 'node_modules/**'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
});
