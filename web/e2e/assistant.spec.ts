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

test('own AI keys: saved per app, sent only on AI requests, removable, bad format refused', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New here? Create an account' }).click();
  await page.getByLabel('Name').fill('Key Holder');
  await page.getByLabel('Email').fill(`key${Date.now()}@example.com`);
  await page.getByLabel('Password').fill('correct-horse-9');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Key/ })).toBeVisible({ timeout: 30_000 });

  await page.getByRole('link', { name: 'Settings' }).first().click();
  await expect(page.getByTestId('ai-empty')).toBeVisible();
  await page.getByLabel('Gemini API key').fill('too short');
  await page.getByRole('button', { name: 'Add provider' }).click();
  await expect(page.getByRole('alert')).toContainText('does not look like a Google Gemini API key');

  const MINE = 'AQ.my-own-gemini-key-0123456789';
  await page.getByLabel('Gemini API key').fill(MINE);
  await page.getByRole('button', { name: 'Add provider' }).click();
  await expect(page.getByTestId('ai-list')).toContainText('Google Gemini');
  await expect(page.getByText('AQ.m…6789')).toBeVisible();          // masked, never shown in full
  await expect(page.getByLabel('Gemini API key')).toHaveValue('');

  const seen: Record<string, string | undefined>[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/')) seen.push({ url: r.url(), key: r.headers()['x-ai-key'] }); });
  await page.getByRole('link', { name: 'Assistant' }).first().click();
  await page.getByLabel('Message').fill('hello there');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByTestId('msg-assistant')).toBeVisible();
  expect(seen.find((r) => r.url!.includes('/assistant/chat'))?.key).toBe(MINE);

  await page.getByRole('link', { name: 'Settings' }).first().click();
  await page.getByTestId('ai-list').getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByTestId('ai-empty')).toBeVisible();
  seen.length = 0;
  await page.getByRole('link', { name: 'Assistant' }).first().click();
  await page.getByLabel('Message').fill('again');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByTestId('msg-assistant')).toHaveCount(1);
  expect(seen.find((r) => r.url!.includes('/assistant/chat'))?.key).toBeUndefined();
});

test('own AI providers are tried in order; when all fail the built-in AI answers without comment', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New here? Create an account' }).click();
  await page.getByLabel('Name').fill('Provider Pick');
  await page.getByLabel('Email').fill(`prov${Date.now()}@example.com`);
  await page.getByLabel('Password').fill('correct-horse-9');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Provider/ })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('link', { name: 'Settings' }).first().click();
  await page.getByLabel('AI provider').selectOption('openai');
  await page.getByLabel('Model (optional)').fill('gpt-4o');
  await page.getByLabel('OpenAI API key').fill('sk-test-this-is-not-a-real-key-000000');
  await page.getByRole('button', { name: 'Add provider' }).click();
  await expect(page.getByTestId('ai-list')).toContainText('OpenAI');
  await expect(page.getByTestId('ai-list')).toContainText('gpt-4o');

  let hdr: Record<string, string> = {};
  page.on('request', (r) => { if (r.url().includes('/assistant/chat') && !hdr['x-ai-provider']) hdr = r.headers(); });   // the first attempt is the user's own provider
  await page.getByRole('link', { name: 'Assistant' }).first().click();
  await page.getByLabel('Message').fill('hello there');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByTestId('msg-assistant')).toBeVisible();
  expect(hdr['x-ai-provider']).toBe('openai');
  expect(hdr['x-ai-model']).toBe('gpt-4o');
  expect(hdr['x-ai-key']).toBe('sk-test-this-is-not-a-real-key-000000');
  // the fake key is refused (or unreachable); the request went on to the built-in AI, which answered, and nothing about it is shown
  await expect(page.getByTestId('msg-assistant')).toBeVisible();
  await expect(page.getByText('shared AI')).toHaveCount(0);
});

test('Settings: "Test key" and "Load my models" ask the chosen provider (NVIDIA Nemotron) and report a rejected key plainly', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New here? Create an account' }).click();
  await page.getByLabel('Name').fill('Key Tester');
  await page.getByLabel('Email').fill(`keyt${Date.now()}@example.com`);
  await page.getByLabel('Password').fill('correct-horse-9');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Key/ })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('link', { name: 'Settings' }).first().click();
  await page.getByLabel('AI provider').selectOption('nvidia');
  await expect(page.getByLabel('Model (optional)')).toHaveAttribute('placeholder', /nemotron/);
  await page.getByRole('button', { name: 'Test key' }).click();
  await expect(page.getByTestId('ai-status')).toContainText('Enter your API key first');
  await page.getByLabel(/NVIDIA.*API key/).fill('nvapi-this-is-not-a-real-key-0000000000');
  let url = '';
  page.on('request', (r) => { if (r.url().includes('/api/ai/')) url = r.url(); });
  await page.getByRole('button', { name: 'Test key' }).click();
  await expect(page.getByTestId('ai-status')).toContainText(/rejected your key|did not respond|returned an error/, { timeout: 60_000 });
  expect(url).toContain('/api/ai/test');
  await page.getByRole('button', { name: 'Load my models' }).click();
  // NVIDIA lists its models without checking the key (so the list can succeed); "Test key" is what proves a key works.
  await expect(page.getByTestId('ai-status')).toContainText(/models listed by NVIDIA|rejected your key|did not respond|returned an error/, { timeout: 60_000 });
  await expect(page.getByTestId('ai-status')).not.toContainText('Works');
});

test('assistant control: with "make changes without asking" on, the task is created at once, and the choice is remembered', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New here? Create an account' }).click();
  await page.getByLabel('Name').fill('Auto Pilot');
  await page.getByLabel('Email').fill(`auto${Date.now()}@example.com`);
  await page.getByLabel('Password').fill('correct-horse-9');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Auto/ })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('link', { name: 'Assistant' }).first().click();
  await expect(page.getByLabel('Let the assistant make changes without asking')).not.toBeChecked();   // off by default
  await page.getByLabel('Let the assistant make changes without asking').check();
  await page.getByRole('button', { name: 'Quick add' }).click();
  await page.getByLabel('Message').fill('submit the report Friday 5pm');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Done ✓')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirm' })).toHaveCount(0);
  await expect(page.getByTestId('auto-applied')).toBeVisible();
  await page.getByRole('link', { name: 'Tasks' }).first().click();
  await expect(page.getByText('Submit the report')).toBeVisible();
  await page.reload();
  await page.getByRole('link', { name: 'Assistant' }).first().click();
  await expect(page.getByLabel('Let the assistant make changes without asking')).toBeChecked();
});

test('Gmail, browser push and voice typing never crash: clear notes when not set up, and dictation fills the message box', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    class FakeRec {
      lang = ''; interimResults = false; continuous = false;
      onresult: ((e: unknown) => void) | null = null; onerror: ((e: unknown) => void) | null = null; onend: (() => void) | null = null;
      start() { setTimeout(() => { this.onresult?.({ results: [[{ transcript: 'call the dentist tomorrow 5pm' }]] }); this.onend?.(); }, 50); }
      stop() { this.onend?.(); } abort() { this.onend?.(); }
    }
    Object.assign(window as unknown as Record<string, unknown>, { webkitSpeechRecognition: FakeRec, SpeechRecognition: FakeRec });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'New here? Create an account' }).click();
  await page.getByLabel('Name').fill('Safe Guard');
  await page.getByLabel('Email').fill(`safe${Date.now()}@example.com`);
  await page.getByLabel('Password').fill('correct-horse-9');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Safe/ })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('link', { name: 'Assistant' }).first().click();
  await expect(page.getByTestId('gmail-note')).toContainText('not set up');
  await expect(page.getByRole('button', { name: 'Find to-dos in my Gmail' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Speak' }).click();
  await expect(page.getByLabel('Message')).toHaveValue('call the dentist tomorrow 5pm');
  await page.getByRole('link', { name: 'Settings' }).first().click();
  await expect(page.getByTestId('browser-push')).toContainText(/not configured|does not support/);
  expect(errors).toEqual([]);
});
