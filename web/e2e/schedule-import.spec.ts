import { expect, test } from '@playwright/test';

// Needs the API dev server with a fake Gemini (started by playwright.config.ts). No real key or quota is used.
const PROJECT = 'demo-kairo';
const email = `import${Date.now()}@example.com`;
let uid = '';

async function docs(collection: string): Promise<Record<string, any>[]> {
  const r = await fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}/${collection}?pageSize=300`, { headers: { Authorization: 'Bearer owner' } });
  const j: any = await r.json();
  const val = (v: any): any => 'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'booleanValue' in v ? v.booleanValue : 'nullValue' in v ? null : v;
  return (j.documents ?? []).map((d: any) => Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, val(v)])));
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

test('import a schedule: read, review, confirm, saved once, re-import is blocked as overlap', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New here? Create an account' }).click();
  await page.getByLabel('Name').fill('Imp Orter');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('correct-horse-9');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Imp/ })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('link', { name: 'Settings' }).first().click();
  uid = (await page.getByText(/User id:/).innerText()).replace('User id: ', '').trim();

  await page.getByRole('link', { name: 'Planner' }).first().click();
  await page.getByRole('button', { name: 'Import schedule' }).click();

  // client-side validation before anything is sent
  await page.getByRole('button', { name: 'Read schedule' }).click();
  await expect(page.getByRole('alert')).toContainText('Choose a file');

  await page.getByLabel('Timetable file').setInputFiles({ name: 'timetable.png', mimeType: 'image/png', buffer: PNG });
  await page.getByRole('button', { name: 'Read schedule' }).click();

  const table = page.getByRole('table', { name: 'Classes found' });
  await expect(table.locator('tbody tr')).toHaveCount(3);                 // 4th row was unreadable
  await expect(page.getByText(/Unreadable cell.*skipped/)).toBeVisible(); // and the user is told why

  // edit one row, drop another
  await page.getByLabel('Room 3').fill('Hall 9');
  await page.getByLabel('Include Calculus').uncheck();
  await page.getByRole('button', { name: 'Add 2 classes' }).click();

  await expect.poll(async () => (await docs('timetableEntries')).length).toBe(2);
  const entries = await docs('timetableEntries');
  const courses = await docs('courses');
  expect(courses.length).toBe(1);                                         // CS101 reused for lecture + lab
  expect(courses[0].code).toBe('CS101');
  expect(entries.every((e) => e.courseId === courses[0].id)).toBe(true);
  expect(entries.map((e) => e.weekday).sort()).toEqual([1, 3]);
  expect(entries.find((e) => e.kind === 'lab')!.startMin).toBe(14 * 60);
  expect((await docs('reminders')).length).toBeGreaterThanOrEqual(2);     // class reminders planned in the same batch
  await expect(page.getByText('Intro to Computing').first()).toBeVisible();

  // importing the same file again: both CS101 rows clash with what is saved and are unticked; Calculus is new
  await page.getByRole('button', { name: 'Import schedule' }).click();
  await page.getByLabel('Timetable file').setInputFiles({ name: 'timetable.png', mimeType: 'image/png', buffer: PNG });
  await page.getByRole('button', { name: 'Read schedule' }).click();
  await expect(page.getByText(/Overlaps your existing/)).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Add 1 class' })).toBeEnabled();
  await page.getByLabel('Include Calculus').uncheck();
  await expect(page.getByRole('button', { name: /Add 0 classes/ })).toBeDisabled();
});
