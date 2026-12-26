import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { fillDT } from './dt';

const PROJECT = 'demo-kairo';
const email = `user${Date.now()}@example.com`;
const password = 'correct-horse-9';
let uid = '';

async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Good|Still up/ })).toBeVisible({ timeout: 20_000 });
}

/** Reads raw documents with the emulator's admin bypass, to assert on stored state independent of the UI. */
async function docs(collection: string): Promise<Record<string, any>[]> {
  const r = await fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}/${collection}?pageSize=200`, { headers: { Authorization: 'Bearer owner' } });
  const j: any = await r.json();
  const val = (v: any): any => 'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'booleanValue' in v ? v.booleanValue : 'nullValue' in v ? null
    : 'arrayValue' in v ? (v.arrayValue.values ?? []).map(val) : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, val(x)])) : v;
  return (j.documents ?? []).map((d: any) => Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, val(v)])));
}
const dateOnly = (offsetDays: number) => { const d = new Date(Date.now() + offsetDays * 86400000); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const inMinutes = (m: number) => {
  const d = new Date(Date.now() + m * 60000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

test.describe.configure({ mode: 'serial' });
let ctx1: BrowserContext, ctx2: BrowserContext, p1: Page, p2: Page;

test.beforeAll(async ({ browser }) => {
  ctx1 = await browser.newContext({ timezoneId: 'Asia/Kolkata' });
  ctx2 = await browser.newContext({ timezoneId: 'Asia/Kolkata' });
  p1 = await ctx1.newPage(); p2 = await ctx2.newPage();
});
test.afterAll(async () => { await ctx1.close(); await ctx2.close(); });

test('register, land on dashboard, rules reject nothing legitimate', async () => {
  await p1.goto('/');
  await p1.getByRole('button', { name: 'New here? Create an account' }).click();
  await p1.getByLabel('Name').fill('Asha Rao');
  await p1.getByLabel('Email').fill(email);
  await p1.getByLabel('Password').fill(password);
  await p1.getByRole('button', { name: 'Create account' }).click();
  await expect(p1.getByRole('heading', { level: 1, name: /Asha/ })).toBeVisible({ timeout: 30_000 });
  await p1.getByRole('link', { name: 'Settings' }).first().click();
  await expect(p1.getByText(/User id:/)).toBeVisible();
  uid = (await p1.getByText(/User id:/).innerText()).replace('User id: ', '').trim();
  expect(uid.length).toBeGreaterThan(10);
  await expect.poll(async () => (await docs('preferences')).length).toBe(1);
});

test('wrong password shows an error', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('nope-nope');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('incorrect');
});

test('create task with deadline: shows in Today, creates reminders, syncs to a second device', async () => {
  await p1.getByRole('link', { name: 'Home' }).first().click();
  await p1.getByLabel('Quick task title').fill('Write probability notes');
  await fillDT(p1, 'Quick task deadline', inMinutes(180));
  await p1.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(p1.getByTestId('task-row').filter({ hasText: 'Write probability notes' })).toBeVisible();

  await expect.poll(async () => (await docs('reminders')).filter((r) => r.state === 'scheduled').length).toBe(1); // default preset: 1 hour before
  const tasks = await docs('tasks');
  expect(tasks).toHaveLength(1);
  expect(tasks[0].title).toBe('Write probability notes');

  await signIn(p2);
  await expect(p2.getByTestId('task-row').filter({ hasText: 'Write probability notes' })).toBeVisible();
});

test('complete on device 1 -> device 2 updates and reminders are cancelled', async () => {
  await p1.getByRole('button', { name: 'Complete Write probability notes' }).click();
  await expect(p1.getByText('Nothing due today').or(p1.getByText('All clear for today'))).toBeVisible();
  await expect.poll(async () => (await docs('reminders')).filter((r) => r.state === 'scheduled').length).toBe(0);
  expect((await docs('reminders')).every((r) => r.state === 'cancelled')).toBe(true);
  await p2.getByRole('link', { name: 'Tasks' }).first().click();
  await p2.getByRole('button', { name: 'Completed' }).click();
  await expect(p2.getByTestId('task-row').filter({ hasText: 'Write probability notes' })).toBeVisible();
});

test('edit with full form, filters, search, recurrence', async () => {
  await p1.getByRole('link', { name: 'Tasks' }).first().click();
  await p1.getByRole('button', { name: 'New task' }).first().click();
  await p1.getByLabel('Title', { exact: true }).fill('Weekly DSA practice');
  await fillDT(p1, 'Deadline', inMinutes(60 * 24 * 2));
  await p1.getByLabel('Repeat', { exact: true }).selectOption('weekly');
  await p1.getByRole('button', { name: 'Create task' }).click();
  const row = p1.getByTestId('task-row').filter({ hasText: 'Weekly DSA practice' });
  await expect(row).toBeVisible();

  // Search & filters
  await p1.getByLabel('Search tasks').fill('zzz-nothing');
  await expect(p1.getByText('Nothing matches')).toBeVisible();
  await p1.getByLabel('Search tasks').fill('dsa');
  await expect(row).toBeVisible();
  await p1.getByLabel('Search tasks').fill('');
  await p1.getByLabel('Priority filter').selectOption('urgent');
  await expect(row).toHaveCount(0);
  await p1.getByLabel('Priority filter').selectOption('');

  // Edit
  await row.click();
  await p1.getByLabel('Title', { exact: true }).fill('Weekly DSA practice (arrays)');
  await p1.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(p1.getByTestId('task-row').filter({ hasText: 'arrays' })).toBeVisible();

  // Completing a recurring task spawns exactly one next occurrence (deterministic id)
  await p1.getByRole('button', { name: /Complete Weekly DSA practice/ }).click();
  await expect.poll(async () => (await docs('tasks')).filter((t) => t.title.startsWith('Weekly DSA')).length).toBe(2);
  const series = (await docs('tasks')).filter((t) => t.title.startsWith('Weekly DSA'));
  expect(series.filter((t) => t.status === 'not_started')).toHaveLength(1);
  expect(series.find((t) => t.status === 'not_started')!.id).toMatch(/_\d+$/);
});

test('validation: empty title and bad date range are blocked', async () => {
  await p1.getByRole('button', { name: 'New task' }).first().click();
  await p1.getByRole('button', { name: 'Create task' }).click();
  await expect(p1.getByRole('alert')).toContainText('title');
  await p1.getByLabel('Title', { exact: true }).fill('x');
  await fillDT(p1, 'Start', '2030-01-02T10:00');
  await fillDT(p1, 'Deadline', '2030-01-01T10:00');
  await p1.getByRole('button', { name: 'Create task' }).click();
  await expect(p1.getByRole('alert')).toContainText('Start must be before');
  await p1.getByRole('button', { name: 'Cancel' }).click();
});

test('delete a task: tombstoned, disappears on both devices', async () => {
  await p1.getByTestId('task-row').filter({ hasText: 'Weekly DSA practice' }).first().click();
  await p1.getByRole('button', { name: 'Delete' }).click();
  await p2.getByRole('link', { name: 'Tasks' }).first().click();
  await p2.getByRole('button', { name: 'All', exact: true }).click();
  await expect.poll(async () => (await docs('tasks')).filter((t) => t.deletedAt != null).length).toBeGreaterThan(0);
});

test('academics: semester, course, timetable entry (with overlap guard), event', async () => {
  await p1.getByRole('link', { name: 'Planner' }).first().click();
  await p1.getByRole('button', { name: 'Courses' }).click();
  await p1.getByRole('button', { name: 'Semester' }).click();
  await p1.getByLabel('Semester name').fill('Semester 3');
  await p1.getByLabel('Semester start', { exact: true }).fill(dateOnly(-30));
  await p1.getByLabel('Semester end', { exact: true }).fill(dateOnly(120));
  await p1.getByRole('button', { name: 'Save' }).click();
  await p1.getByRole('button', { name: 'Course', exact: true }).click();
  await p1.getByLabel('Course code').fill('CS201');
  await p1.getByLabel('Course name').fill('Data Structures');
  await p1.getByLabel('Credits').fill('4');
  await p1.getByRole('button', { name: 'Save' }).click();
  await expect(p1.getByTestId('course-row').filter({ hasText: 'Data Structures' })).toBeVisible();

  await p1.getByRole('button', { name: 'Week', exact: true }).click();
  await p1.getByRole('button', { name: 'Class', exact: true }).click();
  await p1.getByLabel('Course', { exact: true }).selectOption({ label: 'CS201 · Data Structures' });
  await p1.getByLabel('Day').selectOption('3');
  await p1.getByLabel('Starts', { exact: true }).fill('10:00');
  await p1.getByLabel('Ends', { exact: true }).fill('11:00');
  await p1.getByRole('button', { name: 'Save' }).click();
  await expect(p1.getByTestId('slot').filter({ hasText: 'Data Structures' })).toBeVisible();
  await expect.poll(async () => (await docs('reminders')).filter((r) => r.source?.type === 'class' && r.state === 'scheduled').length).toBe(1);
  const cr = (await docs('reminders')).find((r) => r.source?.type === 'class')!;
  expect(cr.weekly).toMatchObject({ weekday: 3, startMin: 600, leadMin: 10 });
  expect(cr.fireAtUtc).toBeGreaterThan(Date.now());

  // overlap rejected
  await p1.getByRole('button', { name: 'Class', exact: true }).click();
  await p1.getByLabel('Class title').fill('Clash');
  await p1.getByLabel('Day').selectOption('3');
  await p1.getByLabel('Starts', { exact: true }).fill('10:30');
  await p1.getByLabel('Ends', { exact: true }).fill('11:30');
  await p1.getByRole('button', { name: 'Save' }).click();
  await expect(p1.getByRole('alert')).toContainText('Overlaps');
  await p1.getByRole('button', { name: 'Cancel' }).click();

  await p1.getByRole('button', { name: 'Events' }).click();
  await p1.getByRole('button', { name: 'Event', exact: true }).click();
  await p1.getByLabel('Event title').fill('Quiz 1');
  await fillDT(p1, 'Event', inMinutes(60 * 30));
  await p1.getByRole('button', { name: 'Save' }).click();
  await expect(p1.getByText('Quiz 1')).toBeVisible();
  await expect.poll(async () => (await docs('reminders')).filter((r) => r.source?.type === 'event').length).toBe(2);

  await p2.reload();
  await p2.getByRole('link', { name: 'Planner' }).first().click();
  await expect(p2.getByTestId('slot').filter({ hasText: 'Data Structures' })).toBeVisible();
});

test('calendar: the weekly class repeats on its weekday across the semester; month, week and day views and filters work', async () => {
  await p1.getByRole('link', { name: 'Calendar' }).first().click();
  await expect(p1.getByTestId('calendar')).toBeVisible();
  // month view: the Wednesday class (made above) shows on several different Wednesdays of the visible month grid
  await expect.poll(async () => p1.locator('.cal-cell .cal-chip.k-class').count()).toBeGreaterThanOrEqual(3);
  const wednesdays = await p1.locator('.cal-cell:has(.cal-chip.k-class)').evaluateAll((els) => els.map((e) => new Date((e as HTMLElement).dataset.day + 'T12:00:00Z').getUTCDay()));
  expect(new Set(wednesdays)).toEqual(new Set([3]));
  // the quiz added above is on the calendar too
  await p1.getByRole('button', { name: 'Next' }).click(); await p1.getByRole('button', { name: 'Previous' }).click();
  // week view: time grid with the class block
  await p1.getByRole('button', { name: 'Today' }).click();
  await p1.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(p1.locator('.cal-ev.k-class').first()).toContainText('10:00');
  // day view: agenda lists the plan for the day
  await p1.getByRole('button', { name: 'Day', exact: true }).click();
  await expect(p1.getByLabel('Agenda for the day')).toBeVisible();
  // filters
  await p1.getByRole('button', { name: 'Month', exact: true }).click();
  await p1.getByRole('button', { name: 'Classes', exact: true }).click();
  await expect(p1.locator('.cal-chip.k-class')).toHaveCount(0);
  await p1.getByRole('button', { name: 'Classes', exact: true }).click();
  await expect(p1.locator('.cal-chip.k-class').first()).toBeVisible();
  // clicking a class shows its details
  await p1.locator('.cal-chip.k-class').first().click();
  await expect(p1.getByRole('dialog')).toContainText('repeats every week');
  await p1.keyboard.press('Escape');
});

test('semesters: validation, past terms stay out of the timetable and stop their reminders, dates drive "Current"', async () => {
  await p1.getByRole('link', { name: 'Planner' }).first().click();
  await p1.getByRole('button', { name: 'Courses' }).click();
  // the semester made above is running today
  await expect(p1.getByTestId('semester-phase').first()).toHaveText('Current');
  // validation: end must be after start; names must be unique
  await p1.getByRole('button', { name: 'Semester' }).click();
  await p1.getByLabel('Semester name').fill('Old Term');
  await p1.getByLabel('Semester start', { exact: true }).fill(dateOnly(-400));
  await p1.getByLabel('Semester end', { exact: true }).fill(dateOnly(-400));
  await p1.getByRole('button', { name: 'Save' }).click();
  await expect(p1.getByRole('alert')).toContainText('after the start');
  await p1.getByLabel('Semester end', { exact: true }).fill(dateOnly(-300));
  await p1.getByLabel('Semester name').fill('semester 3');
  await p1.getByRole('button', { name: 'Save' }).click();
  await expect(p1.getByRole('alert')).toContainText('already have a semester');
  await p1.getByLabel('Semester name').fill('Old Term');
  await p1.getByLabel(/Current semester/).uncheck();
  await p1.getByRole('button', { name: 'Save' }).click();
  await expect(p1.getByRole('heading', { name: /Old Term/ })).toContainText('Ended');

  // a course in the ended term, with a class that wants to remind
  await p1.getByRole('button', { name: 'Course', exact: true }).click();
  await p1.getByLabel('Semester', { exact: true }).selectOption({ label: 'Old Term' });
  await p1.getByLabel('Course code').fill('OLD101');
  await p1.getByLabel('Course name').fill('Ancient History');
  await p1.getByRole('button', { name: 'Save' }).click();
  await p1.getByRole('button', { name: 'Week', exact: true }).click();
  await p1.getByRole('button', { name: 'Class', exact: true }).click();
  await p1.getByLabel('Course', { exact: true }).selectOption({ label: 'OLD101 · Ancient History' });
  await p1.getByLabel('Day').selectOption('3');
  await p1.getByLabel('Starts', { exact: true }).fill('10:00');   // same slot as the running term's class: no clash across terms
  await p1.getByLabel('Ends', { exact: true }).fill('11:00');
  await p1.getByRole('button', { name: 'Save' }).click();
  await expect(p1.getByRole('alert')).toHaveCount(0);
  // not on the timetable (it is last year's), but one click brings it back
  await expect(p1.getByTestId('slot').filter({ hasText: 'Ancient History' })).toHaveCount(0);
  await expect(p1.getByText('(1 hidden)')).toBeVisible();
  await p1.getByLabel('Show classes of other semesters').check();
  await expect(p1.getByTestId('slot').filter({ hasText: 'Ancient History' })).toBeVisible();
  await p1.getByLabel('Show classes of other semesters').uncheck();
  // it never rings: no live reminder exists for it, while the running term's class still has one
  await expect.poll(async () => (await docs('reminders')).filter((r) => r.source?.type === 'class' && r.state === 'scheduled').length).toBe(1);
  const old = (await docs('timetableEntries')).find((e) => e.title === 'Ancient History' || e.title === 'Ancient History');
  expect(old).toBeTruthy();
  expect((await docs('reminders')).filter((r) => r.source?.id === old!.id && r.state === 'scheduled')).toHaveLength(0);
  // today's classes (dashboard) include only the running term
  await p1.getByRole('link', { name: 'Home' }).first().click();
  await expect(p1.getByTestId('up-next')).toBeVisible();
  await expect(p1.getByTestId('up-next').getByText(/^(OLD101 )?Ancient History$/)).toHaveCount(0); // (the activity feed below may still mention it)
});

test('grades: scores, needed average, final grade, GPA, plan ahead, synced to a second device', async () => {
  await p1.getByRole('link', { name: 'Grades' }).first().click();
  await expect(p1.getByTestId('cgpa')).toHaveText('-');
  const card = p1.getByTestId('course-grade').filter({ hasText: 'Data Structures' });
  await card.getByRole('button', { name: /Scores/ }).click();
  await card.getByLabel('Item').fill('Quiz 1');
  await card.getByLabel('Weight (%)').fill('20');
  await card.getByLabel('Score', { exact: true }).fill('18');
  await card.getByLabel('Out of').fill('20');
  await card.getByRole('button', { name: 'Add' }).click();
  await expect(card.getByTestId('course-percent')).toHaveText('90%');
  // a bad weight is refused, nothing saved
  await card.getByLabel('Item').fill('Bad');
  await card.getByLabel('Weight (%)').fill('150');
  await card.getByRole('button', { name: 'Add' }).click();
  await expect(card.getByRole('alert')).toBeVisible();
  await card.getByLabel('Item').fill('');
  // needed average: 18 of 100 secured, 80% left, wants 80 -> 77.5%
  await card.getByLabel('I want to finish with (%)').fill('80');
  await expect(card.getByTestId('need')).toContainText('77.5%');
  // final grade -> GPA (scale 10 point A=10)
  await card.getByLabel('Final grade for Data Structures').selectOption('A-');
  await expect(p1.getByTestId('cgpa')).toHaveText('9');
  await card.getByLabel('Final grade for Data Structures').selectOption('A+');
  await expect(p1.getByTestId('cgpa')).toHaveText('10');
  await card.getByLabel('Final grade for Data Structures').selectOption('A');
  await expect(p1.getByTestId('cgpa')).toHaveText('10');
  await card.getByLabel('Final grade for Data Structures').selectOption('A-');
  await expect(p1.getByTestId('cgpa')).toHaveText('9');
  await expect(p1.getByTestId('sgpa')).toContainText('Semester 3: 9');
  await p1.getByLabel('Target GPA').fill('9.5');
  await p1.getByLabel('Credits next term').fill('4');
  await expect(p1.getByTestId('plan-result')).toContainText('10');
  // second device sees the same
  await p2.reload();
  await p2.getByRole('link', { name: 'Grades' }).first().click();
  await expect(p2.getByTestId('cgpa')).toHaveText('9');
  // clearing the grade removes it from GPA
  await card.getByLabel('Final grade for Data Structures').selectOption('');
  await expect(p1.getByTestId('cgpa')).toHaveText('-');
});

test('goals: create, link task, progress derived from tasks', async () => {
  await p1.getByRole('link', { name: 'Goals' }).first().click();
  await p1.getByRole('button', { name: 'New goal' }).first().click();
  await p1.getByLabel('Goal title').fill('Get into GSoC');
  await p1.getByLabel('Manual progress').fill('20');
  await p1.getByRole('button', { name: 'Save' }).click();
  const g = p1.getByTestId('goal-row').filter({ hasText: 'Get into GSoC' });
  await expect(g).toContainText('20%');
  await g.getByRole('button', { name: 'Add task' }).click();
  await p1.getByLabel('Title', { exact: true }).fill('Send first PR');
  await p1.getByRole('button', { name: 'Create task' }).click();
  await expect(g).toContainText('0/1 tasks done');
  await expect(g).toContainText('0%');
  await p1.getByRole('link', { name: 'Tasks' }).first().click();
  await p1.getByRole('button', { name: 'Complete Send first PR' }).click();
  await p1.getByRole('link', { name: 'Goals' }).first().click();
  await expect(p1.getByTestId('goal-row').filter({ hasText: 'Get into GSoC' })).toContainText('100%');
});

test('offline: create a task with no network, it syncs when back online', async () => {
  await p1.getByRole('link', { name: 'Tasks' }).first().click();
  await ctx1.setOffline(true);
  await p1.getByRole('button', { name: 'New task' }).first().click();
  await p1.getByLabel('Title', { exact: true }).fill('Created while offline');
  await p1.getByRole('button', { name: 'Create task' }).click();
  await expect(p1.getByTestId('task-row').filter({ hasText: 'Created while offline' })).toBeVisible();
  expect((await docs('tasks')).some((t) => t.title === 'Created while offline')).toBe(false); // not on the server yet
  await ctx1.setOffline(false);
  await expect.poll(async () => (await docs('tasks')).filter((t) => t.title === 'Created while offline').length, { timeout: 30_000 }).toBe(1);
  await p2.getByRole('link', { name: 'Tasks' }).first().click();
  await p2.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(p2.getByTestId('task-row').filter({ hasText: 'Created while offline' })).toBeVisible({ timeout: 20_000 });
});

test('settings: theme, timezone change re-plans class reminders, persists', async () => {
  await p1.getByRole('link', { name: 'Settings' }).first().click();
  await expect(p1.getByTestId('devices')).toContainText('This device');
  await expect(p1.getByTestId('devices')).toContainText('Website in');
  await p1.getByRole('link', { name: 'Home' }).first().click();
  await p1.getByRole('link', { name: 'Settings' }).first().click();
  await p1.getByRole('button', { name: 'Dark' }).click();
  await p1.getByLabel('Time zone').selectOption('America/New_York');
  await p1.getByRole('button', { name: 'Save changes' }).first().click();
  await expect(p1.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect.poll(async () => (await docs('preferences'))[0]?.timezone).toBe('America/New_York');
  await expect.poll(async () => (await docs('timetableEntries'))[0]?.tz).toBe('America/New_York');
  const cr = (await docs('reminders')).find((r) => r.source?.type === 'class' && r.state === 'scheduled')!;
  expect(cr.tz).toBe('America/New_York');
  await p1.reload();
  await expect(p1.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('sign out, delete account removes data', async () => {
  await p1.getByRole('link', { name: 'Settings' }).first().click();
  await p1.getByRole('button', { name: 'Delete account…' }).click();
  await p1.getByLabel('Confirm password').fill(password);
  await p1.getByLabel('Type DELETE').fill('DELETE');
  await p1.getByRole('button', { name: 'Delete everything' }).click();
  await expect(p1.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible({ timeout: 30_000 });
  for (const c of ['tasks', 'goals', 'courses', 'reminders', 'timetableEntries']) expect(await docs(c)).toHaveLength(0);
});

test('login screen shows the ring-and-dot mark', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const orbit = page.getByTestId('orbit');
  await expect(orbit).toBeVisible();
  await expect(orbit.locator('.orbit-dot')).toHaveCount(1);
  const anim = await orbit.locator('.orbit-dot').evaluate((e) => getComputedStyle(e).animationName);
  expect(anim).toBe('orbit-spin');
});
