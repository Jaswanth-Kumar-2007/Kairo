import { classesInSession, goalProgress, zonedParts, type AssistantContext } from '@kairo/contracts';
import type { DataState } from '../data/types';
import { minToHHMM, toInputDateTime, WEEKDAYS_LONG } from './format';

const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3));
const dayName = (ms: number, tz: string) => WEEKDAYS_LONG[zonedParts(ms, tz).isoWeekday - 1]!;

/**
 * A compact, bounded snapshot of what the assistant may see. Only open tasks, this week's classes, near events,
 * active goals and a few notes that match the question are included; files are never sent, only note text.
 */
export function buildAssistantContext(state: DataState, now: number, query: string): AssistantContext {
  const tz = state.prefs.timezone;
  const courseName = (id: string | null) => { const c = state.courses.find((x) => x.id === id); return c ? (c.code || c.name) : null; };

  const tasks = state.tasks
    .filter((t) => t.status === 'not_started' || t.status === 'in_progress' || t.status === 'deferred')
    .sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity))
    .slice(0, 40)
    .map((t) => ({ id: t.id, title: t.title.slice(0, 120), dueLocal: t.dueAt ? toInputDateTime(t.dueAt, tz) : null, dueDay: t.dueAt ? dayName(t.dueAt, tz) : null, priority: t.priority, status: t.status, course: courseName(t.courseId) }));

  const classes = classesInSession(state.entries, state.courses, state.semesters, now, tz).filter((e) => e.kind !== 'break').slice(0, 60)
    .map((e) => ({ day: WEEKDAYS_LONG[e.weekday - 1]!, start: minToHHMM(e.startMin), end: minToHHMM(e.endMin), title: e.title.slice(0, 80), room: e.room }));

  const events = state.events.filter((e) => e.startAt >= now - 86_400_000 && e.startAt <= now + 21 * 86_400_000).sort((a, b) => a.startAt - b.startAt).slice(0, 20)
    .map((e) => ({ title: e.title.slice(0, 100), kind: e.kind, startLocal: toInputDateTime(e.startAt, tz) }));

  const goals = state.goals.filter((g) => g.status === 'active').slice(0, 15).map((g) => ({ title: g.title.slice(0, 100), progress: goalProgress(g, state.tasks) }));

  const q = words(query);
  const notes = q.size === 0 ? [] : state.vault.filter((v) => v.kind === 'note')
    .map((v) => ({ v, score: [...words(`${v.title} ${v.body} ${v.tags.join(' ')}`)].filter((w) => q.has(w)).length }))
    .filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 5)
    .map(({ v }) => ({ title: v.title.slice(0, 100), snippet: v.body.slice(0, 300) }));

  return { nowLocal: toInputDateTime(now, tz), weekday: dayName(now, tz), tz, tasks, classes, events, goals, notes };
}
