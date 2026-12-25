import { expect, test } from '@playwright/test';

// Uses the local /api with an in-memory fake of Supabase Storage (started by playwright.config.ts).
const PROJECT = 'demo-kairo';
const email = `vault${Date.now()}@example.com`;
let uid = '';

async function docs(collection: string): Promise<Record<string, any>[]> {
  const r = await fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}/${collection}?pageSize=300`, { headers: { Authorization: 'Bearer owner' } });
  const j: any = await r.json();
  const val = (v: any): any => 'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'booleanValue' in v ? v.booleanValue : 'nullValue' in v ? null
    : 'arrayValue' in v ? (v.arrayValue.values ?? []).map(val) : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, val(x)])) : v;
  return (j.documents ?? []).map((d: any) => Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, val(v)])));
}
const stored = async () => (await (await fetch('http://localhost:8787/storage/v1/object/list/kairo-files', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prefix: uid }) })).json()) as unknown[];

test('vault: note, file upload, search, open, delete (and storage is cleaned up)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New here? Create an account' }).click();
  await page.getByLabel('Name').fill('Vee Ault');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('correct-horse-9');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Vee/ })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('link', { name: 'Settings' }).first().click();
  uid = (await page.getByText(/User id:/).innerText()).replace('User id: ', '').trim();

  await page.getByRole('link', { name: 'Vault' }).first().click();
  await expect(page.getByText('Your vault is empty')).toBeVisible();

  // note
  await page.getByRole('button', { name: 'Note', exact: true }).click();
  await page.getByLabel('Title').fill('Exam tips');
  await page.getByLabel('Note', { exact: true }).fill('Start with past papers.');
  await page.getByLabel('Tags').fill('Exam, physics, exam');
  await page.getByRole('button', { name: 'Bold' }).click();                       // toolbar inserts **text**
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved')).toBeVisible();
  await page.getByRole('button', { name: '← Vault' }).click();
  await expect(page.getByTestId('vault-row')).toHaveCount(1);
  await expect.poll(async () => (await docs('vaultItems')).length).toBe(1);
  expect((await docs('vaultItems'))[0]!.tags).toEqual(['exam', 'physics']);   // lower-cased and de-duplicated

  // file: unsupported type is refused before anything is uploaded
  await page.getByRole('button', { name: 'Upload file' }).click();
  await page.getByLabel('File', { exact: true }).setInputFiles({ name: 'virus.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('MZ') });
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toContainText(/not supported|Use a PNG/);
  expect(await stored()).toHaveLength(0);

  // file: supported
  await page.getByLabel('File', { exact: true }).setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello vault') });
  await expect(page.getByLabel('Title')).toHaveValue('notes');
  await page.getByLabel('Tags').fill('reading');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('vault-row')).toHaveCount(2);
  await expect.poll(async () => (await stored()).length).toBe(1);
  await expect.poll(async () => (await docs('vaultItems')).some((d) => d.kind === 'file')).toBe(true);   // the row shows before the write lands
  const fileDoc = (await docs('vaultItems')).find((d) => d.kind === 'file')!;
  expect(fileDoc.file.path).toMatch(new RegExp(`^${uid}/[0-9a-f]{12}-notes\\.txt$`));
  expect(fileDoc.file.sizeBytes).toBe(11);

  // search + tag filter
  await page.getByLabel('Search the vault').fill('past papers');
  await expect(page.getByTestId('vault-row')).toHaveCount(1);
  await page.getByLabel('Search the vault').fill('');
  await page.getByLabel('Filter by tag').selectOption('reading');
  await expect(page.getByTestId('vault-row')).toHaveCount(1);
  await page.getByLabel('Filter by tag').selectOption('');

  // open: a signed link serves the exact bytes that were uploaded
  await page.getByTestId('vault-row').filter({ hasText: 'notes.txt' }).click();
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'Open' }).click()]);
  await popup.waitForLoadState();
  await expect(popup.locator('body')).toContainText('hello vault');
  await popup.close();

  // delete: entry tombstoned and the stored object removed
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByTestId('vault-row')).toHaveCount(1);
  await expect.poll(async () => (await stored()).length).toBe(0);
  await expect.poll(async () => (await docs('vaultItems')).find((d) => d.kind === 'file')?.deletedAt ?? null).not.toBeNull();
});

test('vault: a saved link, a YouTube video, upload progress bar and clear activity', async ({ page }) => {
  const mail = `links${Date.now()}@example.com`;
  await page.goto('/');
  await page.getByRole('button', { name: 'New here? Create an account' }).click();
  await page.getByLabel('Name').fill('Lin Ks');
  await page.getByLabel('Email').fill(mail);
  await page.getByLabel('Password').fill('correct-horse-9');
  // show / hide password
  await page.getByRole('button', { name: 'Show', exact: true }).click();
  await expect(page.getByLabel('Password')).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Hide', exact: true }).click();
  await expect(page.getByLabel('Password')).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Lin/ })).toBeVisible({ timeout: 30_000 });
  await page.getByPlaceholder(/Add a task/).fill('Read chapter 1');
  await page.getByPlaceholder(/Add a task/).press('Enter');
  await expect(page.getByText('Read chapter 1').first()).toBeVisible();
  await expect(page.getByText('Recent activity')).toHaveCount(0);          // no longer on the dashboard

  await page.getByRole('link', { name: 'Vault' }).first().click();
  await page.getByRole('button', { name: 'Link', exact: true }).click();
  await page.getByLabel('Web address').fill('not a link');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toContainText('http');
  await page.getByLabel('Web address').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await page.getByLabel('Title').fill('Lecture 1');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('vault-row')).toHaveCount(1);
  await expect(page.getByTestId('vault-row')).toContainText('Video');
  await expect(page.getByTestId('vault-row')).toContainText('#youtube');
  await page.getByRole('button', { name: /^Links \(1\)/ }).click();
  await expect(page.getByTestId('vault-row')).toHaveCount(1);
  await page.getByRole('button', { name: /^Files \(0\)/ }).click();
  await expect(page.getByTestId('vault-row')).toHaveCount(0);

  // activity lives in Settings with a Clear button
  await page.getByRole('link', { name: 'Settings' }).first().click();
  await expect(page.getByTestId('activity')).toContainText('Read chapter 1');
  await page.getByRole('button', { name: 'Clear activity' }).click();
  await expect(page.getByText('Nothing yet.')).toBeVisible();
  // the toggles are single switches, not a circle plus a box
  await expect(page.getByLabel('Reminders enabled')).toBeVisible();
  await expect(page.getByText('Online').first()).toBeVisible();            // this device shows as online
  await expect(page.getByTestId('app-web')).toContainText('Online');       // per-app status: the website is online here,
  await expect(page.getByTestId('app-android')).toContainText('Never opened'); // the others have not been opened with this account
  await expect(page.getByTestId('app-windows')).toContainText('Never opened');
  await expect(page.getByTestId('app-linux')).toContainText('Never opened');

  // export, then read the file back through the restore preview; restoring the same file adds nothing and overwrites nothing
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export my data' }).click()]);
  const path = await dl.path();
  const fs = await import('node:fs');
  const file = JSON.parse(fs.readFileSync(path, 'utf8'));
  expect(file.format).toBe('kairo-backup');
  expect(file.data.tasks.map((t: { title: string }) => t.title)).toContain('Read chapter 1');
  expect(file.data.vaultItems.some((v: { kind: string; url: string }) => v.kind === 'link' && v.url.includes('youtube.com'))).toBe(true);
  await page.getByLabel('Backup file').setInputFiles(path);
  await expect(page.getByTestId('restore-preview')).toContainText('can be restored');
  await page.getByRole('button', { name: 'Restore these items' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'already existed' })).toContainText('Restored 0 items');
  await page.getByLabel('Backup file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
  await expect(page.getByRole('alert').filter({ hasText: 'not a Kairo backup' })).toBeVisible();
});
