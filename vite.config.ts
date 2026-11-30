import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// The UI lives in ui/ and imports the engine and the JSON in data/ from the parent folder.
const repoRoot = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root: 'ui',
  plugins: [react()],
  server: { fs: { allow: [repoRoot] } },
  build: { outDir: '../dist', emptyOutDir: true },
});
