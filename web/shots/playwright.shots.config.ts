import base from '../playwright.config';
import { defineConfig } from '@playwright/test';
// Not part of the test suite: regenerates the README screenshots from local emulators with made-up data.
export default defineConfig({ ...base, testDir: '.', testMatch: 'shots.spec.ts', timeout: 180_000 });
