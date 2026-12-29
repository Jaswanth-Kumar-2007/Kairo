import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION, activeSemester, classOccursOn, classesInSession, entrySemester, planClassReminder, semesterOverlap, semesterPhase, semesterProblem, semesterWindow, zonedToEpoch, type Semester, type TimetableEntry } from '../src';

const TZ = 'Asia/Kolkata';
const sem = (id: string, name: string, startDate: string, endDate: string, isCurrent = false): Semester => ({ id, name, startDate, endDate, isCurrent, schemaVersion: SCHEMA_VERSION, createdAt: 0, updatedAt: 0, rev: 0, deletedAt: null, lastWriterDeviceId: 'd' });
const at = (y: number, m: number, d: number, h = 12) => zonedToEpoch(y, m, d, h, 0, TZ);
const S1 = sem('s1', 'Sem 1', '2026-08-01', '2026-11-30'), S2 = sem('s2', 'Sem 2', '2027-01-05', '2027-05-15', true);
const entry = (courseId: string | null, weekday = 1): TimetableEntry => ({ id: 'e1', courseId, title: 'Lecture', kind: 'lecture', weekday, startMin: 9 * 60, endMin: 10 * 60, room: '', faculty: '', remindBeforeMin: 10, tz: TZ, schemaVersion: SCHEMA_VERSION, createdAt: 0, updatedAt: 0, rev: 0, deletedAt: null, lastWriterDeviceId: 'd' });

describe('semesters', () => {
  it('phase uses calendar days, both ends included', () => {
    expect(semesterPhase(S1, at(2026, 7, 31, 23), TZ)).toBe('upcoming');
    expect(semesterPhase(S1, at(2026, 8, 1, 0), TZ)).toBe('active');
    expect(semesterPhase(S1, at(2026, 11, 30, 23), TZ)).toBe('active');
    expect(semesterPhase(S1, at(2026, 12, 1, 0), TZ)).toBe('ended');
  });
  it('the active semester follows the dates, falls back to the one marked current during a break', () => {
    expect(activeSemester([S1, S2], at(2026, 9, 1), TZ)?.id).toBe('s1');
    expect(activeSemester([S1, S2], at(2027, 2, 1), TZ)?.id).toBe('s2');
    expect(activeSemester([S1, S2], at(2026, 12, 25), TZ)?.id).toBe('s2'); // winter break: the marked one
    expect(activeSemester([], at(2026, 12, 25), TZ)).toBeNull();
    expect(activeSemester([{ ...S1, deletedAt: 1 }], at(2026, 9, 1), TZ)).toBeNull();
  });
  it('validates name, dates, end after start, duplicate names; reports overlaps', () => {
    expect(semesterProblem({ name: ' ', startDate: '2026-01-01', endDate: '2026-02-01' }, [])).toMatch(/Name/);
    expect(semesterProblem({ name: 'A', startDate: '', endDate: '2026-02-01' }, [])).toMatch(/dates/);
    expect(semesterProblem({ name: 'A', startDate: '2026-02-01', endDate: '2026-02-01' }, [])).toMatch(/after/);
    expect(semesterProblem({ name: 'sem 1', startDate: '2026-01-01', endDate: '2026-02-01' }, [S1])).toMatch(/already/);
    expect(semesterProblem({ name: 'sem 1', startDate: '2026-01-01', endDate: '2026-02-01' }, [S1], 's1')).toBeNull();
    expect(semesterOverlap({ startDate: '2026-11-01', endDate: '2027-01-10' }, [S1, S2]).map((s) => s.id)).toEqual(['s1', 's2']);
    expect(semesterOverlap({ startDate: '2026-12-01', endDate: '2027-01-04' }, [S1, S2])).toEqual([]);
  });
  it('window runs from the first day to the start of the day after the last', () => {
    const w = semesterWindow(S1, TZ);
    expect(w.startMs).toBe(at(2026, 8, 1, 0)); expect(w.endMs).toBe(at(2026, 12, 1, 0));
  });
  it('only classes of the running semester (and unscoped ones) are in session', () => {
    const courses = [{ id: 'c1', semesterId: 's1' }, { id: 'c2', semesterId: 's2' }, { id: 'c3', semesterId: null }];
    const es = ['c1', 'c2', 'c3', null].map((c, i) => ({ ...entry(c), id: `e${i}` }));
    const ids = (now: number) => classesInSession(es, courses, [S1, S2], now, TZ).map((e) => e.id);
    expect(ids(at(2026, 9, 1))).toEqual(['e0', 'e2', 'e3']);
    expect(ids(at(2027, 2, 1))).toEqual(['e1', 'e2', 'e3']);
    expect(ids(at(2026, 12, 25))).toEqual(['e2', 'e3']);
    expect(entrySemester(es[0]!, courses, [S1, S2])?.id).toBe('s1');
  });
  it('suppresses classes on holidays, outside their term and after their course is removed', () => {
    const e = entry('c1');
    const courses = [{ id: 'c1', semesterId: 's1', deletedAt: null }];
    const day = at(2026, 9, 7);
    const holiday = { id: 'h', schemaVersion: SCHEMA_VERSION, createdAt: 0, updatedAt: 0, rev: 0, lastWriterDeviceId: 'd',
      deletedAt: null, title: 'Break', kind: 'holiday' as const, courseId: null, startAt: at(2026, 9, 6), endAt: day, location: '', notes: '', reminderOffsetsMin: [] };
    expect(classOccursOn(e, day, TZ, courses, [S1], [])).toBe(true);
    expect(classOccursOn(e, day, TZ, courses, [S1], [holiday])).toBe(false);
    expect(classOccursOn(e, day, TZ, courses, [S1], [{ ...holiday, courseId: 'other' }])).toBe(true);
    expect(classOccursOn(e, day, TZ, [], [S1], [])).toBe(false);
    expect(classOccursOn(e, day, TZ, courses, [], [])).toBe(false);
    expect(classOccursOn(e, at(2026, 12, 7), TZ, courses, [S1], [])).toBe(false);
  });
  it('class reminders start with the term, stop when it ends, and are unchanged with no semester', () => {
    const e = entry('c2', 1); // Mondays 09:00, remind 10 min before
    const before = at(2026, 12, 25); // break: S2 starts 2027-01-05 (a Tuesday); first Monday is 2027-01-11
    const win = semesterWindow(S2, TZ);
    const r = planClassReminder(e, 'X', before, 'd', win)[0]!;
    expect(r.fireAtUtc).toBe(at(2027, 1, 11, 8) + 50 * 60000); // 08:50 on 11 Jan
    expect(planClassReminder(e, 'X', at(2027, 5, 14), 'd', win)).toHaveLength(0); // next Monday (17 May) is after the end (15 May)
    expect(planClassReminder(e, 'X', at(2027, 6, 1), 'd', win)).toHaveLength(0);
    const free = planClassReminder(e, 'X', at(2027, 6, 1), 'd', null);
    expect(free).toHaveLength(1);
    expect(planClassReminder(e, 'X', at(2027, 2, 1), 'd', win)).toHaveLength(1);
  });
});
