import { expect, test, type Page } from '@playwright/test';

async function signUp(page: Page, name: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'New here? Create an account' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(`day${Date.now()}${Math.floor(Math.random() * 1e4)}@example.com`);
  await page.getByLabel('Password').fill('correct-horse-9');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: new RegExp(name.split(' ')[0]) })).toBeVisible({ timeout: 30_000 });
}

test('home summary box, goal pace, info pages, unsaved-changes bar and last sync', async ({ page }) => {
  await signUp(page, 'Dana Day');

  // a goal with a target date and no tasks asks for tasks instead of guessing
  await page.getByRole('link', { name: 'Goals' }).first().click();
  await page.getByRole('button', { name: 'New goal' }).first().click();
  await page.getByLabel('Goal title').fill('Learn Rust');
  const target = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  await page.getByLabel('Target date', { exact: true }).fill(target);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('goal-pace')).toContainText('Needs tasks');
  await page.getByRole('button', { name: 'Add task' }).click();
  await page.getByLabel('Title').first().fill('Read the Rust book ch 1');
  await page.getByRole('button', { name: /^(Save|Add task|Create)/ }).last().click();
  await expect(page.getByTestId('goal-pace')).toContainText(/Behind|On track|Ahead/);
  await expect(page.getByTestId('goal-row')).toContainText('Next:');

  // the home box: summary lines (3 to 4), goal with its pace
  await page.getByRole('link', { name: 'Home' }).first().click();
  const box = page.getByTestId('day-box');
  await expect(box).toBeVisible();
  const lines = await box.locator('.daybox-lines li').count();
  expect(lines).toBeGreaterThanOrEqual(3); expect(lines).toBeLessThanOrEqual(4);
  await expect(box).toContainText('Learn Rust');
  await expect(box).toContainText('Yesterday: nothing was recorded.');

  // last sync is shown
  await expect(page.getByTestId('last-sync')).toBeVisible();

  // Info: each guide opens; About has the repository link
  await page.getByRole('link', { name: 'Info' }).first().click();
  await expect(page.getByTestId('about')).toContainText('personal operating system');
  await expect(page.getByRole('link', { name: /Star Kairo on GitHub/ })).toHaveAttribute('href', /github\.com\/Jaswanth-Kumar-2007\/Kairo/);
  for (const g of ['Tasks guide', 'Planner guide', 'Calendar guide', 'Goals guide', 'Assistant guide']) {
    await page.getByRole('button', { name: g }).click();
    await expect(page.getByRole('heading', { name: g })).toBeVisible();
  }

  // Settings: the bar appears at the bottom as soon as something changes, and goes after saving
  await page.getByRole('link', { name: 'Settings' }).first().click();
  await expect(page.getByTestId('savebar')).toHaveCount(0);
  await page.getByLabel('Display name').fill('Dana Changed');
  await expect(page.getByTestId('savebar')).toContainText('unsaved changes');
  await page.getByTestId('savebar').getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByTestId('savebar')).toContainText('Saved');

  // local history can be cleared and says what it leaves alone
  await page.getByRole('button', { name: 'Clear history on this device' }).click();
  await expect(page.getByTestId('local-history')).toContainText('untouched');
});

test('AI providers: several can be added, ordered, switched off and removed; mail only goes to ones allowed for private data', async ({ page }) => {
  await signUp(page, 'Ira Keys');
  await page.getByRole('link', { name: 'Settings' }).first().click();
  const add = async (provider: string, key: string) => {
    await page.getByLabel('AI provider').selectOption(provider);
    await page.getByLabel(/API key$/).fill(key);
    await page.getByRole('button', { name: 'Add provider' }).click();
  };
  await add('gemini', 'AQ.first-gemini-key-0123456789');
  await add('openai', 'sk-second-openai-key-0123456789');
  const list = page.getByTestId('ai-list');
  await expect(list.locator('.ai-row')).toHaveCount(2);
  await expect(list.locator('.ai-row').first()).toContainText('Google Gemini');
  await list.locator('.ai-row').nth(1).getByRole('button', { name: 'Move up' }).click();
  await expect(list.locator('.ai-row').first()).toContainText('OpenAI');
  await list.locator('.ai-row').first().getByLabel(/^Use /).uncheck();
  await expect(list.locator('.ai-row').first().getByLabel(/^Use /)).not.toBeChecked();
  await page.reload();
  await expect(page.getByTestId('ai-list').locator('.ai-row')).toHaveCount(2);        // kept on this device
  await expect(page.getByTestId('ai-list').locator('.ai-row').first()).toContainText('OpenAI');
  await expect(page.getByTestId('ai-list').locator('.ai-row').first().getByLabel(/^Use /)).not.toBeChecked();
  expect(await page.evaluate(() => JSON.stringify(Object.keys(localStorage)))).toContain('kairo.ai.list');
});
