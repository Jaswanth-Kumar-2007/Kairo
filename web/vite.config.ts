import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true, proxy: { '/api': 'http://localhost:8787' } }, // `npm run dev -w @kairo/api` serves /api locally
  test: { include: ['src/**/*.test.ts'] }, // Playwright specs in e2e/ are run by `npm run test:e2e`, not vitest
  build: { sourcemap: false, chunkSizeWarningLimit: 700 },
});
