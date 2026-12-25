import type { Goal, Task, TaskStatus } from './schemas';
import { SCHEMA_VERSION } from './schemas';
import { nextOccurrence } from './recurrence';

export function newId(prefix = ''): string {
  // Client-generated, collision-resistant, sortable by time. Used as the Firestore doc id so that
  // retries of an offline create are idempotent.
  const t = Date.now().toString(36).padStart(9, '0');
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  const r = Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 10);
  return `${prefix}${t}${r}`;
}

export const OPEN_STATUSES: TaskStatus[] = ['not_started', 'in_progress'];
export const isOpen = (t: Pick<Task, 'status' | 'deletedAt'>) => !t.deletedAt && OPEN_STATUSES.includes(t.status);

export function newTask(input: Partial<Task> & { title: string }, deviceId: string, now = Date.now()): Task {
  return {
    id: input.id ?? newId('t'),
    schemaVersion: SCHEMA_VERSION, createdAt: now, updatedAt: now, rev: 0, deletedAt: null,
    lastWriterDeviceId: deviceId,
    title: input.title, description: input.description ?? '', categoryId: input.categoryId ?? 'general',
    subcategory: input.subcategory ?? '', priority: input.priority ?? 'medium', status: input.status ?? 'not_started',
    startAt: input.startAt ?? null, dueAt: input.dueAt ?? null, estimateMin: input.estimateMin ?? null,
    tags: input.tags ?? [], courseId: input.courseId ?? null, goalId: input.goalId ?? null,
    recurrence: input.recurrence ?? null, seriesId: input.seriesId ?? null,
    reminderOffsetsMin: input.reminderOffsetsMin ?? [], completedAt: null,
  };
}

export interface CompleteResult { completed: Task; next: Task | null }

/**
 * Completes a task. Recurring tasks spawn the next occurrence with a deterministic id
 * (`<series>_<dueAt>`), so completing the same occurrence on two devices yields one record.
 */
export function completeTask(task: Task, tz: string, deviceId: string, now = Date.now()): CompleteResult {
  const completed: Task = {
    ...task, status: 'completed', completedAt: now, updatedAt: now, rev: task.rev + 1, lastWriterDeviceId: deviceId,
  };
  if (!task.recurrence || task.dueAt == null) return { completed, next: null };
  const series = task.seriesId ?? task.id;
  let due = nextOccurrence(task.dueAt, task.recurrence, tz);
  let guard = 0;
  while (due <= now && guard++ < 1000) due = nextOccurrence(due, task.recurrence, tz); // skip missed occurrences
  const shift = due - task.dueAt;
  const next: Task = {
    ...newTask({
      ...task, id: `${series}_${due}`, seriesId: series, status: 'not_started',
      dueAt: due, startAt: task.startAt != null ? task.startAt + shift : null,
    }, deviceId, now),
  };
  return { completed: { ...completed, seriesId: series }, next };
}

export function reopenTask(task: Task, deviceId: string, now = Date.now()): Task {
  return { ...task, status: 'not_started', completedAt: null, updatedAt: now, rev: task.rev + 1, lastWriterDeviceId: deviceId };
}

/** Goal progress: derived from linked tasks when any exist, otherwise the manual value. */
export function goalProgress(goal: Goal, tasks: Pick<Task, 'goalId' | 'status' | 'deletedAt'>[]): number {
  if (goal.status === 'achieved') return 100;
  const linked = tasks.filter((t) => t.goalId === goal.id && !t.deletedAt && t.status !== 'cancelled');
  if (linked.length === 0) return goal.manualProgress;
  return Math.round((linked.filter((t) => t.status === 'completed').length / linked.length) * 100);
}

export interface TaskStats { total: number; completed: number; open: number; overdue: number; completedToday: number; completionRate: number }
export function taskStats(tasks: Task[], now: number, startOfToday: number): TaskStats {
  const live = tasks.filter((t) => !t.deletedAt && t.status !== 'cancelled');
  const completed = live.filter((t) => t.status === 'completed');
  const open = live.filter((t) => OPEN_STATUSES.includes(t.status));
  return {
    total: live.length, completed: completed.length, open: open.length,
    overdue: open.filter((t) => t.dueAt != null && t.dueAt < now).length,
    completedToday: completed.filter((t) => (t.completedAt ?? 0) >= startOfToday).length,
    completionRate: live.length ? Math.round((completed.length / live.length) * 100) : 0,
  };
}
