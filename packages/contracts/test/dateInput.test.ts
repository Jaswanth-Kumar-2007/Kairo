import { describe, expect, it } from 'vitest';
import { isValidDate, joinDateTime, monthGrid, parseTime, splitDateTime, ymd } from '../src/dateInput';

describe('date and time field helpers', () => {
  it('validates real calendar dates only', () => {
    expect(isValidDate('2026-12-26')).toBe(true);
    expect(isValidDate('2028-02-29')).toBe(true);
    expect(isValidDate('2027-02-29')).toBe(false);
    expect(isValidDate('2026-13-01')).toBe(false);
    expect(isValidDate('26-12-2026')).toBe(false);
    expect(isValidDate('')).toBe(false);
  });
  it('reads times however people type them', () => {
    const ok: Array<[string, string]> = [['14:30', '14:30'], ['9:05', '09:05'], ['0930', '09:30'], ['930', '09:30'], ['7', '07:00'], ['2:30 pm', '14:30'], ['12 am', '00:00'], ['12 pm', '12:00'], ['11:59pm', '23:59'], ['23:59', '23:59'], ['0:00', '00:00']];
    for (const [a, b] of ok) expect(parseTime(a), a).toBe(b);
    for (const bad of ['', '24:00', '12:60', '13 pm', 'noon', '1:2', '99']) expect(parseTime(bad), bad).toBeNull();
  });
  it('splits and joins', () => {
    expect(splitDateTime('2026-12-26T09:05')).toEqual({ date: '2026-12-26', time: '09:05' });
    expect(splitDateTime('')).toEqual({ date: '', time: '' });
    expect(joinDateTime('2026-12-26', '9:05')).toBe('2026-12-26T09:05');
    expect(joinDateTime('2026-12-26', '')).toBe('');
    expect(joinDateTime('nope', '09:05')).toBe('');
  });
  it('lays a month out Monday first', () => {
    const g = monthGrid(2026, 11);     // December 2026 starts on a Tuesday
    expect(g[0]).toEqual([null, 1, 2, 3, 4, 5, 6]);
    expect(g.flat().filter(Boolean)).toHaveLength(31);
    expect(g.every((w) => w.length === 7)).toBe(true);
    expect(ymd(2026, 11, 5)).toBe('2026-12-05');
  });
});
