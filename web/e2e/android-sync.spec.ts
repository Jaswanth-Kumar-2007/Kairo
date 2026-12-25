// Cross-platform check: uses the account created on the Android emulator run (see implementation report).
// Skipped unless KAIRO_ANDROID_EMAIL is set, so it never breaks the normal suite.
import { test, expect } from '@playwright/test';

const email = process.env.KAIRO_ANDROID_EMAIL;
const password = process.env.KAIRO_ANDROID_PASSWORD ?? '';

test.skip(!email, 'needs the Android-created account');

test('tasks created on Android appear on the web, and a web task is written for Android', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Email').fill(email!);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Good|Still up/ })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('link', { name: 'Tasks' }).first().click();
  await expect(page.getByText('Exact-test')).toBeVisible();   // created on Android, rescheduled by notification action
  await expect(page.getByText('Reboot-test')).toBeVisible();
  await page.getByRole('button', { name: 'Completed' }).click();
  await expect(page.getByText('Reminder-test')).toBeVisible(); // completed from the Android notification, app closed
  await page.getByRole('link', { name: 'Home' }).first().click();
  await page.getByLabel('Quick task title').fill('From-the-web');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('From-the-web').first()).toBeVisible();
});
