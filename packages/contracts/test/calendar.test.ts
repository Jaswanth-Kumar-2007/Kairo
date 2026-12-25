import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION, calendarItems, zonedToEpoch, type AcademicEvent, type Course, type Goal, type Semester, type Task, type TimetableEntry } from '../src';

const TZ = 'Asia/Kolkata';
const at = (y: number, m: number, d: number, h = 0, mi = 0) => zonedToEpoch(y, m, d, h, mi, TZ);
const base = { schemaVersion: SCHEMA_VERSION, createdAt: 0, updatedAt: 0, rev: 0, deletedAt: null, lastWriterDeviceId: 'd' };
const sem: Semester = { id: 's1', name: 'Sem 1', startDate: '2026-08-03', endDate: '2026-08-30', isCurrent: true, ...base };
const course: Course = { id: 'c1', semesterId: 's1', code: 'CS201', name: 'Data Structures', credits: 4, faculty: '', color: '#e0561b', ...base };
const loose: Course = { ...course, id: 'c2', semesterId: null, code: 'HU101', name: 'Ethics' };
const cls = (id: string, courseId: string | null, weekday: number, startMin: number, endMin: number): TimetableEntry => ({ id, courseId, title: id, kind: 'lecture', weekday, startMin, endMin, room: 'A1', faculty: '', remindBeforeMin: 10, tz: TZ, ...base });
const task = (id: string, dueAt: number | null, status: Task['status'] = 'not_started'): Task => ({ id, title: id, notes: '', priority: 'medium', status, categoryId: null, courseId: 'c1', goalId: null, dueAt, estimateMin: null, recurrence: null, completedAt: null, tags: [], ...base } as unknown as Task);

describe('calendar', () => {
  // four classes on Monday, repeating every week of the semester only
  const entries = [cls('m1', 'c1', 1, 540, 600), cls('m2', 'c1', 1, 660, 720), cls('m3', 'c1', 1, 840, 900), cls('m4', 'c1', 1, 960, 1020)];
  const run = (fromMs: number, toMs: number, extra: Partial<Parameters<typeof calendarItems>[0]> = {}) => calendarItems({ fromMs, toMs, tz: TZ, tasks: [], entries, events: [], courses: [course, loose], semesters: [sem], ...extra });

  it('shows all four Monday classes on every Monday of the semester and nowhere else', () => {
    const mondays = [3, 10, 17, 24].map((d) => run(at(2026, 8, d), at(2026, 8, d + 1)).filter((x) => x.kind === 'class'));
    mondays.forEach((day) => expect(day.map((x) => x.refId)).toEqual(['m1', 'm2', 'm3', 'm4']));
    expect(run(at(2026, 8, 4), at(2026, 8, 5)).filter((x) => x.kind === 'class')).toHaveLength(0);        // Tuesday
    expect(run(at(2026, 7, 27), at(2026, 7, 28)).filter((x) => x.kind === 'class')).toHaveLength(0);     // Monday before the semester starts
    expect(run(at(2026, 8, 31), at(2026, 9, 1)).filter((x) => x.kind === 'class')).toHaveLength(0);      // Monday after it ends
    expect(run(at(2026, 8, 3), at(2026, 8, 4)).filter((x) => x.kind === 'class')[1]!.startMs).toBe(at(2026, 8, 3, 11));                    // 11:00
  });
  it('the last day of the semester is included', () => {
    const ent = [cls('sun', 'c1', 7, 600, 660)];
    expect(run(at(2026, 8, 30), at(2026, 8, 31), { entries: ent }).filter((x) => x.kind === 'class')).toHaveLength(1);
  });
  it('a class with no semester repeats every week', () => {
    const ent = [cls('free', 'c2', 3, 600, 660)];
    expect(run(at(2027, 3, 1), at(2027, 3, 15), { entries: ent }).filter((x) => x.kind === 'class')).toHaveLength(2);
  });
  it('deleted classes are skipped; tasks, events, holidays, goals and semester edges appear on their day', () => {
    const ev = (id: string, kind: AcademicEvent['kind'], startAt: number): AcademicEvent => ({ id, courseId: 'c1', title: id, kind, startAt, endAt: null, location: 'Hall', notes: '', reminderOffsetsMin: [], ...base });
    const goal: Goal = { id: 'g1', title: 'Finish DSA', description: '', category: 'academics', targetDate: at(2026, 8, 12, 15), status: 'active', manualProgress: 40, ...base } as unknown as Goal;
    const items = run(at(2026, 8, 3), at(2026, 8, 13), {
      entries: [...entries, { ...cls('gone', 'c1', 1, 100, 200), deletedAt: 5 }],
      tasks: [task('t1', at(2026, 8, 5, 18)), task('t2', at(2026, 8, 5, 20), 'completed'), task('t3', at(2026, 8, 5, 21), 'cancelled'), task('later', at(2026, 9, 1))],
      events: [ev('midterm', 'exam', at(2026, 8, 10, 9)), ev('diwali', 'holiday', at(2026, 8, 11))], goals: [goal],
    });
    expect(items.filter((x) => x.refId === 'gone')).toHaveLength(0);
    expect(items.filter((x) => x.kind === 'task').map((x) => [x.refId, x.done])).toEqual([['t1', false], ['t2', true]]);
    expect(items.find((x) => x.kind === 'exam')?.detail).toContain('CS201 Data Structures');
    expect(items.find((x) => x.kind === 'holiday')?.allDay).toBe(true);
    expect(items.some((x) => x.kind === 'goal' && x.title.includes('Finish DSA'))).toBe(true);
    expect(items.find((x) => x.kind === 'semester')?.title).toBe('Sem 1 begins');
    expect([...items].sort((a, b) => a.startMs - b.startMs)).toEqual(items);                          // already in time order
  });
});
