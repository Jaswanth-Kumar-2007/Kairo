import { describe, expect, it } from 'vitest';
import { UsageDaySchema, cleanUsageItems, fmtDuration, summarizeUsage, usageDocId, type UsageDay } from '../src/usage';

const day = (o: Partial<UsageDay>): UsageDay => ({ id: 'x', day: '2026-12-26', deviceId: 'd1', kind: 'android', name: 'Android app', items: {}, updatedAt: 1, ...o });

describe('usage', () => {
  it('validates a day document', () => {
    expect(UsageDaySchema.safeParse(day({ items: { YouTube: 600 } })).success).toBe(true);
    expect(UsageDaySchema.safeParse(day({ day: 'yesterday' })).success).toBe(false);
    expect(UsageDaySchema.safeParse(day({ kind: 'toaster' as never })).success).toBe(false);
    expect(UsageDaySchema.safeParse(day({ items: { YouTube: -5 } })).success).toBe(false);
    expect(usageDocId('2026-12-26', 'd1')).toBe('2026-12-26_d1');
  });
  it('cleans raw items', () => {
    const c = cleanUsageItems({ ' a ': 10.4, '': 5, b: -3, c: Number.NaN, d: 999_999 });
    expect(c).toEqual({ d: 86_400, a: 10 });
  });
  it('adds the same name across devices and keeps devices apart', () => {
    const s = summarizeUsage([
      day({ deviceId: 'phone', kind: 'android', items: { YouTube: 1200, Instagram: 300 } }),
      day({ deviceId: 'ext', kind: 'extension', name: 'Browser extension', items: { 'youtube.com': 600, 'github.com': 900 } }),
    ]);
    expect(s.items[0]).toMatchObject({ seconds: 1800, kinds: ['android', 'extension'] });
    expect(s.devices.map((d) => [d.kind, d.seconds])).toEqual([['android', 1500], ['extension', 1500]]);
  });
  it('formats durations', () => {
    expect(fmtDuration(20)).toBe('<1 min'); expect(fmtDuration(300)).toBe('5 min'); expect(fmtDuration(3600)).toBe('1 h'); expect(fmtDuration(5400)).toBe('1 h 30 min');
  });
});
