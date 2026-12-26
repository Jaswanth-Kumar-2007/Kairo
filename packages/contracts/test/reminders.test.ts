import { describe, expect, it } from 'vitest';

import { dailyOffsets, isTechnicalWork } from '../src/reminders';
describe('daily reminders until a deadline', () => {
  const tz = 'Asia/Kolkata';
  const due = Date.UTC(2026, 11, 30, 18, 29); // 30 Dec 2026 23:59 IST
  const now = Date.UTC(2026, 11, 26, 3, 0);   // 26 Dec 2026 08:30 IST
  it('gives one offset per remaining day at the chosen time, nearest first, at most 5', () => {
    const offs = dailyOffsets(due, 9 * 60, tz, now);
    expect(offs).toHaveLength(5); // 26, 27, 28, 29, 30 Dec at 09:00
    expect(offs.every((o) => o > 0)).toBe(true);
    expect(offs.slice().sort((a, b) => b - a)).toEqual(offs); // earliest reminder (biggest offset) first
    expect(offs[offs.length - 1]).toBe(899);                   // 23:59 minus 09:00 on the due day
  });
  it('skips a time that already passed today and never fires after the deadline', () => {
    const offs = dailyOffsets(due, 8 * 60, tz, now); // 08:00 is before 08:30 now
    expect(offs).toHaveLength(4);
    expect(dailyOffsets(due, 23 * 60 + 59 + 1 - 1, tz, due - 1)).toEqual([]);
  });
  it('detects coding work', () => {
    expect(isTechnicalWork('CodeAlpha internship task 2: build the API')).toBe(true);
    expect(isTechnicalWork('Buy groceries')).toBe(false);
  });
});
