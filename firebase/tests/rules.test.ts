import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, updateDoc, deleteDoc, collection, getDocs } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import {
  newTask, DEFAULT_PREFERENCES, planClassReminder, planTaskReminders, zonedToEpoch,
  type Goal, type Course, type Semester, type TimetableEntry, type AcademicEvent,
} from '@kairo/contracts';

let env: RulesTestEnvironment;
const D = 'dev1';
const TZ = 'Asia/Kolkata';
const base = { schemaVersion: 1 as const, createdAt: 1000, updatedAt: 1000, rev: 0, deletedAt: null, lastWriterDeviceId: D };

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-kairo',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(async () => { await env.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); });

const alice = () => env.authenticatedContext('alice').firestore();
const bob = () => env.authenticatedContext('bob').firestore();
const anon = () => env.unauthenticatedContext().firestore();

describe('access control', () => {
  it('owner can create and read own task', async () => {
    const t = newTask({ id: 't1', title: 'Write report' }, D);
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/tasks/t1'), t));
    await assertSucceeds(getDoc(doc(alice(), 'users/alice/tasks/t1')));
  });
  it('other users cannot read, write or list', async () => {
    const t = newTask({ id: 't1', title: 'Secret' }, D);
    await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'users/alice/tasks/t1'), t); });
    await assertFails(getDoc(doc(bob(), 'users/alice/tasks/t1')));
    await assertFails(getDocs(collection(bob(), 'users/alice/tasks')));
    await assertFails(setDoc(doc(bob(), 'users/alice/tasks/t2'), newTask({ id: 't2', title: 'x' }, D)));
    await assertFails(updateDoc(doc(bob(), 'users/alice/tasks/t1'), { title: 'pwn' }));
  });
  it('unauthenticated access is denied', async () => {
    await assertFails(getDoc(doc(anon(), 'users/alice/tasks/t1')));
    await assertFails(setDoc(doc(anon(), 'users/alice/tasks/t1'), newTask({ id: 't1', title: 'x' }, D)));
  });
  it('unknown collections and the user root doc are denied', async () => {
    await assertFails(setDoc(doc(alice(), 'users/alice/secrets/x'), { a: 1 }));
    await assertFails(setDoc(doc(alice(), 'users/alice'), { a: 1 }));
    await assertFails(setDoc(doc(alice(), 'public/x'), { a: 1 }));
  });
});

describe('task validation', () => {
  const ok = newTask({ id: 't1', title: 'ok' }, D);
  it('rejects invalid enum, empty title, id mismatch, unknown fields, oversize', async () => {
    await assertFails(setDoc(doc(alice(), 'users/alice/tasks/t1'), { ...ok, priority: 'huge' }));
    await assertFails(setDoc(doc(alice(), 'users/alice/tasks/t1'), { ...ok, title: '' }));
    await assertFails(setDoc(doc(alice(), 'users/alice/tasks/other'), ok));
    await assertFails(setDoc(doc(alice(), 'users/alice/tasks/t1'), { ...ok, admin: true }));
    await assertFails(setDoc(doc(alice(), 'users/alice/tasks/t1'), { ...ok, description: 'x'.repeat(5001) }));
    await assertFails(setDoc(doc(alice(), 'users/alice/tasks/t1'), { ...ok, tags: Array(21).fill('a') }));
    await assertFails(setDoc(doc(alice(), 'users/alice/tasks/t1'), { ...ok, dueAt: 'tomorrow' }));
  });
  it('createdAt and id are immutable; ordinary edits succeed', async () => {
    await setDoc(doc(alice(), 'users/alice/tasks/t1'), ok);
    await assertFails(setDoc(doc(alice(), 'users/alice/tasks/t1'), { ...ok, createdAt: 5 }));
    await assertSucceeds(updateDoc(doc(alice(), 'users/alice/tasks/t1'), { title: 'renamed', rev: 1, updatedAt: 2000 }));
  });
  it('hard delete requires a tombstone', async () => {
    await setDoc(doc(alice(), 'users/alice/tasks/t1'), ok);
    await assertFails(deleteDoc(doc(alice(), 'users/alice/tasks/t1')));
    await updateDoc(doc(alice(), 'users/alice/tasks/t1'), { deletedAt: 3000, rev: 1 });
    await assertSucceeds(deleteDoc(doc(alice(), 'users/alice/tasks/t1')));
  });
  it('accepts a recurring task and rejects a bad recurrence', async () => {
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/tasks/t1'), { ...ok, recurrence: { freq: 'weekly', interval: 1, byWeekday: [1, 3] } }));
    await assertFails(setDoc(doc(alice(), 'users/alice/tasks/t2'), { ...newTask({ id: 't2', title: 'x' }, D), recurrence: { freq: 'hourly', interval: 1 } }));
  });
});

describe('academic + goals', () => {
  it('validates semester, course, entry, event, goal', async () => {
    const sem: Semester = { id: 's1', ...base, name: 'Sem 3', startDate: '2026-08-01', endDate: '2026-12-01', isCurrent: true };
    const course: Course = { id: 'c1', ...base, semesterId: 's1', code: 'CS201', name: 'Data Structures', credits: 4, faculty: 'Dr X', color: '#3366ff' };
    const entry: TimetableEntry = { id: 'e1', ...base, courseId: 'c1', title: 'DSA', kind: 'lecture', weekday: 1, startMin: 540, endMin: 600, room: 'C-101', faculty: '', remindBeforeMin: 10, tz: TZ };
    const ev: AcademicEvent = { id: 'v1', ...base, courseId: 'c1', title: 'Quiz 1', kind: 'quiz', startAt: 5000, endAt: null, location: '', notes: '', reminderOffsetsMin: [60] };
    const goal: Goal = { id: 'g1', ...base, title: 'GSoC', description: '', category: 'opensource', targetDate: null, status: 'active', manualProgress: 10 };
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/semesters/s1'), sem));
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/courses/c1'), course));
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/timetableEntries/e1'), entry));
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/academicEvents/v1'), ev));
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/goals/g1'), goal));
    await assertFails(setDoc(doc(alice(), 'users/alice/courses/c2'), { ...course, id: 'c2', color: 'red' }));
    await assertFails(setDoc(doc(alice(), 'users/alice/timetableEntries/e2'), { ...entry, id: 'e2', endMin: 540 }));
    await assertFails(setDoc(doc(alice(), 'users/alice/timetableEntries/e3'), { ...entry, id: 'e3', weekday: 8 }));
    await assertFails(setDoc(doc(alice(), 'users/alice/goals/g2'), { ...goal, id: 'g2', manualProgress: 101 }));
    await assertFails(setDoc(doc(alice(), 'users/alice/goals/g3'), { ...goal, id: 'g3', category: 'world-domination' }));
  });
});

describe('reminders and deliveries', () => {
  const now = zonedToEpoch(2026, 12, 25, 9, 0, TZ);
  it('accepts planner output and class reminders', async () => {
    const t = newTask({ id: 't1', title: 'x', dueAt: now + 3600000 * 5, reminderOffsetsMin: [0, 60] }, D, now);
    for (const r of planTaskReminders(t, TZ, now, D)) await assertSucceeds(setDoc(doc(alice(), `users/alice/reminders/${r.id}`), r));
    const entry: TimetableEntry = { id: 'e1', ...base, courseId: null, title: 'DSA', kind: 'lecture', weekday: 1, startMin: 540, endMin: 600, room: '', faculty: '', remindBeforeMin: 10, tz: TZ };
    const [cr] = planClassReminder(entry, 'DSA', now, D);
    await assertSucceeds(setDoc(doc(alice(), `users/alice/reminders/${cr.id}`), cr));
  });
  it('rejects invalid reminder state and foreign writes', async () => {
    const t = newTask({ id: 't1', title: 'x', dueAt: now + 3600000, reminderOffsetsMin: [0] }, D, now);
    const [r] = planTaskReminders(t, TZ, now, D);
    await assertFails(setDoc(doc(alice(), `users/alice/reminders/${r.id}`), { ...r, state: 'exploded' }));
    await assertFails(setDoc(doc(bob(), `users/alice/reminders/${r.id}`), r));
  });
  it('delivery doc id must be reminderId_deviceId', async () => {
    const d = { reminderId: 'r1', deviceId: 'dev1', state: 'delivered', deliveredAt: 1, acknowledgedAt: null, snoozedUntil: null, failureReason: null, updatedAt: 1 };
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/deliveries/r1_dev1'), d));
    await assertFails(setDoc(doc(alice(), 'users/alice/deliveries/wrong'), d));
  });
});

describe('preferences, activity, devices', () => {
  it('preferences only at preferences/main and validated', async () => {
    const p = DEFAULT_PREFERENCES(TZ, 'A');
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/preferences/main'), p));
    await assertFails(setDoc(doc(alice(), 'users/alice/preferences/other'), p));
    await assertFails(setDoc(doc(alice(), 'users/alice/preferences/main'), { ...p, theme: 'neon' }));
    await assertFails(setDoc(doc(alice(), 'users/alice/preferences/main'), { ...p, snoozeMinutes: 0 }));
  });
  it('owner can delete preferences (account deletion); others cannot', async () => {
    const p = DEFAULT_PREFERENCES(TZ, 'A');
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/preferences/main'), p));
    await assertFails(deleteDoc(doc(bob(), 'users/alice/preferences/main')));
    await assertFails(deleteDoc(doc(anon(), 'users/alice/preferences/main')));
    await assertSucceeds(deleteDoc(doc(alice(), 'users/alice/preferences/main')));
  });
  it('activity is append-only', async () => {
    const a = { id: 'a1', at: 1, kind: 'task_created', label: 'Created x', refId: 't1' };
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/activity/a1'), a));
    await assertFails(updateDoc(doc(alice(), 'users/alice/activity/a1'), { label: 'edited' }));
    await assertFails(setDoc(doc(alice(), 'users/alice/activity/a2'), { ...a, id: 'a2', kind: 'hacked' }));
  });
  it('devices validated', async () => {
    const d = { id: 'dev1', platform: 'android', name: 'Pixel', lastSeenAt: 1, appVersion: '0.1.0' };
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/devices/dev1'), d));
    await assertFails(setDoc(doc(alice(), 'users/alice/devices/dev2'), { ...d, id: 'dev2', platform: 'toaster' }));
  });
});

describe('knowledge vault', () => {
  const note = { id: 'v1', ...base, kind: 'note', title: 'Exam tips', body: '# Tips', tags: ['exam'], courseId: null, file: null };
  const file = { ...note, id: 'v2', kind: 'file', title: 'Syllabus', body: '', file: { path: 'alice/abc123-syllabus.pdf', name: 'syllabus.pdf', mimeType: 'application/pdf', sizeBytes: 2048 } };
  const put = (db: ReturnType<typeof alice>, d: Record<string, unknown>) => setDoc(doc(db, `users/alice/vaultItems/${d.id}`), d);

  it('owner can create notes and files; others cannot read or write', async () => {
    await assertSucceeds(put(alice(), note));
    await assertSucceeds(put(alice(), file));
    await assertFails(getDoc(doc(bob(), 'users/alice/vaultItems/v1')));
    await assertFails(put(bob(), { ...note, id: 'v9' }));
    await assertFails(getDoc(doc(anon(), 'users/alice/vaultItems/v1')));
  });
  it('saved links need an http(s) address and nothing else may carry one', async () => {
    const link = { ...note, id: 'v3', kind: 'link', title: 'Lecture', body: '', url: 'https://www.youtube.com/watch?v=abc' };
    await assertSucceeds(put(alice(), link));
    await assertFails(put(alice(), { ...link, url: 'javascript:alert(1)' }));
    await assertFails(put(alice(), { ...link, url: null }));
    await assertFails(put(alice(), { ...link, url: 'https://a b' }));
    await assertFails(put(alice(), { ...note, url: 'https://example.com' }));
    await assertFails(put(alice(), { ...link, file: file.file }));
    await assertSucceeds(put(alice(), { ...note, url: null }));
  });
  it('a file entry may only point into the owner’s own folder', async () => {
    const withPath = (path: string) => ({ ...file, file: { ...file.file, path } });
    await assertFails(put(alice(), withPath('bob/abc-secret.pdf')));            // someone else's object
    await assertFails(put(alice(), withPath('alice/../bob/x.pdf')));           // traversal
    await assertFails(put(alice(), withPath('alice/sub/x.pdf')));              // nested path
    await assertFails(put(alice(), withPath('alice/')));                       // empty name
    await assertFails(put(alice(), withPath('alice/a b.pdf')));                // unsafe characters
  });
  it('rejects wrong shapes and limits', async () => {
    await assertFails(put(alice(), { ...note, file: file.file }));                                   // note with a file
    await assertFails(put(alice(), { ...file, file: null }));                                        // file without a file
    await assertFails(put(alice(), { ...file, file: { ...file.file, mimeType: 'application/x-msdownload' } }));
    await assertFails(put(alice(), { ...file, file: { ...file.file, sizeBytes: 12_000_001 } }));
    await assertFails(put(alice(), { ...note, body: 'x'.repeat(20001) }));
    await assertFails(put(alice(), { ...note, tags: Array(21).fill('t') }));
    await assertFails(put(alice(), { ...note, extra: 1 }));
  });
  it('hard delete requires a tombstone', async () => {
    await put(alice(), note);
    await assertFails(deleteDoc(doc(alice(), 'users/alice/vaultItems/v1')));
    await updateDoc(doc(alice(), 'users/alice/vaultItems/v1'), { deletedAt: 5000, rev: 1 });
    await assertSucceeds(deleteDoc(doc(alice(), 'users/alice/vaultItems/v1')));
  });
});

describe('focus sessions', () => {
  const f = { id: 'f1', ...base, startedAt: 1_000_000, endedAt: 1_000_000 + 25 * 60_000, plannedMin: 25, completed: true, taskId: null, courseId: null, source: 'android', label: 'Physics' };
  const put = (db: ReturnType<typeof alice>, d: Record<string, unknown>) => setDoc(doc(db, `users/alice/focusSessions/${d.id}`), d);

  it('owner can write and read; nobody else can', async () => {
    await assertSucceeds(put(alice(), f));
    await assertSucceeds(getDoc(doc(alice(), 'users/alice/focusSessions/f1')));
    await assertFails(getDoc(doc(bob(), 'users/alice/focusSessions/f1')));
    await assertFails(put(bob(), { ...f, id: 'f9' }));
    await assertFails(getDoc(doc(anon(), 'users/alice/focusSessions/f1')));
  });
  it('rejects impossible sessions and unknown fields', async () => {
    await assertFails(put(alice(), { ...f, endedAt: f.startedAt }));                    // zero length
    await assertFails(put(alice(), { ...f, endedAt: f.startedAt - 1 }));                // ends before it starts
    await assertFails(put(alice(), { ...f, endedAt: f.startedAt + 25 * 3600_000 }));    // longer than a day
    await assertFails(put(alice(), { ...f, plannedMin: 0 }));
    await assertFails(put(alice(), { ...f, plannedMin: 481 }));
    await assertFails(put(alice(), { ...f, source: 'toaster' }));
    await assertFails(put(alice(), { ...f, label: 'x'.repeat(121) }));
    await assertFails(put(alice(), { ...f, completed: 'yes' }));
    await assertFails(put(alice(), { ...f, windowTitle: 'secret doc.docx' }));          // nothing outside the schema is storable
  });
  it('hard delete requires a tombstone', async () => {
    await put(alice(), f);
    await assertFails(deleteDoc(doc(alice(), 'users/alice/focusSessions/f1')));
    await updateDoc(doc(alice(), 'users/alice/focusSessions/f1'), { deletedAt: 5000, rev: 1 });
    await assertSucceeds(deleteDoc(doc(alice(), 'users/alice/focusSessions/f1')));
  });
});

describe('grades and push tokens', () => {
  const as = { id: 'as1', ...base, courseId: 'c1', title: 'Quiz 1', kind: 'quiz', weight: 20, score: 18, maxScore: 20 };
  const fg = { id: 'fg1', ...base, courseId: 'c1', label: 'A', points: 10, scaleMax: 10 };
  it('accepts valid assessments and final grades, ungraded items too', async () => {
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/assessments/as1'), as));
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/assessments/as2'), { ...as, id: 'as2', score: null }));
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/finalGrades/fg1'), fg));
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/finalGrades/fg2'), { ...fg, id: 'fg2', points: 3.7, scaleMax: 4, label: 'A-' }));
  });
  it('rejects bad weights, kinds, max scores, scales and stray fields', async () => {
    for (const [i, bad] of [{ weight: 101 }, { weight: -1 }, { kind: 'bonus' }, { maxScore: 0 }, { score: -2 }, { extra: 1 }].entries())
      await assertFails(setDoc(doc(alice(), `users/alice/assessments/x${i}`), { ...as, id: `x${i}`, ...bad }));
    for (const [i, bad] of [{ scaleMax: 5 }, { points: 11 }, { label: 'ABCDE' }].entries())
      await assertFails(setDoc(doc(alice(), `users/alice/finalGrades/y${i}`), { ...fg, id: `y${i}`, ...bad }));
  });
  it('keeps grades private and delete only after a tombstone', async () => {
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/assessments/as1'), as));
    await assertFails(getDoc(doc(bob(), 'users/alice/assessments/as1')));
    await assertFails(setDoc(doc(bob(), 'users/alice/finalGrades/fg1'), fg));
    await assertFails(deleteDoc(doc(alice(), 'users/alice/assessments/as1')));
    await assertSucceeds(updateDoc(doc(alice(), 'users/alice/assessments/as1'), { deletedAt: 5, updatedAt: 5 }));
    await assertSucceeds(deleteDoc(doc(alice(), 'users/alice/assessments/as1')));
  });
  it('push tokens are never reachable by clients (only the server, with admin rights, touches them)', async () => {
    await assertFails(setDoc(doc(alice(), 'users/alice/pushTokens/t1'), { token: 'x'.repeat(40) }));
    await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'users/alice/pushTokens/t1'), { token: 'x'.repeat(40) }); });
    await assertFails(getDoc(doc(alice(), 'users/alice/pushTokens/t1')));
    await assertFails(getDocs(collection(alice(), 'users/alice/pushTokens')));
  });
});

describe('usage', () => {
  const u = { id: '2026-12-26_dev1', day: '2026-12-26', deviceId: 'dev1', kind: 'android', name: 'Android app', items: { YouTube: 600 }, updatedAt: 1000 };
  it('owner writes and reads own usage; others cannot', async () => {
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/usage/2026-12-26_dev1'), u));
    await assertSucceeds(getDoc(doc(alice(), 'users/alice/usage/2026-12-26_dev1')));
    await assertFails(getDoc(doc(bob(), 'users/alice/usage/2026-12-26_dev1')));
    await assertFails(setDoc(doc(bob(), 'users/alice/usage/2026-12-26_dev1'), u));
    await assertFails(getDoc(doc(anon(), 'users/alice/usage/2026-12-26_dev1')));
  });
  it('validates shape: id, kind, day, extra fields, size', async () => {
    await assertFails(setDoc(doc(alice(), 'users/alice/usage/wrong'), u));
    await assertFails(setDoc(doc(alice(), 'users/alice/usage/2026-12-26_dev1'), { ...u, kind: 'toaster' }));
    await assertFails(setDoc(doc(alice(), 'users/alice/usage/2026-12-26_dev1'), { ...u, title: 'Secret page title' }));
    await assertFails(setDoc(doc(alice(), 'users/alice/usage/2026-12-26_dev1'), { ...u, items: Object.fromEntries(Array.from({ length: 301 }, (_, i) => ['a' + i, 1])) }));
    await assertSucceeds(setDoc(doc(alice(), 'users/alice/usage/2026-12-26_dev1'), { ...u, items: Object.fromEntries(Array.from({ length: 300 }, (_, i) => ['a' + i, 1])) }));
  });
});
