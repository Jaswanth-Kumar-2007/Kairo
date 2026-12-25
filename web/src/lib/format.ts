import { dayKey, startOfDay, zonedParts, zonedToEpoch } from '@kairo/contracts';

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const WEEKDAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function minToHHMM(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}
export function hhmmToMin(s: string): number {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
}

/** epoch ms -> value for <input type="datetime-local"> in `tz`. */
export function toInputDateTime(ms: number | null, tz: string): string {
  if (ms == null) return '';
  const p = zonedParts(ms, tz);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}T${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}
export function fromInputDateTime(v: string, tz: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v);
  return m ? zonedToEpoch(+m[1], +m[2], +m[3], +m[4], +m[5], tz) : null;
}
export function toInputDate(ms: number | null, tz: string): string { return ms == null ? '' : toInputDateTime(ms, tz).slice(0, 10); }
export function fromInputDate(v: string, tz: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? zonedToEpoch(+m[1], +m[2], +m[3], 23, 59, tz) : null;
}

export function fmtTime(ms: number, tz: string): string {
  return new Intl.DateTimeFormat(undefined, { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(ms);
}
export function fmtDay(ms: number, tz: string): string {
  return new Intl.DateTimeFormat(undefined, { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(ms);
}

/** "Today 5:30 PM", "Tomorrow 9:00 AM", "Mon, 28 Dec 9:00 AM", "Yesterday ..." */
export function fmtWhen(ms: number, tz: string, now = Date.now()): string {
  const today = startOfDay(now, tz);
  const day = startOfDay(ms, tz);
  const diff = Math.round((day - today) / 86400000);
  const t = fmtTime(ms, tz);
  if (diff === 0) return `Today ${t}`;
  if (diff === 1) return `Tomorrow ${t}`;
  if (diff === -1) return `Yesterday ${t}`;
  return `${fmtDay(ms, tz)} ${t}`;
}

export function greeting(now: number, tz: string): string {
  const h = zonedParts(now, tz).hour;
  return h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : h < 21 ? 'Good evening' : 'Good night';
}
export function longDate(now: number, tz: string): string {
  return new Intl.DateTimeFormat(undefined, { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now);
}
export function relTime(ms: number, now = Date.now()): string {
  const s = Math.round((now - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
export const sameDay = (a: number, b: number, tz: string) => dayKey(a, tz) === dayKey(b, tz);
