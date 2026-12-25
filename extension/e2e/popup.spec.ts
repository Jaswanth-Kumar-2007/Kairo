import { chromium, expect, test, type BrowserContext } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import key from '../scripts/key.json' with { type: 'json' };

// Run with the Auth + Firestore emulators up (see `npm run test:e2e:ext` at the repo root).
const dist = resolve(import.meta.dirname, '../dist-test');
const email = `ext${Date.now()}@test.dev`, password = 'passw0rd!';
let ctx: BrowserContext;

test.beforeAll(async () => {
  const r = await fetch('http://localhost:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, displayName: 'Ext User' }),
  });
  expect(r.ok).toBeTruthy();
  ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'kairo-ext-')), {
    channel: 'msedge', headless: false,
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`, '--headless=new'],
  });
});
test.afterAll(async () => { await ctx?.close(); });

test('popup: wrong password, sign in, add a task due today, complete it, sign out', async () => {
  const page = await ctx.newPage();
  await page.goto(`chrome-extension://${key.id}/popup.html`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('nope-nope');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('incorrect');

  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Good|Still up/, { timeout: 20_000 });

  const soon = new Date(Date.now() + 5 * 60_000); // today (unless run in the last 5 minutes of the day)
  const local = new Date(soon.getTime() - soon.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  await page.getByLabel('Quick task title').fill('Extension task');
  await page.getByLabel('Quick task deadline').fill(local);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByTestId('task-row').getByText('Extension task')).toBeVisible();

  await page.getByRole('button', { name: 'Complete Extension task' }).click();
  await expect(page.getByText('Extension task')).toHaveCount(0);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('form', { name: 'Sign in' })).toBeVisible();
});
