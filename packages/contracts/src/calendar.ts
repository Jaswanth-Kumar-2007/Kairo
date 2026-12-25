import type { AcademicEvent, Course, Goal, Semester, Task, TimetableEntry } from './schemas';
import { addDays, startOfDay, zonedParts, zonedToEpoch } from './time';
import { entrySemester, semesterWindow } from './semesters';

export type CalendarKind = 'class' | 'exam' | 'quiz' | 'assignment' | 'event' | 'holiday' | 'task' | 'goal' | 'semester';

/** One thing to draw on the calendar. Built from the user's own data; nothing here is stored. */
export interface CalendarItem {
  key: string;
  kind: CalendarKind;
  title: string;
  startMs: number;
  /** null for a point in time or an all-day item */
  endMs: number | null;
  allDay: boolean;
  courseId: string | null;
  /** id of the task, event, class or goal it came from */
  refId: string;
  done: boolean;
  detail: string;
}

export interface CalendarInput {
  /** inclusive start of the range */ fromMs: number;
  /** exclusive end of the range */ toMs: number;
  tz: string;
  tasks: Task[];
  entries: TimetableEntry[];
  events: AcademicEvent[];
  courses: Course[];
  semesters: Semester[];
  goals?: Goal[];
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Everything that happens between `fromMs` and `toMs`, sorted by time.
 * Weekly classes repeat on their weekday, every week, but only inside their semester (a class whose course belongs to a
 * semester appears from that semester's first day to its last day; a class with no semester appears every week).
 */
export function calendarItems(i: CalendarInput): CalendarItem[] {
  const out: CalendarItem[] = [];
  const live = <T extends { deletedAt: number | null }>(xs: T[]) => xs.filter((x) => !x.deletedAt);
  const course = (id: string | null) => i.courses.find((c) => c.id === id);
  const label = (id: string | null) => { const c = course(id); return c ? (c.code ? `${c.code} ` : '') + c.name : ''; };

  // weekly classes
  const entries = live(i.entries);
  for (let day = startOfDay(i.fromMs, i.tz); day < i.toMs; day = addDays(day, 1, i.tz)) {
    const p = zonedParts(day, i.tz);
    for (const e of entries) {
      if (e.weekday !== p.isoWeekday) continue;
      const sem = entrySemester(e, i.courses, i.semesters);
      if (sem) { const w = semesterWindow(sem, i.tz); if (day < w.startMs || day >= w.endMs) continue; }
      const startMs = zonedToEpoch(p.year, p.month, p.day, Math.floor(e.startMin / 60), e.startMin % 60, i.tz);
      const endMs = zonedToEpoch(p.year, p.month, p.day, Math.floor(e.endMin / 60) % 24, e.endMin % 60, i.tz) + (e.endMin >= 1440 ? 86_400_000 : 0);
      if (endMs <= i.fromMs || startMs >= i.toMs) continue;
      out.push({ key: `class-${e.id}-${p.year}${pad(p.month)}${pad(p.day)}`, kind: 'class', title: e.title, startMs, endMs, allDay: false, courseId: e.courseId, refId: e.id, done: false,
        detail: [label(e.courseId), e.kind, e.room && `Room ${e.room}`, e.faculty].filter(Boolean).join(' · ') });
    }
  }

  // exams, quizzes, assignments, events, holidays
  for (const ev of live(i.events)) {
    const endMs = ev.endAt ?? null;
    if ((endMs ?? ev.startAt) < i.fromMs || ev.startAt >= i.toMs) continue;
    out.push({ key: `event-${ev.id}`, kind: ev.kind === 'holiday' ? 'holiday' : ev.kind, title: ev.title, startMs: ev.startAt, endMs, allDay: ev.kind === 'holiday', courseId: ev.courseId, refId: ev.id, done: false,
      detail: [label(ev.courseId), ev.location, ev.notes].filter(Boolean).join(' · ') });
  }

  // tasks with a deadline (finished ones stay visible, struck through)
  for (const t of live(i.tasks)) {
    if (t.dueAt == null || t.dueAt < i.fromMs || t.dueAt >= i.toMs || t.status === 'cancelled') continue;
    out.push({ key: `task-${t.id}`, kind: 'task', title: t.title, startMs: t.dueAt, endMs: null, allDay: false, courseId: t.courseId, refId: t.id, done: t.status === 'completed', detail: [label(t.courseId), `${t.priority} priority`].filter(Boolean).join(' · ') });
  }

  // semester boundaries and goal target dates, as all-day markers
  for (const s of live(i.semesters)) {
    const w = semesterWindow(s, i.tz);
    if (w.startMs >= i.fromMs && w.startMs < i.toMs) out.push({ key: `sem-start-${s.id}`, kind: 'semester', title: `${s.name} begins`, startMs: w.startMs, endMs: null, allDay: true, courseId: null, refId: s.id, done: false, detail: `${s.startDate} to ${s.endDate}` });
    const last = addDays(w.endMs, -1, i.tz);
    if (last >= i.fromMs && last < i.toMs) out.push({ key: `sem-end-${s.id}`, kind: 'semester', title: `${s.name} ends`, startMs: startOfDay(last, i.tz), endMs: null, allDay: true, courseId: null, refId: s.id, done: false, detail: `${s.startDate} to ${s.endDate}` });
  }
  for (const g of live(i.goals ?? [])) {
    if (g.targetDate == null || g.targetDate < i.fromMs || g.targetDate >= i.toMs || g.status === 'dropped') continue;
    out.push({ key: `goal-${g.id}`, kind: 'goal', title: `Goal: ${g.title}`, startMs: startOfDay(g.targetDate, i.tz), endMs: null, allDay: true, courseId: null, refId: g.id, done: g.status === 'achieved', detail: `${g.manualProgress}% done` });
  }
  return out.sort((a, b) => a.startMs - b.startMs || Number(b.allDay) - Number(a.allDay) || a.title.localeCompare(b.title));
}
