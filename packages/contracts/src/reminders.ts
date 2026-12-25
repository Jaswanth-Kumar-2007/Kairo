import type { AcademicEvent, Reminder, Task, TimetableEntry } from './schemas';
import { SCHEMA_VERSION } from './schemas';
import { addDays, zonedParts, zonedToEpoch } from './time';

const base = (id: string, now: number, deviceId: string, prev?: Reminder) => ({
  id, schemaVersion: SCHEMA_VERSION as 1, createdAt: prev?.createdAt ?? now, updatedAt: now,
  rev: (prev?.rev ?? -1) + 1, deletedAt: null, lastWriterDeviceId: deviceId,
});

function offsetLabel(min: number): string {
  if (min === 0) return 'Due now';
  if (min % 1440 === 0) return `Due in ${min / 1440} day${min === 1440 ? '' : 's'}`;
  if (min % 60 === 0) return `Due in ${min / 60} hour${min === 60 ? '' : 's'}`;
  return `Due in ${min} min`;
}

/** Deterministic reminder ids make planning idempotent: the same input always targets the same docs. */
export const taskReminderId = (taskId: string, offsetMin: number) => `t_${taskId}_${offsetMin}`;
export const eventReminderId = (eventId: string, offsetMin: number) => `e_${eventId}_${offsetMin}`;
export const classReminderId = (entryId: string) => `c_${entryId}`;

export function planTaskReminders(task: Task, tz: string, now: number, deviceId: string): Reminder[] {
  if (task.deletedAt || task.dueAt == null || task.status === 'completed' || task.status === 'cancelled' || task.status === 'deferred') return [];
  const out: Reminder[] = [];
  for (const off of new Set(task.reminderOffsetsMin)) {
    const fireAtUtc = task.dueAt - off * 60000;
    if (fireAtUtc <= now) continue;
    out.push({
      ...base(taskReminderId(task.id, off), now, deviceId),
      source: { type: 'task', id: task.id }, title: task.title, body: offsetLabel(off),
      fireAtUtc, tz, state: 'scheduled', weekly: null,
    });
  }
  return out;
}

export function planEventReminders(ev: AcademicEvent, tz: string, now: number, deviceId: string): Reminder[] {
  if (ev.deletedAt) return [];
  const out: Reminder[] = [];
  for (const off of new Set(ev.reminderOffsetsMin)) {
    const fireAtUtc = ev.startAt - off * 60000;
    if (fireAtUtc <= now) continue;
    out.push({
      ...base(eventReminderId(ev.id, off), now, deviceId),
      source: { type: 'event', id: ev.id }, title: ev.title,
      body: off === 0 ? `${ev.kind} starts now` : `${ev.kind} in ${off >= 60 && off % 60 === 0 ? off / 60 + ' h' : off + ' min'}`,
      fireAtUtc, tz, state: 'scheduled', weekly: null,
    });
  }
  return out;
}

/** Next weekly occurrence strictly after `now` of a timetable slot, minus the lead time. */
export function nextClassFire(entry: Pick<TimetableEntry, 'weekday' | 'startMin'>, leadMin: number, tz: string, now: number): number {
  const p = zonedParts(now, tz);
  for (let i = 0; i <= 8; i++) {
    const day = addDays(now, i, tz);
    const dp = zonedParts(day, tz);
    if (dp.isoWeekday !== entry.weekday) continue;
    const start = zonedToEpoch(dp.year, dp.month, dp.day, Math.floor(entry.startMin / 60), entry.startMin % 60, tz);
    const fire = start - leadMin * 60000;
    if (fire > now) return fire;
  }
  void p;
  return addDays(now, 7, tz);
}

/** `window` is the semester's span: no reminder before it starts (the first one is the first class of the term) and none once it has ended. */
export function planClassReminder(entry: TimetableEntry, courseLabel: string, now: number, deviceId: string, window?: { startMs: number; endMs: number } | null): Reminder[] {
  if (entry.deletedAt || entry.remindBeforeMin == null || entry.kind === 'break') return [];
  const fireAtUtc = nextClassFire(entry, entry.remindBeforeMin, entry.tz, window ? Math.max(now, window.startMs - 1) : now);
  if (window && fireAtUtc >= window.endMs) return [];
  const hh = String(Math.floor(entry.startMin / 60)).padStart(2, '0');
  const mm = String(entry.startMin % 60).padStart(2, '0');
  return [{
    ...base(classReminderId(entry.id), now, deviceId),
    source: { type: 'class', id: entry.id }, title: courseLabel || entry.title,
    body: `${entry.kind} at ${hh}:${mm}${entry.room ? ' · ' + entry.room : ''}`,
    fireAtUtc, tz: entry.tz, state: 'scheduled',
    weekly: { weekday: entry.weekday, startMin: entry.startMin, leadMin: entry.remindBeforeMin },
  }];
}

export interface ReminderDiff { upsert: Reminder[]; cancel: string[] }

/**
 * Computes the writes needed to make stored reminders for one source match the desired set.
 * Unchanged reminders are left alone (no needless writes against the Spark quota).
 */
export function diffReminders(existing: Reminder[], desired: Reminder[], now: number, deviceId: string): ReminderDiff {
  const have = new Map(existing.map((r) => [r.id, r]));
  const want = new Map(desired.map((r) => [r.id, r]));
  const upsert: Reminder[] = [];
  for (const d of desired) {
    const e = have.get(d.id);
    const live = e && e.state !== 'cancelled' && e.state !== 'completed';
    if (live && e.fireAtUtc === d.fireAtUtc && e.title === d.title && e.body === d.body && e.tz === d.tz &&
        JSON.stringify(e.weekly) === JSON.stringify(d.weekly)) continue;
    upsert.push(e ? { ...d, createdAt: e.createdAt, rev: e.rev + 1, updatedAt: now, lastWriterDeviceId: deviceId } : d);
  }
  const cancel = existing
    .filter((e) => !want.has(e.id) && e.state !== 'cancelled' && e.state !== 'completed')
    .map((e) => e.id);
  return { upsert, cancel };
}
