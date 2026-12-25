// Timezone helpers built on Intl only (no dependency). All instants are epoch milliseconds.

export interface ZonedParts {
  year: number; month: number; day: number; // month 1-12
  hour: number; minute: number;
  isoWeekday: number; // 1=Mon..7=Sun
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', weekday: 'short',
    });
    fmtCache.set(tz, f);
  }
  return f;
}

const WD: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

export function isValidTimeZone(tz: string): boolean {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

export function zonedParts(ms: number, tz: string): ZonedParts {
  const p: Record<string, string> = {};
  for (const part of fmt(tz).formatToParts(new Date(ms))) p[part.type] = part.value;
  return {
    year: +p.year, month: +p.month, day: +p.day, hour: +p.hour % 24, minute: +p.minute,
    isoWeekday: WD[p.weekday],
  };
}

/** Wall-clock time in `tz` -> epoch ms. For nonexistent local times (DST gap) resolves forward. */
export function zonedToEpoch(
  y: number, mo: number, d: number, h: number, mi: number, tz: string,
): number {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let ms = guess;
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(ms, tz);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    const diff = guess - asUtc;
    if (diff === 0) break;
    ms += diff;
  }
  return ms;
}

export function startOfDay(ms: number, tz: string): number {
  const p = zonedParts(ms, tz);
  return zonedToEpoch(p.year, p.month, p.day, 0, 0, tz);
}

/** Add whole calendar days in `tz`, preserving wall-clock time. */
export function addDays(ms: number, days: number, tz: string): number {
  const p = zonedParts(ms, tz);
  const base = new Date(Date.UTC(p.year, p.month - 1, p.day + days));
  return zonedToEpoch(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), p.hour, p.minute, tz);
}

export function minutesSinceMidnight(ms: number, tz: string): number {
  const p = zonedParts(ms, tz);
  return p.hour * 60 + p.minute;
}

export function dayKey(ms: number, tz: string): string {
  const p = zonedParts(ms, tz);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}
