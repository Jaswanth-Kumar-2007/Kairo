import { expect, test } from '@playwright/test';

test('a manually added question updates the heatmap when solved and reopens cleanly', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New here? Create an account' }).click();
  await page.getByLabel('Name').fill('DSA Tester');
  await page.getByLabel('Email').fill('dsa-' + Date.now() + '@example.com');
  await page.getByLabel('Password').fill('local-test-password');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /DSA/ })).toBeVisible({ timeout: 30_000 });
  await page.goto('/dsa');
  await expect(page.getByText('Add your first question')).toBeVisible();
  await page.getByRole('button', { name: 'Add question', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Add question' });
  await editor.getByLabel('Question title').fill('Two Sum');
  await editor.getByLabel('Question link').fill('https://leetcode.com/problems/two-sum/');
  await editor.getByLabel('Difficulty').selectOption('Easy');
  await editor.getByLabel('Topics').fill('Arrays, Hash map');
  await editor.getByLabel('Notes').fill('Check the complement.');
  await editor.getByRole('button', { name: 'Add question', exact: true }).click();

  const link = page.getByRole('link', { name: /Two Sum/ });
  await expect(link).toHaveAttribute('href', 'https://leetcode.com/problems/two-sum/');
  await expect(page.getByText('LeetCode', { exact: true })).toBeVisible();
  await expect(page.getByText('0 solved of 1 question')).toBeVisible();
  await page.getByRole('button', { name: 'Mark solved: Two Sum' }).click();
  const activityDay = page.getByRole('button', { name: /· 1 solve$/ });
  await expect(activityDay).toBeVisible();
  await activityDay.click();
  await expect(page.locator('.dsa-day')).toContainText('Two Sum');

  await page.reload();
  await expect(page.getByText('1 solved of 1 question')).toBeVisible();
  await page.getByLabel('Difficulty filter').selectOption('Hard');
  await expect(page.getByText('No matching questions.')).toBeVisible();
  await page.getByLabel('Difficulty filter').selectOption('Easy');
  await page.getByRole('button', { name: 'Reopen Two Sum' }).click();
  await expect(activityDay).toHaveCount(0);
  await expect(page.getByText('0 solved of 1 question')).toBeVisible();
});
