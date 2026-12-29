import { chromium, expect, test, type BrowserContext } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import key from '../scripts/key.json' with { type: 'json' };
import { fillDT } from './dt';
import { browserLaunch } from './browser';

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
    ...browserLaunch(), headless: false,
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
  await fillDT(page, 'Quick task deadline', local);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByTestId('task-row').getByText('Extension task')).toBeVisible();

  await page.getByRole('button', { name: 'Complete Extension task' }).click();
  await expect(page.getByText('Extension task')).toHaveCount(0);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('form', { name: 'Sign in' })).toBeVisible();
});

test('right-click "Add to Kairo": text is kept (words only), shows in the popup, becomes a task only after Add', async () => {
  const page = await ctx.newPage();
  await page.goto(`chrome-extension://${key.id}/popup.html`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Good|Still up/, { timeout: 20_000 }).catch(async () => {
    await page.getByLabel('Email').fill(email); await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Good|Still up/, { timeout: 20_000 });
  });
  // the menu entry exists and the same handler the menu uses saves only the cleaned words
  const sent = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'kairo-capture', text: '  Read   chapter 4\n before   Friday  ' }));
  expect(sent).toEqual({ ok: true });
  expect(await page.evaluate(() => chrome.runtime.sendMessage({ type: 'kairo-capture', text: '   ' }))).toEqual({ ok: false });
  const stored = await page.evaluate(async () => (await chrome.storage.local.get('kairo.captures'))['kairo.captures']);
  expect(stored).toHaveLength(1);
  expect(Object.keys(stored[0]).sort()).toEqual(['id', 'text']);
  expect(stored[0].text).toBe('Read chapter 4 before Friday');
  await page.reload();
  const box = page.getByTestId('captures');
  await expect(box).toContainText('Read chapter 4 before Friday');
  await expect(page.getByText('Read chapter 4 before Friday')).toHaveCount(1); // not a task yet
  const pendingNow = async () => Number(/(\d+) more pending/.exec(await page.getByText(/more pending task/).innerText())![1]);
  const before = await pendingNow();
  await box.getByRole('button', { name: /Add “Read chapter 4/ }).click();
  await expect(box).toHaveCount(0);
  await expect.poll(pendingNow).toBe(before + 1); // it is now a real task (no deadline, so counted as pending)
  expect(await page.evaluate(async () => (await chrome.storage.local.get('kairo.captures'))['kairo.captures'])).toEqual([]);
  const menus = await ctx.serviceWorkers()[0]!.evaluate(() => new Promise<boolean>((res) => chrome.contextMenus.create({ id: 'kairo-add', title: 'x', contexts: ['selection'] }, () => res(!!chrome.runtime.lastError))));
  expect(menus).toBe(true); // creating it again fails because the extension already registered "kairo-add"
});

test('current browser question is previewed, saved and manually solved', async () => {
  const page = await ctx.newPage();
  try {
    await page.goto('chrome-extension://' + key.id + '/popup.html');
    const signIn = page.getByRole('form', { name: 'Sign in' });
    const tracker = page.getByRole('region', { name: 'DSA tracker' });
    await expect(signIn.or(tracker)).toBeVisible({ timeout: 20_000 });
    if (await signIn.isVisible()) {
      await page.getByLabel('Email').fill(email);
      await page.getByLabel('Password').fill(password);
      await signIn.getByRole('button', { name: 'Sign in' }).click();
    }
    await page.evaluate(() => {
      // Playwright opens the popup as a normal tab. Provide the active-tab result
      // the browser supplies when the user opens it from the toolbar.
      Object.defineProperty(chrome.tabs, 'query', {
        configurable: true,
        value: async () => [{ url: 'https://leetcode.com/problems/valid-parentheses/', title: 'Valid Parentheses' }],
      });
    });
    await tracker.getByRole('button', { name: 'Add current page' }).click();
    const editor = page.getByRole('dialog', { name: 'Add question' });
    await expect(editor.getByLabel('Question title')).toHaveValue('Valid Parentheses');
    await expect(editor.getByLabel('Question link')).toHaveValue('https://leetcode.com/problems/valid-parentheses/');
    await editor.getByRole('button', { name: 'Add question', exact: true }).click();
    await tracker.getByRole('button', { name: 'Mark solved: Valid Parentheses' }).click();
    await expect(tracker.getByText(/1 solved today/)).toBeVisible();
    await page.reload();
    await expect(tracker.getByRole('button', { name: 'Reopen Valid Parentheses' })).toBeVisible();
  } finally {
    await page.close();
  }
});
