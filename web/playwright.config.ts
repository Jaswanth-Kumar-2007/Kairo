import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 8_000 },
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:5173', channel: 'msedge', headless: true, actionTimeout: 10_000, trace: 'retain-on-failure' },
  webServer: [
    { command: 'npm run dev', url: 'http://localhost:5173', reuseExistingServer: true, timeout: 60_000 },
    // Local /api with a fake Gemini, so import is tested end to end without a key or quota.
    { command: 'npm run dev -w @kairo/api', cwd: '..', url: 'http://localhost:8787/api/health', reuseExistingServer: true, timeout: 60_000,
      env: { KAIRO_FAKE_GEMINI: '1', KAIRO_FAKE_SUPABASE: '1', FIREBASE_PROJECT_ID: 'demo-kairo', FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099', API_PORT: '8787' } },
  ],
});
