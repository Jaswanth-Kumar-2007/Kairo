import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// The popup reuses the web app's data layer (Actions, DataProvider, TaskRow) so rules, reminder planning and
// offline behaviour are identical. Env (Firebase config) is read from ../web so there is one source of truth.
export default defineConfig({
  plugins: [react()],
  base: './',
  envDir: fileURLToPath(new URL('../web', import.meta.url)),
  resolve: { alias: { '@web': fileURLToPath(new URL('../web/src', import.meta.url)) } },
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false, chunkSizeWarningLimit: 900, rollupOptions: {
    input: { popup: 'popup.html', background: 'src/background.ts', nudge: 'src/nudge.ts' },
    // The worker and the content script must have fixed file names (the manifest and registerContentScripts point at them).
    output: { entryFileNames: (c) => (c.name === 'background' || c.name === 'nudge' ? '[name].js' : 'assets/[name]-[hash].js') },
  } },
});
