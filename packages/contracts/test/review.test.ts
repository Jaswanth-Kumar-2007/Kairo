import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION, weeklyReview, zonedToEpoch, type AcademicEvent, type Course, type FocusSession, type Task } from '../src';

const TZ = 'Asia/Kolkata';
const at = (y: number, m: number, d: number, h = 12) => zonedToEpoch(y, m, d, h, 0, TZ);
const base = { schemaVersion: SCHEMA_VERSION, createdAt: 0, updatedAt: 0, rev: 0, deletedAt: null, lastWriterDeviceId: 'd' };
const NOW = at(2026, 8, 6); // Thursday
const course: Course = { id: 'c1', semesterId: null, code: 'CS201', name: 'Data Structures', credits: 4, faculty: '', color: '#e0561b', ...base };
const task = (id: string, o: Partial<Task>): Task => ({ id, title: id, notes: '', priority: 'medium', status: 'not_started', courseId: null, goalId: null, dueAt: null, completedAt: null, ...base, ...o } as Task);
const exam: AcademicEvent = { id: 'e1', courseId: 'c1', title: 'Midterm', kind: 'exam', startAt: at(2026, 8, 10, 9), endAt: null, location: '', notes: '', reminderOffsetsMin: [], ...base };
const sess = (id: string, startedAt: number, mins: number, courseId: string | null): FocusSession => ({ id, startedAt, endedAt: startedAt + mins * 60_000, plannedMin: mins, completed: true, taskId: null, courseId, source: 'web', label: '', ...base });
const run = (o: Partial<Parameters<typeof weeklyReview>[0]> = {}) => weeklyReview({ now: NOW, tz: TZ, tasks: [], events: [], courses: [course], goals: [], focus: [], ...o });

describe('weekly review', () => {
  it('counts only what happened since Monday, by weekday', () => {
    const r = run({ tasks: [task('a', { status: 'completed', completedAt: at(2026, 8, 3) }), task('b', { status: 'completed', completedAt: at(2026, 8, 5) }), task('old', { status: 'completed', completedAt: at(2026, 8, 1) }), task('gone', { status: 'completed', completedAt: at(2026, 8, 4), deletedAt: 1 })] });
    expect(r.completed).toBe(2);
    expect(r.completedByDay).toEqual([1, 0, 1, 0, 0, 0, 0]);
  });
  it('lists overdue and next-7-day deadlines in order and ignores finished or cancelled tasks', () => {
    const r = run({ tasks: [task('late2', { dueAt: at(2026, 8, 5) }), task('late1', { dueAt: at(2026, 8, 2) }), task('soon', { dueAt: at(2026, 8, 8) }), task('far', { dueAt: at(2026, 8, 30) }), task('done', { dueAt: at(2026, 8, 1), status: 'completed' }), task('x', { dueAt: at(2026, 8, 1), status: 'cancelled' })] });
    expect(r.overdue.map((t) => t.id)).toEqual(['late1', 'late2']);
    expect(r.dueNext7.map((t) => t.id)).toEqual(['soon']);
  });
  it('adds up recorded focus time per course and keeps unlinked time separate', () => {
    const r = run({ focus: [sess('f1', at(2026, 8, 4), 25, 'c1'), sess('f2', at(2026, 8, 5), 50, 'c1'), sess('f3', at(2026, 8, 5, 15), 30, null), sess('old', at(2026, 7, 28), 90, 'c1')] });
    expect(r.focusMinutes).toBe(105); expect(r.focusSessions).toBe(3); expect(r.focusUnassigned).toBe(30);
    expect(r.focusByCourse).toEqual([{ courseId: 'c1', minutes: 75 }]);
  });
  it('recommends a study session before an exam when little focus is recorded, and explains why', () => {
    const r = run({ events: [exam], tasks: [task('t', { courseId: 'c1', dueAt: at(2026, 8, 9) })], focus: [sess('f', at(2026, 8, 4), 30, 'c1')] });
    const rec = r.recommendations.find((x) => x.id === 'prep-e1')!;
    expect(rec.text).toContain('Midterm'); expect(rec.text).toContain('in 4 days');
    expect(rec.why).toContain('30 minutes'); expect(rec.why).toContain('1 open task');
  });
  it('says nothing when preparation looks sufficient', () => {
    const r = run({ events: [exam], focus: [sess('f', at(2026, 8, 4), 150, 'c1')] });
    expect(r.recommendations.filter((x) => x.id.startsWith('prep-'))).toHaveLength(0);
  });
});
