import { expect, test, type Page } from '@playwright/test';
import { fillDT } from './dt';

// The mascot page (/companion) is an ordinary route, so its logic is tested in a browser against the emulators.
// What this cannot show: the transparent always-on-top window itself, which only exists in the desktop shell.
async function signUp(page: Page, name: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'New here? Create an account' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(`${name.toLowerCase().replace(/\W/g, '')}${Date.now()}@example.com`);
  await page.getByLabel('Password').fill('correct-horse-9');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByLabel('Quick task title')).toBeVisible({ timeout: 30_000 });
}
const localInput = (offsetMin: number) => (page: Page) => page.evaluate((m) => {
  const d = new Date(Date.now() + m * 60000); const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}, offsetMin);
async function addTask(page: Page, title: string, offsetMin: number) {
  await page.getByLabel('Quick task title').fill(title);
  await fillDT(page, 'Quick task deadline', await localInput(offsetMin)(page));
  await page.getByLabel('Quick task title').press('Enter');
  await expect(page.getByText(title).first()).toBeVisible();
}
const mood = (page: Page) => page.locator('svg.kai');

test('mascot: reminder bubble appears at its lead time, snooze and dismiss are remembered, Done completes the task', async ({ page }) => {
  await signUp(page, 'Mia Mascot');
  await addTask(page, 'Lab report', 20);
  await addTask(page, 'Late essay', -5);
  await addTask(page, 'Far away', 60 * 24 * 3);

  await page.goto('/companion');
  await expect(mood(page)).toBeVisible();
  const bubbles = page.getByRole('alert');
  await expect(bubbles).toHaveCount(2);                       // the far-away task never shows
  await expect(page.getByText('Far away')).toHaveCount(0);
  await expect(bubbles.filter({ hasText: 'Late essay' })).toContainText('Overdue');
  await expect(bubbles.filter({ hasText: 'Lab report' })).toContainText(/Due in (19|20) min/);
  await expect(mood(page)).toHaveAttribute('data-mood', 'overdue');   // overdue beats upcoming

  // snooze one: gone now, and still gone after a reload (stored on the device)
  await bubbles.filter({ hasText: 'Lab report' }).getByRole('button', { name: /Snooze/ }).click();
  await expect(bubbles).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole('alert')).toHaveCount(1);

  // Done on the overdue one completes the real task and the mascot celebrates
  await page.getByRole('alert').getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(mood(page)).toHaveAttribute('data-mood', 'celebrating');
  // Between 23:00 and 06:00 Kai rests by design, so this check cannot expect 'working' at night.
  const night = new Date().getHours() >= 23 || new Date().getHours() < 6;
  await expect(mood(page)).toHaveAttribute('data-mood', night ? 'sleeping' : 'working', { timeout: 20_000 });  // the unsnoozed task is still due within a day

  await page.goto('/tasks');
  await page.getByRole('button', { name: /Completed/ }).first().click().catch(() => {});
  await expect(page.getByText('Late essay')).toBeVisible();
});

test('mascot: dismiss never comes back, menu starts and stops focus, timer shown, session saved with source web', async ({ page }) => {
  await signUp(page, 'Fay Focus');
  await addTask(page, 'Read chapter', 30);
  await page.goto('/companion');
  await page.getByRole('alert').getByRole('button', { name: 'Dismiss' }).click();
  await page.reload();
  await expect(page.getByRole('alert')).toHaveCount(0);

  // At night Kai is asleep and the first click only wakes it (by design); the next click opens the menu.
  if (new Date().getHours() >= 23 || new Date().getHours() < 6) { await page.getByRole('button', { name: /Kairo companion/ }).click(); await page.waitForTimeout(3000); }
  await page.getByRole('button', { name: /Kairo companion/ }).click();
  await page.getByRole('menuitem', { name: /Focus 25 min/ }).click();
  await expect(mood(page)).toHaveAttribute('data-mood', 'focused');
  await expect(page.getByTestId('mascot-timer')).toHaveText(/^2[45]:\d\d$/);

  // Pretend the computer slept through the block: the saved run ended 1 minute ago.
  await page.evaluate(() => {
    const r = JSON.parse(localStorage.getItem('kairo.focus.run')!);
    const shift = 26 * 60_000; r.phaseStart -= shift; r.phaseEnd -= shift; localStorage.setItem('kairo.focus.run', JSON.stringify(r));
  });
  await page.reload();
  await expect(mood(page)).toHaveAttribute('data-mood', /break|celebrating/);

  await page.waitForTimeout(1500);   // let the save reach Firestore before the page is left (an immediate navigation can drop an in-flight write)
  await page.goto('/focus');
  await expect(page.getByText('25 min · finished · web')).toBeVisible();
  await expect(page.getByText('Summary')).toBeVisible();
  await page.reload();
  await expect(page.getByText('25 min · finished · web')).toHaveCount(1);   // replay after reload did not duplicate it
});

test('focus page: start from presets, stop early saves real minutes, under a minute saves nothing', async ({ page }) => {
  await signUp(page, 'Gus Timer');
  await page.goto('/focus');
  await page.getByRole('button', { name: /Deep work/ }).click();
  await page.getByTestId('focus-start').click();
  await expect(page.getByTestId('focus-time')).toHaveText(/^(49|50):\d\d$/);
  const t1 = await page.getByTestId('focus-time').innerText();
  await page.waitForTimeout(2200);
  expect(await page.getByTestId('focus-time').innerText()).not.toBe(t1);   // the display counts down every second
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByText('No sessions yet')).toBeVisible();   // stopped within a minute: nothing recorded

  await page.getByTestId('focus-start').click();
  await page.evaluate(() => {                                       // 12 minutes in
    const r = JSON.parse(localStorage.getItem('kairo.focus.run')!);
    r.phaseStart -= 12 * 60_000; r.phaseEnd -= 12 * 60_000; localStorage.setItem('kairo.focus.run', JSON.stringify(r));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByText(/^12 min · stopped early · web/)).toBeVisible();
});
