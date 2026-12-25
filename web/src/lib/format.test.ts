import { describe, expect, it } from 'vitest';
import { fromInputDateTime, toInputDateTime, hhmmToMin, minToHHMM, fmtWhen } from './format';
import { zonedToEpoch } from '@kairo/contracts';

describe('format helpers', () => {
  it('datetime-local round-trips in the chosen zone, independent of the browser zone', () => {
    const ms = fromInputDateTime('2026-12-25T18:30', 'Asia/Kolkata')!;
    expect(new Date(ms).toISOString()).toBe('2026-12-25T13:00:00.000Z');
    expect(toInputDateTime(ms, 'Asia/Kolkata')).toBe('2026-12-25T18:30');
    expect(toInputDateTime(ms, 'America/New_York')).toBe('2026-12-25T08:00');
  });
  it('HH:MM conversions', () => { expect(hhmmToMin('09:05')).toBe(545); expect(minToHHMM(545)).toBe('09:05'); });
  it('fmtWhen labels today/tomorrow', () => {
    const now = zonedToEpoch(2026, 12, 25, 9, 0, 'Asia/Kolkata');
    expect(fmtWhen(now + 3600000, 'Asia/Kolkata', now)).toMatch(/^Today/);
    expect(fmtWhen(now + 86400000, 'Asia/Kolkata', now)).toMatch(/^Tomorrow/);
  });
});
