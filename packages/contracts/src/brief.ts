import type { FocusSession, Goal, Task } from './schemas';
import { goalProgress } from './domain';
import { addDays, startOfDay } from './time';

export type GoalPaceState = 'achieved' | 'dropped' | 'paused' | 'no_tasks' | 'no_target' | 'ahead' | 'on_track' | 'behind' | 'overdue';

export interface GoalPace {
  goalId: string;
  title: string;
  pct: number;
  state: GoalPaceState;
  /** whole days until the target date (negative when past); null without a target */
  daysLeft: number | null;
  linkedTotal: number;
  linkedDone: number;
  /** open linked tasks whose deadline has passed */
  overdueTasks: number;
  /** the open linked task to do next: earliest deadline, then oldest */
  nextTask: Task | null;
  /** a plain sentence with the numbers behind the state */
  why: string;
}

const MS_DAY = 86_400_000;

/** Is a goal keeping up? Compares progress with how much of the time between creating the goal and its target date has passed. No hidden score. */
export function goalPace(goal: Goal, tasks: Task[], now: number): GoalPace {
  const linked = tasks.filter((t) => t.goalId === goal.id && !t.deletedAt && t.status !== 'cancelled');
  const open = linked.filter((t) => t.status === 'not_started' || t.status === 'in_progress');
  const done = linked.filter((t) => t.status === 'completed').length;
  const pct = goalProgress(goal, tasks);
  const overdueTasks = open.filter((t) => t.dueAt != null && t.dueAt < now).length;
  const nextTask = [...open].sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity) || a.createdAt - b.createdAt)[0] ?? null;
  const daysLeft = goal.targetDate == null ? null : Math.ceil((goal.targetDate - now) / MS_DAY);
  const base = { goalId: goal.id, title: goal.title, pct, daysLeft, linkedTotal: linked.length, linkedDone: done, overdueTasks, nextTask };
  if (goal.status === 'achieved' || pct >= 100) return { ...base, state: 'achieved', why: 'All of its work is done.' };
  if (goal.status === 'dropped') return { ...base, state: 'dropped', why: 'You marked this goal as dropped.' };
  if (goal.status === 'paused') return { ...base, state: 'paused', why: 'You paused this goal.' };
  if (goal.targetDate == null) return { ...base, state: linked.length === 0 ? 'no_tasks' : 'no_target', why: linked.length === 0 ? 'It has no linked tasks and no target date, so there is nothing to measure yet.' : `${done} of ${linked.length} linked tasks are done. Add a target date to see whether you are on pace.` };
  if (goal.targetDate < now) return { ...base, state: 'overdue', why: `The target date passed ${Math.abs(daysLeft!)} day${Math.abs(daysLeft!) === 1 ? '' : 's'} ago and it is ${pct}% done.` };
  if (linked.length === 0 && goal.manualProgress === 0) return { ...base, state: 'no_tasks', why: `${daysLeft} day${daysLeft === 1 ? '' : 's'} left and no linked tasks yet. Link or add tasks so progress can be tracked.` };
  const span = Math.max(MS_DAY, goal.targetDate - goal.createdAt);
  const expected = Math.min(100, Math.max(0, Math.round(((now - goal.createdAt) / span) * 100)));
  const state: GoalPaceState = pct >= expected + 10 ? 'ahead' : pct >= expected - 15 ? 'on_track' : 'behind';
  return { ...base, state, why: `${pct}% done with ${expected}% of the time used (${daysLeft} day${daysLeft === 1 ? '' : 's'} left)${overdueTasks ? `; ${overdueTasks} linked task${overdueTasks === 1 ? ' is' : 's are'} overdue` : ''}.` };
}

export interface DailyBrief {
  /** open tasks due today or already overdue, soonest first */
  today: Task[];
  overdueCount: number;
  doneToday: number;
  goals: GoalPace[];
  yesterday: {
    /** completed tasks yesterday */
    completed: number;
    /** tasks that were due yesterday and are still open */
    missed: number;
    focusMinutes: number;
    focusSessions: number;
    /** focus blocks ended early: the only distraction signal Kairo records. It never records what you did instead. */
    stoppedEarly: number;
  };
  /** three to four plain lines built only from the numbers above */
  summary: string[];
}

export interface BriefInput { now: number; tz: string; tasks: Task[]; goals: Goal[]; focus: FocusSession[] }

/** Everything for the home "Today" box, computed on this device from data already in your account. Nothing is sent anywhere. */
export function dailyBrief({ now, tz, tasks, goals, focus }: BriefInput): DailyBrief {
  const live = tasks.filter((t) => !t.deletedAt && t.status !== 'cancelled');
  const open = live.filter((t) => t.status === 'not_started' || t.status === 'in_progress');
  const t0 = startOfDay(now, tz), t1 = addDays(t0, 1, tz), y0 = addDays(t0, -1, tz);
  const today = open.filter((t) => t.dueAt != null && t.dueAt < t1).sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0));
  const overdueCount = open.filter((t) => t.dueAt != null && t.dueAt < now).length;
  const doneToday = live.filter((t) => t.status === 'completed' && (t.completedAt ?? 0) >= t0).length;
  const paced = goals.filter((g) => !g.deletedAt && g.status === 'active').map((g) => goalPace(g, tasks, now))
    .sort((a, b) => rank(a.state) - rank(b.state) || (a.daysLeft ?? 1e9) - (b.daysLeft ?? 1e9)).slice(0, 4);
  const yFocus = focus.filter((f) => !f.deletedAt && f.endedAt >= y0 && f.endedAt < t0);
  const yMin = yFocus.reduce((n, f) => n + Math.max(0, Math.round((f.endedAt - f.startedAt) / 60_000)), 0);
  const yesterday = {
    completed: live.filter((t) => t.status === 'completed' && (t.completedAt ?? 0) >= y0 && (t.completedAt ?? 0) < t0).length,
    missed: open.filter((t) => t.dueAt != null && t.dueAt >= y0 && t.dueAt < t0).length,
    focusMinutes: yMin, focusSessions: yFocus.length, stoppedEarly: yFocus.filter((f) => !f.completed).length,
  };
  const lines: string[] = [];
  const dueToday = today.filter((t) => (t.dueAt ?? 0) >= t0).length;
  lines.push(today.length === 0 ? 'Nothing is due today.' : `${dueToday} task${dueToday === 1 ? '' : 's'} due today${overdueCount ? `, ${overdueCount} overdue` : ''}.`);
  const worst = paced.find((g) => g.state === 'behind' || g.state === 'overdue') ?? paced[0];
  if (worst) lines.push(worst.state === 'behind' || worst.state === 'overdue' ? `Goal "${worst.title}" needs attention: ${worst.why}` : `Goal "${worst.title}": ${worst.why}`);
  else lines.push('No active goals yet.');
  if (yesterday.focusSessions === 0 && yesterday.completed === 0) lines.push('Yesterday: nothing was recorded.');
  else lines.push(`Yesterday: ${yesterday.completed} task${yesterday.completed === 1 ? '' : 's'} done, ${yMin} min of focus${yesterday.missed ? `, ${yesterday.missed} missed deadline${yesterday.missed === 1 ? '' : 's'}` : ''}.`);
  if (yesterday.stoppedEarly > 0) lines.push(`${yesterday.stoppedEarly} focus block${yesterday.stoppedEarly === 1 ? ' was' : 's were'} stopped early yesterday. Try a shorter block today.`);
  return { today, overdueCount, doneToday, goals: paced, yesterday, summary: lines.slice(0, 4) };
}
const rank = (s: GoalPaceState) => ({ overdue: 0, behind: 1, no_tasks: 2, no_target: 3, on_track: 4, ahead: 5, paused: 6, achieved: 7, dropped: 8 })[s];
