import { describe, expect, it } from 'vitest';
import {
  TaskSchema, newTask, completeTask, nextOccurrence, zonedToEpoch, zonedParts, planTaskReminders,
  diffReminders, planClassReminder, nextClassFire, goalProgress, taskStats, GoalSchema, TimetableEntrySchema,
  SCHEMA_VERSION, addDays,
} from '../src';

const IST = 'Asia/Kolkata';
const NY = 'America/New_York';
const D = 'dev1';

describe('time zones', () => {
  it('round-trips wall clock in IST', () => {
    const ms = zonedToEpoch(2026, 12, 25, 9, 30, IST);
    expect(new Date(ms).toISOString()).toBe('2026-12-25T04:00:00.000Z');
    expect(zonedParts(ms, IST)).toMatchObject({ hour: 9, minute: 30, isoWeekday: 5 });
  });
  it('preserves wall clock across DST when adding days', () => {
    const before = zonedToEpoch(2026, 3, 7, 9, 0, NY); // EST
    const after = addDays(before, 2, NY); // Mar 9, EDT (DST began Mar 8)
    expect(zonedParts(after, NY)).toMatchObject({ day: 9, hour: 9, minute: 0 });
    expect(after - before).toBe(47 * 3600000);
  });
});

describe('recurrence', () => {
  it('weekly on Mon/Wed moves to the next selected weekday', () => {
    const mon = zonedToEpoch(2026, 12, 21, 18, 0, IST); // Monday
    const n = nextOccurrence(mon, { freq: 'weekly', interval: 1, byWeekday: [1, 3] }, IST);
    expect(zonedParts(n, IST)).toMatchObject({ day: 23, isoWeekday: 3, hour: 18 });
    const n2 = nextOccurrence(n, { freq: 'weekly', interval: 1, byWeekday: [1, 3] }, IST);
    expect(zonedParts(n2, IST)).toMatchObject({ day: 28, isoWeekday: 1 });
  });
  it('biweekly skips the off week', () => {
    const mon = zonedToEpoch(2026, 12, 21, 8, 0, IST);
    const n = nextOccurrence(mon, { freq: 'weekly', interval: 2, byWeekday: [1] }, IST);
    expect(zonedParts(n, IST)).toMatchObject({ month: 1, day: 4 });
  });
  it('monthly clamps to month end', () => {
    const jan31 = zonedToEpoch(2027, 1, 31, 10, 0, IST);
    const n = nextOccurrence(jan31, { freq: 'monthly', interval: 1 }, IST);
    expect(zonedParts(n, IST)).toMatchObject({ month: 2, day: 28 });
  });
});

describe('completeTask', () => {
  const now = zonedToEpoch(2026, 12, 25, 12, 0, IST);
  it('non-recurring has no next', () => {
    const t = newTask({ title: 'x', dueAt: now + 1000 }, D, now);
    const r = completeTask(t, IST, D, now);
    expect(r.completed.status).toBe('completed');
    expect(r.next).toBeNull();
  });
  it('recurring spawns a deterministic next occurrence (idempotent across devices)', () => {
    const due = zonedToEpoch(2026, 12, 25, 18, 0, IST);
    const t = newTask({ id: 'abc', title: 'gym', dueAt: due, recurrence: { freq: 'daily', interval: 1 } }, D, now);
    const a = completeTask(t, IST, 'phone', now);
    const b = completeTask(t, IST, 'web', now + 5000);
    expect(a.next!.id).toBe(b.next!.id);
    expect(a.next!.id).toBe(`abc_${addDays(due, 1, IST)}`);
    expect(a.next!.status).toBe('not_started');
    expect(a.next!.seriesId).toBe('abc');
  });
  it('skips already-missed occurrences', () => {
    const due = zonedToEpoch(2026, 12, 1, 18, 0, IST);
    const t = newTask({ title: 'old', dueAt: due, recurrence: { freq: 'daily', interval: 1 } }, D, now);
    expect(completeTask(t, IST, D, now).next!.dueAt!).toBeGreaterThan(now);
  });
});

describe('reminder planning', () => {
  const now = zonedToEpoch(2026, 12, 25, 9, 0, IST);
  it('plans one reminder per future offset with stable ids and skips past ones', () => {
    const t = newTask({ id: 'T1', title: 'Submit', dueAt: now + 90 * 60000, reminderOffsetsMin: [0, 60, 120] }, D, now);
    const r = planTaskReminders(t, IST, now, D);
    expect(r.map((x) => x.id).sort()).toEqual(['t_T1_0', 't_T1_60']);
  });
  it('plans nothing for completed tasks', () => {
    const t = newTask({ id: 'T2', title: 'x', dueAt: now + 3600000, reminderOffsetsMin: [0], status: 'completed' }, D, now);
    expect(planTaskReminders(t, IST, now, D)).toEqual([]);
  });
  it('diff is empty when nothing changed, cancels removed, updates moved', () => {
    const t = newTask({ id: 'T3', title: 'x', dueAt: now + 3 * 3600000, reminderOffsetsMin: [0, 60] }, D, now);
    const existing = planTaskReminders(t, IST, now, D);
    expect(diffReminders(existing, planTaskReminders(t, IST, now, D), now, D)).toEqual({ upsert: [], cancel: [] });
    const moved = { ...t, dueAt: t.dueAt! + 3600000, reminderOffsetsMin: [0] };
    const d = diffReminders(existing, planTaskReminders(moved, IST, now, D), now, D);
    expect(d.cancel).toEqual(['t_T3_60']);
    expect(d.upsert).toHaveLength(1);
    expect(d.upsert[0].rev).toBe(1);
    const done = { ...t, status: 'completed' as const };
    expect(diffReminders(existing, planTaskReminders(done, IST, now, D), now, D).cancel.sort()).toEqual(['t_T3_0', 't_T3_60']);
  });
  it('class reminder fires at the next weekly slot minus lead', () => {
    const fri = zonedToEpoch(2026, 12, 25, 9, 0, IST); // Friday
    const fire = nextClassFire({ weekday: 5, startMin: 10 * 60 }, 10, IST, fri);
    expect(zonedParts(fire, IST)).toMatchObject({ day: 25, hour: 9, minute: 50 });
    const later = nextClassFire({ weekday: 5, startMin: 10 * 60 }, 10, IST, fri + 2 * 3600000);
    expect(zonedParts(later, IST)).toMatchObject({ month: 1, day: 1, hour: 9, minute: 50 });
    const entry = TimetableEntrySchema.parse({
      id: 'E1', schemaVersion: 1, createdAt: 1, updatedAt: 1, rev: 0, deletedAt: null, lastWriterDeviceId: D,
      courseId: null, title: 'DSA', kind: 'lecture', weekday: 5, startMin: 600, endMin: 660, room: 'C-101', faculty: '', remindBeforeMin: 10, tz: IST,
    });
    expect(planClassReminder(entry, 'CS201 DSA', fri, D)[0].weekly).toEqual({ weekday: 5, startMin: 600, leadMin: 10 });
  });
});

describe('goals and stats', () => {
  const goal = GoalSchema.parse({
    id: 'G1', schemaVersion: 1, createdAt: 1, updatedAt: 1, rev: 0, deletedAt: null, lastWriterDeviceId: D,
    title: 'GSoC', description: '', category: 'opensource', targetDate: null, status: 'active', manualProgress: 40,
  });
  it('uses manual progress without linked tasks and derives it with tasks', () => {
    expect(goalProgress(goal, [])).toBe(40);
    const tasks = [
      { goalId: 'G1', status: 'completed', deletedAt: null }, { goalId: 'G1', status: 'not_started', deletedAt: null },
      { goalId: 'G1', status: 'cancelled', deletedAt: null }, { goalId: 'other', status: 'completed', deletedAt: null },
    ] as const;
    expect(goalProgress(goal, [...tasks])).toBe(50);
  });
  it('computes stats', () => {
    const now = 1_000_000;
    const ts = [
      newTask({ title: 'a', dueAt: now - 1 }, D, 0),
      { ...newTask({ title: 'b' }, D, 0), status: 'completed' as const, completedAt: now - 10 },
    ];
    expect(taskStats(ts, now, now - 100)).toMatchObject({ total: 2, open: 1, overdue: 1, completedToday: 1, completionRate: 50 });
  });
});

describe('schemas', () => {
  it('rejects bad tasks', () => {
    const t = newTask({ title: 'ok' }, D);
    expect(TaskSchema.safeParse(t).success).toBe(true);
    expect(TaskSchema.safeParse({ ...t, title: '' }).success).toBe(false);
    expect(TaskSchema.safeParse({ ...t, priority: 'huge' }).success).toBe(false);
    expect(TaskSchema.safeParse({ ...t, schemaVersion: SCHEMA_VERSION + 1 }).success).toBe(false);
  });
  it('rejects timetable entries that end before they start', () => {
    expect(TimetableEntrySchema.safeParse({
      id: 'E', schemaVersion: 1, createdAt: 1, updatedAt: 1, rev: 0, deletedAt: null, lastWriterDeviceId: D,
      courseId: null, title: 'x', kind: 'lab', weekday: 2, startMin: 600, endMin: 600, room: '', faculty: '', remindBeforeMin: null, tz: IST,
    }).success).toBe(false);
  });
});
