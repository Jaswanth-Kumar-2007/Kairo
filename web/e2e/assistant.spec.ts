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
