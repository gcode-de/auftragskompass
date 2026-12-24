import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// C031.1: the embeddable availability calendar as one self-contained,
// framework-free ES module (Betreiberwunsch 22.12.2026). Styles live inside
// the shadow root, so the build emits a single JavaScript file.
export default defineConfig({
  build: {
    minify: true,
    lib: {
      entry: fileURLToPath(new URL('./src/index.ts', import.meta.url)),
      formats: ['es'],
      fileName: 'availability-widget',
    },
  },
});
