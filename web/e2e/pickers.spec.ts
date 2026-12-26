import { expect, test, type Page } from '@playwright/test';

async function signUp(page: Page, name: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'New here? Create an account' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(`pick${Date.now()}${Math.floor(Math.random() * 1e4)}@example.com`);
  await page.getByLabel('Password').fill('correct-horse-9');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: new RegExp(name.split(' ')[0]) })).toBeVisible({ timeout: 30_000 });
}

test('date and time are separate fields with their own calendar and clock (the browser pickers are missing on Linux)', async ({ page }) => {
  await signUp(page, 'Pia Picker');
  const date = page.getByLabel('Quick task deadline date', { exact: true });
  const time = page.getByLabel('Quick task deadline time', { exact: true });
  await expect(date).toBeVisible(); await expect(time).toBeVisible();

  // typing works, and a typo does not stick
  await date.fill('2031-02-30'); await date.blur();
  await expect(date).toHaveValue('');
  await date.fill('2031-03-15');
  await expect(date).toHaveValue('2031-03-15');
  await time.fill('2:30 pm'); await time.blur();
  await expect(time).toHaveValue('14:30');

  // the calendar: open, move a month, choose a day
  await page.getByRole('button', { name: 'Quick task deadline date: open calendar' }).click();
  const cal = page.getByRole('dialog', { name: 'Quick task deadline date: calendar' });
  await expect(cal).toContainText('March 2031');
  await cal.getByRole('button', { name: 'Next month' }).click();
  await expect(cal).toContainText('April 2031');
  await cal.getByRole('button', { name: '2031-04-09' }).click();
  await expect(date).toHaveValue('2031-04-09');
  await expect(cal).toHaveCount(0);                       // closes after choosing

  // the clock: hour and minute buttons
  await page.getByRole('button', { name: 'Quick task deadline time: open clock' }).click();
  await page.getByRole('button', { name: 'Quick task deadline time hour 8', exact: true }).click();
  await page.getByRole('button', { name: 'Quick task deadline time minute 45', exact: true }).click();
  await expect(time).toHaveValue('08:45');
  await page.keyboard.press('Escape');

  // choosing a date with no time yet gives 09:00
  await date.fill(''); await time.fill(''); await time.blur();
  await page.getByRole('button', { name: 'Quick task deadline date: open calendar' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Today' }).click();
  await expect(time).toHaveValue('09:00');

  // the task is saved with the chosen moment
  await page.getByLabel('Quick task title').fill('Pick-test task');
  await date.fill('2031-04-09'); await time.fill('08:45'); await time.blur();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Pick-test task').first()).toBeVisible();
});

test('Home shows Kai with a face and greeting for the time of day', async ({ page }) => {
  await signUp(page, 'Hana Home');
  const kai = page.getByTestId('home-kai');
  await expect(kai).toBeVisible();
  const hour = await page.evaluate(() => new Date().getHours());
  const part = hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 17 ? 'afternoon' : hour >= 17 && hour < 22 ? 'evening' : 'night';
  await expect(kai).toHaveAttribute('data-part', part);
  await expect(kai.getByRole('status')).not.toBeEmpty();
});

test('the test notification button sends a browser notification', async ({ page, context }) => {
  await context.grantPermissions(['notifications']);
  await page.addInitScript(() => {
    (window as unknown as { __shown: string[] }).__shown = [];
    class FakeNotification { static permission = 'granted'; static requestPermission = async () => 'granted'; constructor(t: string) { (window as unknown as { __shown: string[] }).__shown.push(t); } }
    (window as unknown as { Notification: unknown }).Notification = FakeNotification;
  });
  await signUp(page, 'Nia Notify');
  await page.getByRole('link', { name: 'Settings' }).first().click();
  await page.getByRole('button', { name: 'Send test notification' }).click();
  await expect(page.getByTestId('test-notification').getByRole('status')).toContainText('Sent from this browser');
  expect(await page.evaluate(() => (window as unknown as { __shown: string[] }).__shown)).toEqual(['Kairo test notification']);
});
