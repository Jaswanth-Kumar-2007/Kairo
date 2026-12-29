import { dayKey, zonedToEpoch } from './time';
import type { AcademicEvent, Course, Semester, TimetableEntry } from './schemas';

/** Where a semester is relative to today (dates are calendar days in the user's timezone, both ends included). */
export type SemesterPhase = 'upcoming' | 'active' | 'ended';
export function semesterPhase(s: Pick<Semester, 'startDate' | 'endDate'>, now: number, tz: string): SemesterPhase {
  const today = dayKey(now, tz);
  return today < s.startDate ? 'upcoming' : today > s.endDate ? 'ended' : 'active';
}

/** The semester that is running today. If two overlap, the one marked current wins. With none running, the one marked current (e.g. during a break). */
export function activeSemester<T extends Pick<Semester, 'startDate' | 'endDate' | 'isCurrent' | 'deletedAt'>>(semesters: T[], now: number, tz: string): T | null {
  const live = semesters.filter((s) => !s.deletedAt);
  const running = live.filter((s) => semesterPhase(s, now, tz) === 'active');
  return running.find((s) => s.isCurrent) ?? running[0] ?? live.find((s) => s.isCurrent) ?? null;
}

/** Why a semester cannot be saved as typed, or null. Overlap is allowed (some programmes run terms side by side) but reported by `semesterOverlap`. */
export function semesterProblem(input: Pick<Semester, 'name' | 'startDate' | 'endDate'>, others: Pick<Semester, 'id' | 'name' | 'deletedAt'>[], selfId?: string): string | null {
  if (!input.name.trim()) return 'Name the semester.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(input.endDate)) return 'Choose start and end dates.';
  if (input.endDate <= input.startDate) return 'The end date must be after the start date.';
  const dup = others.find((o) => !o.deletedAt && o.id !== selfId && o.name.trim().toLowerCase() === input.name.trim().toLowerCase());
  return dup ? `You already have a semester called “${dup.name}”.` : null;
}
export function semesterOverlap(input: Pick<Semester, 'startDate' | 'endDate'>, others: Pick<Semester, 'id' | 'name' | 'startDate' | 'endDate' | 'deletedAt'>[], selfId?: string) {
  return others.filter((o) => !o.deletedAt && o.id !== selfId && o.startDate <= input.endDate && input.startDate <= o.endDate);
}

/** The time span in which a semester's classes happen: from the start of its first day to the start of the day after its last day. */
export function semesterWindow(s: Pick<Semester, 'startDate' | 'endDate'>, tz: string): { startMs: number; endMs: number } {
  const at = (d: string, plus: number) => { const [y, m, day] = d.split('-').map(Number) as [number, number, number]; const t = new Date(Date.UTC(y, m - 1, day + plus)); return zonedToEpoch(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate(), 0, 0, tz); };
  return { startMs: at(s.startDate, 0), endMs: at(s.endDate, 1) };
}

/** The semester a class belongs to through its course, or null (no course, or a course with no semester). */
export function entrySemester(e: Pick<TimetableEntry, 'courseId'>, courses: Pick<Course, 'id' | 'semesterId'>[], semesters: Semester[]): Semester | null {
  const c = e.courseId ? courses.find((x) => x.id === e.courseId) : null;
  return c?.semesterId ? semesters.find((s) => s.id === c.semesterId && !s.deletedAt) ?? null : null;
}

/** Classes that are on the timetable today: those of the running semester, plus classes not tied to any semester. Past and future terms are left out. */
export function classesInSession<E extends Pick<TimetableEntry, 'courseId'>>(entries: E[], courses: Pick<Course, 'id' | 'semesterId'>[], semesters: Semester[], now: number, tz: string): E[] {
  return entries.filter((e) => { const s = entrySemester(e, courses, semesters); return !s || semesterPhase(s, now, tz) === 'active'; });
}

/** Checks a single local class date, including holidays and references to removed courses or terms. */
export function classOccursOn(
  entry: Pick<TimetableEntry, 'courseId'>,
  date: number,
  tz: string,
  courses: Pick<Course, 'id' | 'semesterId' | 'deletedAt'>[],
  semesters: Semester[],
  events: AcademicEvent[],
): boolean {
  const course = courses.find((c) => c.id === entry.courseId && !c.deletedAt);
  if (entry.courseId && !course) return false;
  if (course?.semesterId) {
    const semester = entrySemester(entry, courses, semesters);
    if (!semester || semesterPhase(semester, date, tz) !== 'active') return false;
  }
  const day = dayKey(date, tz);
  return !events.some((event) => {
    if (event.deletedAt || event.kind !== 'holiday' || (event.courseId && event.courseId !== entry.courseId)) return false;
    const first = dayKey(event.startAt, tz);
    const last = event.endAt == null ? first : dayKey(event.endAt, tz);
    return first <= day && day <= last;
  });
}
