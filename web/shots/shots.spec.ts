import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';

// Generates docs/images/*.png from LOCAL emulators and invented data. Run: npm run shots -w @kairo/web (inside the emulators).
const OUT = resolve(process.cwd(), '../docs/images');
const email = `shots${Date.now()}@example.com`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const at = (days: number, h: number, m = 0) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(h, m, 0, 0); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

async function newTask(page: Page, title: string, days: number, h: number, priority?: string) {
  await page.getByRole('button', { name: 'New task' }).first().click();
  await page.getByLabel('Title', { exact: true }).fill(title);
  await page.getByLabel('Deadline').fill(at(days, h));
  if (priority) await page.getByLabel('Priority', { exact: true }).selectOption(priority);
  await page.getByRole('button', { name: 'Create task' }).click();
  await expect(page.getByText(title).first()).toBeVisible();
}
const shot = (page: Page, name: string) => page.screenshot({ path: `${OUT}/${name}.png`, animations: 'disabled' });

test('capture README screenshots', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 820 }, timezoneId: 'Asia/Kolkata', deviceScaleFactor: 1 });
  const page = await ctx.newPage();

  await page.goto('/');
  await shot(page, 'sign-in');
  await page.getByRole('button', { name: 'New here? Create an account' }).click();
  await page.getByLabel('Name').fill('Asha Rao');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('correct-horse-9');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Asha/ })).toBeVisible({ timeout: 30_000 });

  // schedule (fake Gemini returns three invented classes)
  await page.getByRole('link', { name: 'Planner' }).first().click();
  await page.getByRole('button', { name: 'Import schedule' }).click();
  await page.getByLabel('Timetable file').setInputFiles({ name: 'timetable.png', mimeType: 'image/png', buffer: PNG });
  await page.getByRole('button', { name: 'Read schedule' }).click();
  await expect(page.getByRole('table', { name: 'Classes found' })).toBeVisible();
  await shot(page, 'import-review');
  await page.getByRole('button', { name: /Add \d+ classes/ }).click();

  // tasks
  await page.getByRole('link', { name: 'Tasks' }).first().click();
  await newTask(page, 'Physics lab report', 1, 9, 'high');
  await newTask(page, 'Submit scholarship form', 0, 23, 'urgent');
  await newTask(page, 'Revise calculus chapter 4', 3, 18);
  await newTask(page, 'Email Prof Rao about the quiz', 2, 16);
  await newTask(page, 'Buy a birthday gift', -1, 18);

  // goal
  await page.getByRole('link', { name: 'Goals' }).first().click();
  await page.getByRole('button', { name: 'New goal' }).first().click();
  await page.getByLabel('Goal title').fill('Get into GSoC');
  await page.getByLabel('Manual progress').fill('35');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'New goal' }).first().click();
  await page.getByLabel('Goal title').fill('Finish semester with 8.5 CGPA');
  await page.getByLabel('Manual progress').fill('60');
  await page.getByRole('button', { name: 'Save' }).click();

  // grades: a semester and course with credits, a few scores and a final grade (invented)
  await page.getByRole('link', { name: 'Planner' }).first().click();
  await page.getByRole('button', { name: 'Courses' }).click();
  await page.getByRole('button', { name: 'Semester' }).click();
  await page.getByLabel('Semester name').fill('Semester 3');
  await page.getByLabel('Semester start').fill('2026-08-01');
  await page.getByLabel('Semester end').fill('2026-12-20');
  await page.getByRole('button', { name: 'Save' }).click();
  for (const [code, name, cr] of [['CS201', 'Data Structures', '4'], ['PH101', 'Physics', '3']]) {
    await page.getByRole('button', { name: 'Course', exact: true }).click();
    await page.getByLabel('Course code').fill(code!);
    await page.getByLabel('Course name').fill(name!);
    await page.getByLabel('Credits').fill(cr!);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByTestId('course-row').filter({ hasText: name! })).toBeVisible();
  }
  await page.getByRole('link', { name: 'Grades' }).first().click();
  const ds = page.getByTestId('course-grade').filter({ hasText: 'Data Structures' });
  await ds.getByRole('button', { name: /Scores/ }).click();
  for (const [t, w, sc, mx] of [['Quiz 1', '10', '18', '20'], ['Midterm', '30', '64', '80'], ['Assignment 1', '10', '9', '10']]) {
    await ds.getByLabel('Item').fill(t!); await ds.getByLabel('Weight (%)').fill(w!); await ds.getByLabel('Score', { exact: true }).fill(sc!); await ds.getByLabel('Out of').fill(mx!);
    await ds.getByRole('button', { name: 'Add' }).click();
    await expect(ds.getByRole('cell', { name: t!, exact: true })).toBeVisible();
  }
  await ds.getByLabel('I want to finish with (%)').fill('85');
  await ds.getByLabel('Final grade for Data Structures').selectOption('A-');
  await page.getByTestId('course-grade').filter({ hasText: 'Physics' }).getByLabel('Final grade for Physics').selectOption('B');
  await page.getByLabel('Target GPA').fill('8.5');
  await page.getByLabel('Credits next term').fill('20');
  await page.waitForTimeout(400);
  await shot(page, 'grades');

  // vault note
  await page.getByRole('link', { name: 'Vault' }).first().click();
  await page.getByRole('button', { name: 'Note', exact: true }).click();
  await page.getByLabel('Title').fill('Exam tips');
  await page.getByLabel('Note', { exact: true }).fill('Start with past papers, then sleep before the exam.');
  await page.getByLabel('Tags').fill('exam, physics');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('vault-row')).toHaveCount(1);

  for (const [link, name] of [['Home', 'dashboard'], ['Tasks', 'tasks'], ['Planner', 'planner'], ['Goals', 'goals'], ['Vault', 'vault'], ['Focus', 'focus'], ['Settings', 'settings']] as const) {
    await page.getByRole('link', { name: link, exact: true }).first().click();
    await page.waitForTimeout(500);
    await shot(page, name);
  }

  // assistant (fake Gemini: deterministic, so the picture shows the flow, not model quality)
  await page.getByRole('link', { name: 'Assistant' }).first().click();
  await page.getByRole('button', { name: 'Quick add' }).click();
  await page.getByLabel('Message').fill('submit the report Friday 5pm');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByTestId('proposal')).toBeVisible();
  await shot(page, 'assistant');

  // dark + mobile
  await page.getByRole('link', { name: 'Home', exact: true }).first().click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(400);
  await shot(page, 'dashboard-dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 390, height: 800 });
  await page.waitForTimeout(400);
  await shot(page, 'dashboard-mobile');
  await page.getByRole('link', { name: 'Focus' }).first().click();
  await page.waitForTimeout(400);
  await shot(page, 'focus-mobile');
  await ctx.close();
});
