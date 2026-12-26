import type { AcademicEvent, Task, TimetableEntry } from './schemas';
import type { FocusRun } from './focus';
import type { SiteKind } from './siteKinds';
import { zonedParts, zonedToEpoch, minutesSinceMidnight } from './time';

/**
 * Decision logic for the desktop companion (the mascot). Pure: everything is derived from data already
 * cached on the device, so reminders keep appearing offline. No OS notifications are involved.
 */
export const MASCOT_MOODS = ['idle', 'focused', 'working', 'upcoming', 'overdue', 'class', 'break', 'completed', 'celebrating', 'offline', 'sleeping', 'watching', 'listening', 'reading', 'laptop', 'angry', 'nudge', 'carried', 'waking', 'love', 'dizzy'] as const;
export type MascotMood = (typeof MASCOT_MOODS)[number];

/** What the foreground program says you are doing. Derived from the program's name only, never from window titles or content. */
export const ACTIVITY_KINDS = ['video', 'music', 'reading', 'working'] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
export const ACTIVITY_MOOD: Record<ActivityKind, MascotMood> = { video: 'watching', music: 'listening', reading: 'reading', working: 'laptop' };

export interface CompanionAlert {
  /** Stable per occurrence, so dismissing or snoozing one occurrence never hides the next one. */
  key: string;
  kind: 'task' | 'event' | 'class';
  refId: string;
  title: string;
  body: string;
  /** When the thing itself happens (due / starts). */
  at: number;
  overdue: boolean;
}

export interface AlertState { dismissed: Record<string, number>; snoozed: Record<string, number> }

export interface QuietHours { enabled: boolean; startMin: number; endMin: number }

/** Quiet hours may wrap past midnight (22:00 → 07:00). */
export function inQuietHours(q: QuietHours, now: number, tz: string): boolean {
  if (!q.enabled) return false;
  const m = minutesSinceMidnight(now, tz);
  return q.startMin <= q.endMin ? m >= q.startMin && m < q.endMin : m >= q.startMin || m < q.endMin;
}

const OVERDUE_NAG_MS = 24 * 3600_000;   // overdue things stop popping up after a day; the mascot still looks worried
const CLASS_LATE_MS = 10 * 60_000;      // a class bubble stays up to 10 min after it starts

const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Every alert whose lead time has been reached and that is still relevant, ignoring snooze/dismiss/quiet hours. */
export function activeAlerts(input: {
  now: number; tz: string; tasks: Task[]; events: AcademicEvent[]; entries: TimetableEntry[]; courseLabel?: (id: string | null) => string;
}): CompanionAlert[] {
  const { now, tz, tasks, events, entries } = input;
  const label = input.courseLabel ?? (() => '');
  const out: CompanionAlert[] = [];

  for (const t of tasks) {
    if (t.deletedAt || t.dueAt == null || t.reminderOffsetsMin.length === 0) continue;
    if (t.status === 'completed' || t.status === 'cancelled' || t.status === 'deferred') continue;
    const lead = Math.max(...t.reminderOffsetsMin) * 60_000;
    if (now < t.dueAt - lead || now > t.dueAt + OVERDUE_NAG_MS) continue;
    const overdue = now > t.dueAt;
    out.push({ key: `task:${t.id}:${t.dueAt}`, kind: 'task', refId: t.id, title: t.title, body: overdue ? 'Overdue' : `Due ${relative(t.dueAt - now)}`, at: t.dueAt, overdue });
  }
  for (const e of events) {
    if (e.deletedAt || e.reminderOffsetsMin.length === 0) continue;
    const lead = Math.max(...e.reminderOffsetsMin) * 60_000;
    if (now < e.startAt - lead || now > e.startAt + 15 * 60_000) continue;
    out.push({ key: `event:${e.id}:${e.startAt}`, kind: 'event', refId: e.id, title: e.title, body: now >= e.startAt ? `${e.kind} started` : `${e.kind} ${relative(e.startAt - now)}`, at: e.startAt, overdue: false });
  }
  const p = zonedParts(now, tz);
  for (const en of entries) {
    if (en.deletedAt || en.remindBeforeMin == null || en.kind === 'break' || en.weekday !== p.isoWeekday) continue;
    const start = zonedToEpoch(p.year, p.month, p.day, Math.floor(en.startMin / 60), en.startMin % 60, tz);
    if (now < start - en.remindBeforeMin * 60_000 || now > start + CLASS_LATE_MS) continue;
    const name = label(en.courseId) || en.title;
    out.push({ key: `class:${en.id}:${start}`, kind: 'class', refId: en.id, title: name, body: `${en.kind} at ${hhmm(en.startMin)}${en.room ? ' · ' + en.room : ''}`, at: start, overdue: false });
  }
  return out.sort((a, b) => a.at - b.at);
}

export function relative(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m <= 0) return 'now';
  if (m < 60) return `in ${m} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `in ${h} h` : `in ${Math.round(h / 24)} days`;
}

/**
 * Alerts to actually show right now. Rules (anti-spam):
 *  - dismissed alerts never come back; snoozed ones return when the snooze ends;
 *  - quiet hours hide everything;
 *  - at most `max` bubbles at once, nearest first; the rest wait (the mascot shows a count).
 */
export function visibleAlerts(all: CompanionAlert[], st: AlertState, now: number, quiet: boolean, max = 2): { shown: CompanionAlert[]; waiting: number } {
  if (quiet) return { shown: [], waiting: 0 };
  const open = all.filter((a) => !st.dismissed[a.key] && !((st.snoozed[a.key] ?? 0) > now));
  return { shown: open.slice(0, max), waiting: Math.max(0, open.length - max) };
}

export function pruneAlertState(st: AlertState, now: number): AlertState {
  const keep = (m: Record<string, number>, ttl: number) => Object.fromEntries(Object.entries(m).filter(([, t]) => now - t < ttl));
  return { dismissed: keep(st.dismissed, 3 * 86400_000), snoozed: keep(st.snoozed, 3 * 86400_000) };
}

/** What the mascot should look like. Order = priority. `justCompletedAt` / `justFinishedFocusAt` drive the short celebration. */
export function chooseMood(input: {
  now: number; online: boolean; quiet: boolean; focus: FocusRun | null; shown: CompanionAlert[]; hasWork: boolean; dueSoon: boolean;
  justCompletedAt?: number | null; hourLocal: number;
  /** Optional: what the foreground program suggests. Only used when nothing more important is going on. */
  activity?: ActivityKind | null;
  /** Optional: the kind of site open in the browser (from the extension) and whether the extension has a focus session running. */
  site?: SiteKind | null; siteFocusing?: boolean;
  /** The user clicked Kai to wake it: skip the sleeping face (night time, quiet hours) for now. */
  awake?: boolean;
}): MascotMood {
  const { now, shown, focus } = input;
  if (input.justCompletedAt && now - input.justCompletedAt < 6000) return 'celebrating';
  const distracting = input.site === 'social' || input.site === 'video';
  const focusing = (!!focus && focus.phase === 'focus') || !!input.siteFocusing;
  if (distracting && focusing) return 'angry';                       // in a focus session and on a time-sink site
  if (focus) return focus.phase === 'break' ? 'break' : 'focused';
  if (shown.some((a) => a.overdue)) return 'overdue';
  if (shown.some((a) => a.kind === 'class')) return 'class';
  if (shown.length) return 'upcoming';
  if (input.site === 'social' && !input.quiet) return 'nudge';      // not focusing, but scrolling: nudge towards reading
  const doing = input.site === 'video' ? 'video' : input.site === 'music' ? 'music' : input.site === 'reading' ? 'reading' : input.site === 'work' ? 'working' : input.activity;
  if (doing && !input.quiet) return ACTIVITY_MOOD[doing];
  if (!input.online) return 'offline';
  if (!input.awake && (input.quiet || input.hourLocal >= 23 || input.hourLocal < 6)) return 'sleeping';
  if (!input.hasWork) return 'completed';
  return input.dueSoon ? 'working' : 'idle';
}

// ---- the mascot on the Home screen of every app ----
export type DayPart = 'morning' | 'afternoon' | 'evening' | 'night';
export const dayPart = (hour: number): DayPart => (hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 17 ? 'afternoon' : hour >= 17 && hour < 22 ? 'evening' : 'night');

/** A few faces and a short line for each part of the day. `seed` (0..1) picks one, so opening the app never feels the same twice. */
export const HOME_MOODS: Record<DayPart, Array<{ mood: MascotMood; line: string }>> = {
  morning: [
    { mood: 'waking', line: 'Good morning! A fresh start. What is first?' },
    { mood: 'celebrating', line: 'Morning! Today is going to be a good one.' },
    { mood: 'love', line: 'Good morning. I saved you a spot on the list.' },
  ],
  afternoon: [
    { mood: 'working', line: 'Afternoon. Keeping an eye on your tasks.' },
    { mood: 'laptop', line: 'Busy afternoon? I am working right beside you.' },
    { mood: 'focused', line: 'Good afternoon. Ready for a focus block?' },
    { mood: 'reading', line: 'Afternoon. A little reading before the next thing?' },
  ],
  evening: [
    { mood: 'listening', line: 'Good evening. Winding down with some music.' },
    { mood: 'reading', line: 'Evening. A good time to read and review the day.' },
    { mood: 'idle', line: 'Good evening. Anything left for today?' },
    { mood: 'love', line: 'Evening. You did well today.' },
  ],
  night: [
    { mood: 'sleeping', line: 'Late already. Rest well, the list will keep.' },
    { mood: 'waking', line: 'Still up? Let us finish one thing, then sleep.' },
  ],
};
export function homeMood(hour: number, seed: number): { part: DayPart; mood: MascotMood; line: string } {
  const part = dayPart(hour); const list = HOME_MOODS[part];
  const pick = list[Math.min(list.length - 1, Math.floor(Math.max(0, Math.min(0.9999, seed)) * list.length))]!;
  return { part, ...pick };
}
