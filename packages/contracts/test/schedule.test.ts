import { describe, expect, it } from 'vitest';
import { normalizeExtraction, parseClockTime, parseWeekday } from '../src/schedule';

describe('parseClockTime', () => {
  it('handles common formats', () => {
    expect(parseClockTime('09:30')).toBe(570);
    expect(parseClockTime('9.30')).toBe(570);
    expect(parseClockTime('0930')).toBe(570);
    expect(parseClockTime('9:30 PM')).toBe(21 * 60 + 30);
    expect(parseClockTime('12 am')).toBe(0);
    expect(parseClockTime('12:15 pm')).toBe(12 * 60 + 15);
  });
  it('rejects nonsense', () => {
    for (const bad of ['', 'noon', '25:00', '10:75', '13 pm', null, undefined, {}]) expect(parseClockTime(bad)).toBeNull();
  });
});

describe('parseWeekday', () => {
  it('accepts names, abbreviations and numbers', () => {
    expect(parseWeekday('Monday')).toBe(1);
    expect(parseWeekday('thurs.')).toBe(4);
    expect(parseWeekday('SUN')).toBe(7);
    expect(parseWeekday(3)).toBe(3);
    expect(parseWeekday('8')).toBeNull();
    expect(parseWeekday('Someday')).toBeNull();
  });
});

describe('normalizeExtraction', () => {
  const row = { courseCode: 'CS101', courseName: 'Intro to CS', kind: 'lecture', weekday: 'Monday', start: '09:00', end: '10:00', room: 'L1', faculty: 'Dr A' };
  it('accepts a good row and a bare array', () => {
    const r = normalizeExtraction({ classes: [row] });
    expect(r.warnings).toEqual([]);
    expect(r.classes[0]).toMatchObject({ weekday: 1, startMin: 540, endMin: 600, kind: 'lecture', title: 'Intro to CS' });
    expect(normalizeExtraction([row]).classes).toHaveLength(1);
  });
  it('drops unusable rows with a reason instead of guessing', () => {
    const r = normalizeExtraction({ classes: [{ ...row, end: '' }, { ...row, weekday: 'Funday' }, { ...row, start: '11:00', end: '10:00' }, { courseName: '' }, 'junk'] });
    expect(r.classes).toHaveLength(0);
    expect(r.warnings).toHaveLength(5);
  });
  it('removes duplicates and flags overlaps', () => {
    const r = normalizeExtraction({ classes: [row, row, { ...row, courseName: 'Maths', start: '09:30', end: '10:30' }] });
    expect(r.classes).toHaveLength(2);
    expect(r.warnings.some((w) => /duplicate/.test(w))).toBe(true);
    expect(r.warnings.some((w) => /overlap/.test(w))).toBe(true);
  });
  it('does not flag overlaps with breaks, and infers kind from the title', () => {
    const r = normalizeExtraction({ classes: [row, { courseName: 'Lunch break', weekday: 1, start: '09:30', end: '10:30' }, { courseName: 'Physics Lab', weekday: 2, start: '14:00', end: '17:00' }] });
    expect(r.warnings).toEqual([]);
    expect(r.classes.map((c) => c.kind)).toEqual(['lecture', 'break', 'lab']);
  });
  it('rejects a non-list response', () => {
    expect(normalizeExtraction({ foo: 1 }).warnings).toHaveLength(1);
    expect(normalizeExtraction(null).classes).toEqual([]);
  });
});
