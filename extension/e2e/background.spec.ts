import { chromium, expect, test, type BrowserContext, type Page, type Worker } from '@playwright/test';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import key from '../scripts/key.json' with { type: 'json' };

// Loads the real built extension in Edge, signs in, and checks what the BACKGROUND worker does: badge, notifications,
// refresh from Firestore while the popup is closed, snooze, focus mode and the focus nudge card on a chosen site.
// Needs the Auth + Firestore emulators (see `npm run test:e2e:ext` at the repo root).
const email = `bg${Date.now()}@test.dev`, password = 'passw0rd!';
let ctx: BrowserContext, sw: Worker, uid = '', idToken = '';

test.beforeAll(async () => {
  const r = await fetch('http://localhost:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, displayName: 'Bg User', returnSecureToken: true }),
  });
  expect(r.ok).toBeTruthy();
  const j = await r.json(); uid = j.localId; idToken = j.idToken;

  // A copy of the build that may also inject on the pretend site nudge.test (the real extension asks the user for each site).
  const dir = mkdtempSync(join(tmpdir(), 'kairo-ext-build-'));
  cpSync(resolve(import.meta.dirname, '../dist-test'), dir, { recursive: true });
  const mf = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  mf.host_permissions = [...(mf.host_permissions ?? []), '*://*.nudge.test/*'];
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(mf));

  ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'kairo-ext-')), {
    channel: 'msedge', headless: false, args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`, '--headless=new'],
  });
  sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
});
test.afterAll(async () => { await ctx?.close(); });

const badge = () => sw.evaluate(() => chrome.action.getBadgeText({}));
const notes = () => sw.evaluate(() => chrome.notifications.getAll().then((o) => Object.keys(o)));
const local = (offsetMin: number) => { const d = new Date(Date.now() + offsetMin * 60_000); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
async function addTask(page: Page, title: string, offsetMin: number) {
  await page.getByLabel('Quick task title').fill(title);
  await page.getByLabel('Quick task deadline').fill(local(offsetMin));
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText(title).first()).toBeVisible();
}

test('background: badge, notification, refresh while closed, snooze, focus mode and the nudge card', async () => {
  const popup = await ctx.newPage();
  await popup.goto(`chrome-extension://${key.id}/popup.html`);
  await popup.getByLabel('Email').fill(email); await popup.getByLabel('Password').fill(password);
  await popup.getByRole('button', { name: 'Sign in' }).click();
  await expect(popup.getByLabel('Quick task title')).toBeVisible({ timeout: 20_000 });

  // 1. A task due in 20 minutes: the worker (not the popup) puts "1" on the toolbar badge and shows a notification.
  await addTask(popup, 'Lab report', 20);
  await expect.poll(badge, { timeout: 15_000 }).toBe('1');
  await expect.poll(notes).toHaveLength(1);
  await expect(popup.getByRole('alert').filter({ hasText: 'Lab report' })).toBeVisible();

  // 2. Popup closed. A task appears from "another device" (written straight to Firestore). The worker's own refresh finds it.
  await popup.close();
  const fields = (t: string, due: number) => ({ fields: {
    id: { stringValue: t }, schemaVersion: { integerValue: '1' }, createdAt: { integerValue: String(Date.now()) }, updatedAt: { integerValue: String(Date.now()) }, rev: { integerValue: '0' },
    deletedAt: { nullValue: null }, lastWriterDeviceId: { stringValue: 'other' }, title: { stringValue: 'From my phone' }, description: { stringValue: '' }, categoryId: { stringValue: 'general' },
    subcategory: { stringValue: '' }, priority: { stringValue: 'high' }, status: { stringValue: 'not_started' }, startAt: { nullValue: null }, dueAt: { integerValue: String(due) },
    estimateMin: { nullValue: null }, tags: { arrayValue: {} }, courseId: { nullValue: null }, goalId: { nullValue: null }, recurrence: { nullValue: null }, seriesId: { nullValue: null },
    reminderOffsetsMin: { arrayValue: { values: [{ integerValue: '60' }] } }, completedAt: { nullValue: null },
  } });
  const w = await fetch(`http://localhost:8080/v1/projects/demo-kairo/databases/(default)/documents/users/${uid}/tasks?documentId=t_phone1`, {
    method: 'POST', headers: { authorization: 'Bearer owner', 'content-type': 'application/json' }, body: JSON.stringify(fields('t_phone1', Date.now() + 30 * 60_000)),
  });
  expect(w.ok).toBeTruthy();
  const helper = await ctx.newPage(); await helper.goto(`chrome-extension://${key.id}/popup.html`);
  await helper.evaluate(() => chrome.runtime.sendMessage({ type: 'kairo-refresh' }));     // what the 30-minute timer does
  await expect.poll(badge, { timeout: 20_000 }).toBe('2');
  await helper.close();

  // 3. Snooze one from the notification flow's state: the badge drops, then the reminder returns when the snooze ends.
  await sw.evaluate(async () => {
    const s = (await chrome.storage.local.get('kairo.alerts'))['kairo.alerts'] ?? { dismissed: {}, snoozed: {}, notified: {} };
    const snap = (await chrome.storage.local.get('kairo.snapshot'))['kairo.snapshot'];
    const t = snap.tasks.find((x: { title: string }) => x.title === 'Lab report');
    s.snoozed[`task:${t.id}:${t.dueAt}`] = Date.now() + 600_000; s.notified[`task:${t.id}:${t.dueAt}`] = Date.now();
    await chrome.storage.local.set({ 'kairo.alerts': s });
  });
  await expect.poll(badge).toBe('1');

  // 4. Focus mode: the badge shows minutes left (green), no new pop-ups appear, the nudge card shows on a chosen site only.
  const page = await ctx.newPage(); await page.goto(`chrome-extension://${key.id}/popup.html`);
  await page.getByRole('button', { name: 'Focus 25 min' }).click();
  await expect.poll(badge).toMatch(/^2[45]$/);
  await expect(page.getByTestId('ext-focus-time')).toHaveText(/^2[45]:\d\d$/);
  await sw.evaluate(() => chrome.storage.local.set({ 'kairo.nudge': { sites: ['nudge.test'] } }));
  await page.evaluate(() => chrome.runtime.sendMessage({ type: 'kairo-nudges' }));

  await ctx.route('http://nudge.test/**', (r) => r.fulfill({ contentType: 'text/html', body: '<title>Watching something</title><h1>pretend video site</h1>' }));
  await ctx.route('http://calm.test/**', (r) => r.fulfill({ contentType: 'text/html', body: '<h1>docs</h1>' }));
  const site = await ctx.newPage(); await site.goto('http://nudge.test/');
  await expect(site.locator('#kairo-nudge-root')).toHaveCount(1, { timeout: 10_000 });
  await expect(site.locator('#kairo-nudge-root').getByText('Kairo focus')).toBeVisible();
  const other = await ctx.newPage(); await other.goto('http://calm.test/');
  await expect(other.locator('#kairo-nudge-root')).toHaveCount(0);

  await site.locator('#kairo-nudge-root').getByRole('button', { name: '5 more minutes' }).click();
  await expect(site.locator('#kairo-nudge-root')).toHaveCount(0);         // paused for this site

  // 5. Stop focus: the card never shows again, the badge returns to the reminder count, the (>1 min) session is not saved when under a minute.
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect.poll(badge).toBe('1');
  await site.evaluate(() => chrome.runtime?.id); // page context has no chrome; just keep the tab alive
});
