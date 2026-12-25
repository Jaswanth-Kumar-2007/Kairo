import { describe, expect, it } from 'vitest';
import { dailyBrief, goalPace } from '../src';
import type { FocusSession, Goal, Task } from '../src';

const TZ = 'Asia/Kolkata';
const D = 86_400_000;
const now = Date.parse('2026-03-10T10:00:00+05:30');
const base = { schemaVersion: 1 as const, rev: 1, deletedAt: null, lastWriterDeviceId: 'd', createdAt: now - 20 * D, updatedAt: now };
const goal = (o: Partial<Goal> = {}): Goal => ({ ...base, id: 'g1', title: 'Learn Rust', description: '', category: 'learning', targetDate: now + 20 * D, status: 'active', manualProgress: 0, ...o } as Goal);
const task = (o: Partial<Task>): Task => ({ ...base, id: 't' + Math.random(), title: 'x', description: '', categoryId: 'learning', subcategory: '', priority: 'medium', status: 'not_started', startAt: null, dueAt: null, estimateMin: null, tags: [], courseId: null, goalId: null, recurrence: null, seriesId: null, reminderOffsetsMin: [], completedAt: null, ...o } as Task);
const focus = (o: Partial<FocusSession>): FocusSession => ({ ...base, id: 'f' + Math.random(), startedAt: 0, endedAt: 0, plannedMin: 25, completed: true, taskId: null, courseId: null, source: 'web', label: '', ...o } as FocusSession);

describe('goalPace', () => {
  it('is behind when little is done and half the time is gone', () => {
    const ts = [task({ goalId: 'g1', status: 'completed' }), ...Array.from({ length: 9 }, () => task({ goalId: 'g1' }))];
    const p = goalPace(goal(), ts, now);
    expect(p.pct).toBe(10); expect(p.state).toBe('behind'); expect(p.why).toContain('10% done with 50%');
  });
  it('is on track or ahead when progress keeps up', () => {
    const ts = [...Array.from({ length: 6 }, () => task({ goalId: 'g1', status: 'completed' })), ...Array.from({ length: 4 }, () => task({ goalId: 'g1' }))];
    expect(goalPace(goal(), ts, now).state).toBe('ahead');
  });
  it('asks for linked tasks instead of guessing, and flags a passed target', () => {
    expect(goalPace(goal(), [], now).state).toBe('no_tasks');
    expect(goalPace(goal({ targetDate: now - 3 * D }), [task({ goalId: 'g1' })], now).state).toBe('overdue');
    expect(goalPace(goal({ targetDate: null }), [task({ goalId: 'g1' })], now).state).toBe('no_target');
  });
  it('names the next task by earliest deadline and counts overdue ones', () => {
    const a = task({ goalId: 'g1', title: 'later', dueAt: now + 5 * D }), b = task({ goalId: 'g1', title: 'sooner', dueAt: now - D });
    const p = goalPace(goal(), [a, b], now);
    expect(p.nextTask?.title).toBe('sooner'); expect(p.overdueTasks).toBe(1);
  });
});

describe('dailyBrief', () => {
  it('lists today and overdue tasks and summarises yesterday in at most four lines', () => {
    const y = Date.parse('2026-03-09T15:00:00+05:30');
    const ts = [task({ title: 'due today', dueAt: Date.parse('2026-03-10T18:00:00+05:30') }), task({ title: 'late', dueAt: y }), task({ title: 'tomorrow', dueAt: now + D }),
      task({ status: 'completed', completedAt: y })];
    const fs = [focus({ startedAt: y, endedAt: y + 25 * 60_000 }), focus({ startedAt: y + 3600_000, endedAt: y + 3600_000 + 5 * 60_000, completed: false })];
    const b = dailyBrief({ now, tz: TZ, tasks: ts, goals: [goal()], focus: fs });
    expect(b.today.map((t) => t.title)).toEqual(['late', 'due today']);
    expect(b.overdueCount).toBe(1);
    expect(b.yesterday).toMatchObject({ completed: 1, missed: 1, focusMinutes: 30, focusSessions: 2, stoppedEarly: 1 });
    expect(b.summary.length).toBeGreaterThanOrEqual(3); expect(b.summary.length).toBeLessThanOrEqual(4);
    expect(b.summary.join(' ')).toContain('stopped early');
  });
  it('is calm when there is no data', () => {
    const b = dailyBrief({ now, tz: TZ, tasks: [], goals: [], focus: [] });
    expect(b.summary).toEqual(['Nothing is due today.', 'No active goals yet.', 'Yesterday: nothing was recorded.']);
  });
  it('ignores deleted and cancelled tasks', () => {
    const b = dailyBrief({ now, tz: TZ, tasks: [task({ dueAt: now, deletedAt: now }), task({ dueAt: now, status: 'cancelled' })], goals: [], focus: [] });
    expect(b.today).toHaveLength(0);
  });
});
