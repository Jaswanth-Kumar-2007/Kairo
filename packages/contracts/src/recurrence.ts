import type { Recurrence } from './schemas';
import { addDays, zonedParts, zonedToEpoch } from './time';

/** Next due instant after `fromMs`, preserving wall-clock time in `tz`. */
export function nextOccurrence(fromMs: number, rule: Recurrence, tz: string): number {
  const p = zonedParts(fromMs, tz);
  if (rule.freq === 'daily') return addDays(fromMs, rule.interval, tz);

  if (rule.freq === 'weekly') {
    const days = rule.byWeekday && rule.byWeekday.length ? [...new Set(rule.byWeekday)].sort() : [p.isoWeekday];
    // Walk forward day by day; a day matches if its weekday is selected and it falls in an active week.
    const anchorMonday = addDays(fromMs, -(p.isoWeekday - 1), tz);
    for (let i = 1; i <= 7 * rule.interval + 7; i++) {
      const cand = addDays(fromMs, i, tz);
      const cp = zonedParts(cand, tz);
      if (!days.includes(cp.isoWeekday)) continue;
      const candMonday = addDays(cand, -(cp.isoWeekday - 1), tz);
      const weeks = Math.round((candMonday - anchorMonday) / (7 * 86400000));
      if (weeks % rule.interval === 0) return cand;
    }
    return addDays(fromMs, 7 * rule.interval, tz);
  }

  // monthly: same day-of-month, clamped to the target month's length
  const total = p.year * 12 + (p.month - 1) + rule.interval;
  const y = Math.floor(total / 12);
  const m = (total % 12) + 1;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return zonedToEpoch(y, m, Math.min(p.day, last), p.hour, p.minute, tz);
}
