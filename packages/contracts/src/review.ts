import type { AcademicEvent, Course, FocusSession, Goal, Task } from './schemas';
import { addDays, startOfDay, zonedParts } from './time';

/** A suggestion with the facts it is based on, so the user can check it. Kairo never acts on these by itself. */
export interface Recommendation {
  id: string;
  text: string;
  /** the recorded data this is based on */
  why: string;
  courseId: string | null;
  link: '/tasks' | '/focus' | '/planner' | '/grades';
}

export interface WeeklyReview {
  /** Monday 00:00 of the current week, and now */
  weekStartMs: number;
  nowMs: number;
  completed: number;
  /** tasks completed per ISO weekday (index 0 = Monday) */
  completedByDay: number[];
  overdue: Task[];
  dueNext7: Task[];
  upcomingAcademic: AcademicEvent[];
  focusMinutes: number;
  focusSessions: number;
  /** minutes of recorded focus per course this week (only sessions linked to a course) */
  focusByCourse: { courseId: string; minutes: number }[];
  /** focus minutes not linked to any course */
  focusUnassigned: number;
  goalsActive: number;
  goalsAchievedThisWeek: number;
  recommendations: Recommendation[];
}

export interface ReviewInput { now: number; tz: string; tasks: Task[]; events: AcademicEvent[]; courses: Course[]; goals: Goal[]; focus: FocusSession[]; }

const DAY = 86_400_000;
const live = <T extends { deletedAt: number | null }>(xs: T[]) => xs.filter((x) => !x.deletedAt);
const open = (t: Task) => t.status !== 'completed' && t.status !== 'cancelled';

/**
 * What happened this week and what needs attention. Everything is counted from recorded data (completed tasks, saved focus
 * sessions, deadlines); there is no score and no guess. Each recommendation lists the numbers it was built from.
 */
export function weeklyReview(i: ReviewInput): WeeklyReview {
  const tasks = live(i.tasks); const events = live(i.events); const courses = live(i.courses); const goals = live(i.goals); const focus = live(i.focus);
  const weekStartMs = addDays(startOfDay(i.now, i.tz), 1 - zonedParts(i.now, i.tz).isoWeekday, i.tz);
  const inWeek = (ms: number | null) => ms != null && ms >= weekStartMs && ms <= i.now;

  const doneThisWeek = tasks.filter((t) => t.status === 'completed' && inWeek(t.completedAt));
  const completedByDay = [0, 0, 0, 0, 0, 0, 0];
  doneThisWeek.forEach((t) => { completedByDay[zonedParts(t.completedAt!, i.tz).isoWeekday - 1]! += 1; });

  const overdue = tasks.filter((t) => open(t) && t.dueAt != null && t.dueAt < i.now).sort((a, b) => a.dueAt! - b.dueAt!);
  const dueNext7 = tasks.filter((t) => open(t) && t.dueAt != null && t.dueAt >= i.now && t.dueAt < i.now + 7 * DAY).sort((a, b) => a.dueAt! - b.dueAt!);
  const upcomingAcademic = events.filter((e) => ['exam', 'quiz', 'assignment'].includes(e.kind) && e.startAt >= i.now && e.startAt < i.now + 14 * DAY).sort((a, b) => a.startAt - b.startAt);

  const sessions = focus.filter((f) => inWeek(f.startedAt));
  const minutes = (f: FocusSession) => Math.max(0, Math.round((f.endedAt - f.startedAt) / 60_000));
  const per = new Map<string, number>();
  let unassigned = 0;
  sessions.forEach((f) => { if (f.courseId) per.set(f.courseId, (per.get(f.courseId) ?? 0) + minutes(f)); else unassigned += minutes(f); });
  const focusMinutes = sessions.reduce((n, f) => n + minutes(f), 0);

  const name = (id: string | null) => { const c = courses.find((x) => x.id === id); return c ? (c.code ? `${c.code} ` : '') + c.name : 'this course'; };
  const rec: Recommendation[] = [];
  for (const e of upcomingAcademic.filter((x) => x.kind !== 'assignment' && x.courseId)) {
    const mins = per.get(e.courseId!) ?? 0;
    const openTasks = tasks.filter((t) => open(t) && t.courseId === e.courseId).length;
    const days = Math.max(0, Math.ceil((e.startAt - i.now) / DAY));
    if (mins < 120) rec.push({ id: `prep-${e.id}`, courseId: e.courseId, link: '/focus', text: `${e.title} (${name(e.courseId)}) is ${days === 0 ? 'today' : `in ${days} day${days === 1 ? '' : 's'}`}. Consider a study session for it.`,
      why: `${mins} minutes of focus recorded for this course this week (less than 120), ${openTasks} open task${openTasks === 1 ? '' : 's'} linked to it, and the ${e.kind} is on ${new Date(e.startAt).toISOString().slice(0, 10)}.` });
  }
  if (overdue.length) rec.push({ id: 'overdue', courseId: null, link: '/tasks', text: `${overdue.length} task${overdue.length === 1 ? ' is' : 's are'} overdue. The oldest is "${overdue[0]!.title}".`, why: `Open tasks with a deadline before now: ${overdue.length}.` });
  const idle = courses.filter((c) => !per.has(c.id) && tasks.some((t) => open(t) && t.courseId === c.id && t.dueAt != null && t.dueAt < i.now + 7 * DAY));
  idle.slice(0, 2).forEach((c) => rec.push({ id: `idle-${c.id}`, courseId: c.id, link: '/focus', text: `${name(c.id)} has tasks due within a week and no focus time recorded this week.`, why: `0 focus minutes linked to this course since Monday; ${tasks.filter((t) => open(t) && t.courseId === c.id && t.dueAt != null && t.dueAt < i.now + 7 * DAY).length} linked open task(s) due within 7 days. (Focus sessions only count when started with a course.)` }));

  return {
    weekStartMs, nowMs: i.now, completed: doneThisWeek.length, completedByDay, overdue, dueNext7, upcomingAcademic,
    focusMinutes, focusSessions: sessions.length, focusByCourse: [...per].map(([courseId, m]) => ({ courseId, minutes: m })).sort((a, b) => b.minutes - a.minutes), focusUnassigned: unassigned,
    goalsActive: goals.filter((g) => g.status === 'active').length, goalsAchievedThisWeek: goals.filter((g) => g.status === 'achieved' && inWeek(g.updatedAt)).length,
    recommendations: rec,
  };
}
