import { expect, test } from '@playwright/test';

// Uses the local /api with a fake Gemini (started by playwright.config.ts): proves the wiring, auth and confirm-before-apply rule.
const email = `brain${Date.now()}@example.com`;

test('assistant: answers, proposes a task, and changes nothing until confirmed', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New here? Create an account' }).click();
  await page.getByLabel('Name').fill('Bri Ain');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('correct-horse-9');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Bri/ })).toBeVisible({ timeout: 30_000 });

  await page.getByRole('link', { name: 'Assistant' }).first().click();
  await page.getByLabel('Message').fill('what is due this week?');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByTestId('msg-assistant')).toContainText('You asked: what is due this week?');

  await page.getByRole('button', { name: 'Quick add' }).click();
  await page.getByLabel('Message').fill('submit the report Friday 5pm');
  await page.getByRole('button', { name: 'Send' }).click();
  const proposal = page.getByTestId('proposal');
  await expect(proposal).toContainText('Submit the report');

  // nothing was created yet
  await page.getByRole('link', { name: 'Tasks' }).first().click();
  await expect(page.getByText('Submit the report')).toHaveCount(0);

  await page.getByRole('link', { name: 'Assistant' }).first().click();
  await expect(page.getByTestId('proposal')).toHaveCount(0);   // chat is per visit; ask again and confirm
  await page.getByRole('button', { name: 'Quick add' }).click();
  await page.getByLabel('Message').fill('submit the report Friday 5pm');
  await page.getByRole('button', { name: 'Send' }).click();
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('Done ✓')).toBeVisible();

  await page.getByRole('link', { name: 'Tasks' }).first().click();
  await expect(page.getByText('Submit the report')).toBeVisible();
});

test('own Gemini key: saved per app, sent only on AI requests, removable, bad format refused', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New here? Create an account' }).click();
  await page.getByLabel('Name').fill('Key Holder');
  await page.getByLabel('Email').fill(`key${Date.now()}@example.com`);
  await page.getByLabel('Password').fill('correct-horse-9');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Key/ })).toBeVisible({ timeout: 30_000 });

  await page.getByRole('link', { name: 'Settings' }).first().click();
  await expect(page.getByText('Kairo’s shared Gemini key')).toBeVisible();
  await page.getByLabel('Gemini API key').fill('too short');
  await page.getByRole('button', { name: 'Save key' }).click();
  await expect(page.getByRole('alert')).toContainText('does not look like a Gemini API key');

  const MINE = 'AQ.my-own-gemini-key-0123456789';
  await page.getByLabel('Gemini API key').fill(MINE);
  await page.getByRole('button', { name: 'Save key' }).click();
  await expect(page.getByText('your own Gemini key')).toBeVisible();
  await expect(page.getByText('AQ.m…6789')).toBeVisible();          // masked, never shown in full
  await expect(page.getByLabel('Gemini API key')).toHaveValue('');

  const seen: Record<string, string | undefined>[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/')) seen.push({ url: r.url(), key: r.headers()['x-gemini-key'] }); });
  await page.getByRole('link', { name: 'Assistant' }).first().click();
  await page.getByLabel('Message').fill('hello there');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByTestId('msg-assistant')).toBeVisible();
  expect(seen.find((r) => r.url!.includes('/assistant/chat'))?.key).toBe(MINE);

  await page.getByRole('link', { name: 'Settings' }).first().click();
  await page.getByRole('button', { name: 'Remove key' }).click();
  await expect(page.getByText('Kairo’s shared Gemini key')).toBeVisible();
  seen.length = 0;
  await page.getByRole('link', { name: 'Assistant' }).first().click();
  await page.getByLabel('Message').fill('again');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByTestId('msg-assistant')).toHaveCount(1);
  expect(seen.find((r) => r.url!.includes('/assistant/chat'))?.key).toBeUndefined();
});
