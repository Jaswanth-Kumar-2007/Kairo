import { describe, expect, it } from 'vitest';
import { activeAlerts, chooseMood, inQuietHours, pruneAlertState, visibleAlerts, type CompanionAlert } from '../src/companion';
import { startFocus, DEFAULT_FOCUS_PLAN, advance } from '../src/focus';
import { zonedToEpoch } from '../src/time';

const TZ = 'Asia/Kolkata';
const at = (y: number, mo: number, d: number, h: number, mi = 0) => zonedToEpoch(y, mo, d, h, mi, TZ);
const base = { schemaVersion: 1 as const, createdAt: 0, updatedAt: 0, rev: 0, deletedAt: null, lastWriterDeviceId: 'd' };
const task = (o: object) => ({ ...base, id: 't1', title: 'Lab report', description: '', categoryId: 'academic', subcategory: '', priority: 'medium', status: 'not_started', startAt: null, dueAt: null, estimateMin: null, tags: [], courseId: null, goalId: null, recurrence: null, seriesId: null, reminderOffsetsMin: [60], completedAt: null, ...o }) as never;
const alert = (o: Partial<CompanionAlert>): CompanionAlert => ({ key: 'k', kind: 'task', refId: 'x', title: 'T', body: '', at: 0, overdue: false, ...o });

describe('companion alerts', () => {
  const due = at(2026, 12, 25, 15);
  it('a task appears once its lead time is reached, not before, and is marked overdue after the due time', () => {
    const run = (now: number) => activeAlerts({ now, tz: TZ, tasks: [task({ dueAt: due })], events: [], entries: [] });
    expect(run(due - 61 * 60_000)).toEqual([]);
    expect(run(due - 30 * 60_000)[0]).toMatchObject({ kind: 'task', overdue: false, body: 'Due in 30 min' });
    expect(run(due + 5 * 60_000)[0]).toMatchObject({ overdue: true, body: 'Overdue' });
    expect(run(due + 25 * 3600_000)).toEqual([]); // stops nagging after a day
  });
  it('completed, deleted, no-due and no-reminder tasks never alert', () => {
    const now = due - 10 * 60_000;
    for (const t of [task({ dueAt: due, status: 'completed' }), task({ dueAt: due, deletedAt: 1 }), task({ dueAt: null }), task({ dueAt: due, reminderOffsetsMin: [] })])
      expect(activeAlerts({ now, tz: TZ, tasks: [t], events: [], entries: [] })).toEqual([]);
  });
  it('a class today alerts inside its lead window and for 10 minutes after it starts; other weekdays never', () => {
    // 2026-12-25 is a Friday → isoWeekday 5
    const entry = { ...base, id: 'e1', courseId: null, title: 'Physics', kind: 'lecture', weekday: 5, startMin: 10 * 60, endMin: 11 * 60, room: 'B2', faculty: '', remindBeforeMin: 15, tz: TZ } as never;
    const run = (now: number, e = entry) => activeAlerts({ now, tz: TZ, tasks: [], events: [], entries: [e], courseLabel: () => 'PHY101' });
    expect(run(at(2026, 12, 25, 9, 40))).toEqual([]);
    expect(run(at(2026, 12, 25, 9, 50))[0]).toMatchObject({ kind: 'class', title: 'PHY101', body: 'lecture at 10:00 · B2' });
    expect(run(at(2026, 12, 25, 10, 8))).toHaveLength(1);
    expect(run(at(2026, 12, 25, 10, 12))).toEqual([]);
    expect(run(at(2026, 12, 25, 9, 50), { ...(entry as object), weekday: 4 } as never)).toEqual([]);
  });
  it('events alert up to 15 minutes after they start', () => {
    const ev = { ...base, id: 'v1', courseId: null, title: 'Midterm', kind: 'exam', startAt: due, endAt: null, location: '', notes: '', reminderOffsetsMin: [1440] } as never;
    expect(activeAlerts({ now: due - 3600_000, tz: TZ, tasks: [], events: [ev], entries: [] })[0]).toMatchObject({ kind: 'event', body: 'exam in 1 h' });
    expect(activeAlerts({ now: due + 16 * 60_000, tz: TZ, tasks: [], events: [ev], entries: [] })).toEqual([]);
  });
});

describe('anti-spam and quiet hours', () => {
  const a = [alert({ key: 'a', at: 1 }), alert({ key: 'b', at: 2 }), alert({ key: 'c', at: 3 })];
  it('shows at most two bubbles, nearest first, and counts the rest', () => {
    const v = visibleAlerts(a, { dismissed: {}, snoozed: {} }, 100, false);
    expect(v.shown.map((x) => x.key)).toEqual(['a', 'b']); expect(v.waiting).toBe(1);
  });
  it('dismissed stays gone; snoozed returns exactly when the snooze ends', () => {
    const st = { dismissed: { a: 1 }, snoozed: { b: 500 } };
    expect(visibleAlerts(a, st, 100, false).shown.map((x) => x.key)).toEqual(['c']);
    expect(visibleAlerts(a, st, 500, false).shown.map((x) => x.key)).toEqual(['b', 'c']);
  });
  it('quiet hours hide everything, including across midnight', () => {
    expect(visibleAlerts(a, { dismissed: {}, snoozed: {} }, 1, true)).toEqual({ shown: [], waiting: 0 });
    const q = { enabled: true, startMin: 22 * 60, endMin: 7 * 60 };
    expect(inQuietHours(q, at(2026, 12, 25, 23), TZ)).toBe(true);
    expect(inQuietHours(q, at(2026, 12, 25, 6, 59), TZ)).toBe(true);
    expect(inQuietHours(q, at(2026, 12, 25, 7), TZ)).toBe(false);
    expect(inQuietHours({ ...q, enabled: false }, at(2026, 12, 25, 23), TZ)).toBe(false);
  });
  it('old dismissed/snoozed markers are pruned', () => {
    const now = 10 * 86400_000;
    expect(pruneAlertState({ dismissed: { old: 1, fresh: now - 1000 }, snoozed: { old: 1 } }, now)).toEqual({ dismissed: { fresh: now - 1000 }, snoozed: {} });
  });
});

describe('mascot mood', () => {
  const m = (o: object) => chooseMood({ now: 1_000_000, online: true, quiet: false, focus: null, shown: [], hasWork: true, dueSoon: true, hourLocal: 14, ...o });
  it('picks by priority', () => {
    const f = startFocus(DEFAULT_FOCUS_PLAN, 0);
    expect(m({})).toBe('working');
    expect(m({ dueSoon: false })).toBe('idle');
    expect(m({ hasWork: false, dueSoon: false })).toBe('completed');
    expect(m({ online: false })).toBe('offline');
    expect(m({ hourLocal: 2 })).toBe('sleeping');
    expect(m({ shown: [alert({})] })).toBe('upcoming');
    expect(m({ shown: [alert({ kind: 'class' })] })).toBe('class');
    expect(m({ shown: [alert({ overdue: true }), alert({ kind: 'class' })] })).toBe('overdue');
    expect(m({ focus: f, shown: [alert({ overdue: true })] })).toBe('focused');
    expect(m({ focus: advance(f, 26 * 60_000).run })).toBe('break');
    expect(m({ focus: f, justCompletedAt: 1_000_000 - 2000 })).toBe('celebrating');
    expect(m({ justCompletedAt: 1_000_000 - 7000 })).toBe('working');
  });

  it('follows what you are doing, but never over something that needs you', () => {
    const f = startFocus(DEFAULT_FOCUS_PLAN, 0);
    expect(m({ activity: 'video' })).toBe('watching');
    expect(m({ activity: 'music' })).toBe('listening');
    expect(m({ activity: 'reading' })).toBe('reading');
    expect(m({ activity: 'working' })).toBe('laptop');
    expect(m({ activity: 'video', hourLocal: 2 })).toBe('watching');       // awake and watching beats the night-time default
    expect(m({ activity: 'video', quiet: true })).toBe('sleeping');         // quiet hours still win
    expect(m({ activity: 'video', shown: [alert({})] })).toBe('upcoming');
    expect(m({ activity: 'video', shown: [alert({ overdue: true })] })).toBe('overdue');
    expect(m({ activity: 'music', focus: f })).toBe('focused');
    expect(m({ activity: null })).toBe('working');
  });

  it('reacts to the site open in the browser', () => {
    const f = startFocus(DEFAULT_FOCUS_PLAN, 0);
    expect(m({ site: 'social', focus: f })).toBe('angry');
    expect(m({ site: 'video', siteFocusing: true })).toBe('angry');       // focus session running in the extension
    expect(m({ site: 'social' })).toBe('nudge');
    expect(m({ site: 'video' })).toBe('watching');
    expect(m({ site: 'music', focus: f })).toBe('focused');               // music is fine during focus
    expect(m({ site: 'reading' })).toBe('reading');
    expect(m({ site: 'work' })).toBe('laptop');
    expect(m({ site: 'social', focus: advance(f, 26 * 60_000).run })).toBe('break');   // on a break, scrolling is allowed
    expect(m({ site: 'social', shown: [alert({ overdue: true })] })).toBe('overdue');
  });

  it('a click wakes Kai from the sleeping face', () => {
    expect(m({ hourLocal: 2 })).toBe('sleeping');
    expect(m({ hourLocal: 2, awake: true })).toBe('working');
    expect(m({ quiet: true, awake: true, dueSoon: false })).toBe('idle');
    expect(m({ hourLocal: 2, awake: true, shown: [alert({})] })).toBe('upcoming');
  });
});

import { HOME_MOODS, MASCOT_MOODS, dayPart, homeMood } from '../src/companion';
describe('home screen mascot', () => {
  it('splits the day into morning, afternoon, evening and night', () => {
    expect([0, 4, 5, 11, 12, 16, 17, 21, 22, 23].map(dayPart)).toEqual(['night', 'night', 'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening', 'night', 'night']);
  });
  it('every part has valid moods and the seed varies the face', () => {
    for (const list of Object.values(HOME_MOODS)) for (const m of list) { expect(MASCOT_MOODS).toContain(m.mood); expect(m.line.length).toBeGreaterThan(10); }
    expect(homeMood(9, 0).mood).not.toBe(homeMood(9, 0.99).mood);
    expect(homeMood(9, 1).part).toBe('morning');
    expect(homeMood(2, 0.5).mood).toBeDefined();
  });
});
