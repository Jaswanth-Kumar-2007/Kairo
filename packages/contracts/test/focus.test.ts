import { describe, expect, it } from 'vitest';
import { dayKey } from '../src/time';
import { summarizeFocus, advance, DEFAULT_FOCUS_PLAN, focusDocId, normalizePlan, parseRun, progress, remainingMs, startFocus, stopFocus } from '../src/focus';

const MIN = 60_000;

describe('focus engine', () => {
  it('starts with a focus block of the planned length; remaining and progress follow wall-clock time', () => {
    const r = startFocus(DEFAULT_FOCUS_PLAN, 1000, { taskId: 't1', label: 'Physics' });
    expect(r.phaseEnd - r.phaseStart).toBe(25 * MIN);
    expect(remainingMs(r, 1000 + 10 * MIN)).toBe(15 * MIN);
    expect(progress(r, 1000 + 12.5 * MIN)).toBeCloseTo(0.5, 3);
    expect(remainingMs(r, 1000 + 99 * MIN)).toBe(0);
  });
  it('records a finished block with its true times and starts the break; nothing before the end', () => {
    expect(advance(startFocus(DEFAULT_FOCUS_PLAN, 0), 24 * MIN).finished).toEqual([]);
    const a = advance(startFocus(DEFAULT_FOCUS_PLAN, 0), 25 * MIN);
    expect(a.finished).toEqual([{ startedAt: 0, endedAt: 25 * MIN, plannedMin: 25, completed: true, taskId: null, courseId: null, label: '' }]);
    expect(a.run.phase).toBe('break');
    expect(a.run.phaseEnd).toBe(30 * MIN);
  });
  it('every 4th round gets the long break', () => {
    let r = startFocus(DEFAULT_FOCUS_PLAN, 0);
    for (let i = 1; i <= 4; i++) {
      r = advance(r, r.phaseEnd).run;
      expect(r.phase).toBe('break');
      expect(r.phaseEnd - r.phaseStart).toBe((i === 4 ? 15 : 5) * MIN);
      r = advance(r, r.phaseEnd).run;
    }
    expect(r.phase).toBe('focus'); expect(r.round).toBe(5);
  });
  it('a long absence replays missed blocks exactly once, in order', () => {
    const a = advance(startFocus(DEFAULT_FOCUS_PLAN, 0), 3 * 60 * MIN);
    expect(a.finished.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < a.finished.length; i++) expect(a.finished[i]!.startedAt).toBeGreaterThanOrEqual(a.finished[i - 1]!.endedAt);
    expect(a.finished.every((f) => f.endedAt - f.startedAt === 25 * MIN)).toBe(true);
    expect(advance(a.run, 3 * 60 * MIN).finished).toEqual([]);
  });
  it('a zero-minute break rolls straight into the next block', () => {
    const a = advance(startFocus({ focusMin: 10, breakMin: 0, longBreakMin: 0, roundsBeforeLong: 4 }, 0), 10 * MIN);
    expect(a.run.phase).toBe('focus'); expect(a.run.round).toBe(2);
  });
  it('stopping early saves real elapsed time as not completed; <1 min or during a break saves nothing; never longer than planned', () => {
    const r = startFocus(DEFAULT_FOCUS_PLAN, 0, { courseId: 'c1' });
    expect(stopFocus(r, 12 * MIN)).toMatchObject({ completed: false, endedAt: 12 * MIN, plannedMin: 25, courseId: 'c1' });
    expect(stopFocus(r, 30_000)).toBeNull();
    expect(stopFocus(r, 99 * MIN)!.endedAt).toBe(25 * MIN);
    expect(stopFocus(advance(r, 26 * MIN).run, 27 * MIN)).toBeNull();
  });
  it('plans are clamped; saved runs round-trip; corrupt data is ignored', () => {
    expect(normalizePlan({ focusMin: 9999, breakMin: -4 })).toMatchObject({ focusMin: 480, breakMin: 0 });
    expect(normalizePlan(null)).toEqual(DEFAULT_FOCUS_PLAN);
    const r = startFocus({ ...DEFAULT_FOCUS_PLAN, focusMin: 50 }, 5, { taskId: 't9', label: 'x' });
    expect(parseRun(JSON.stringify(r))).toEqual(r);
    for (const bad of [null, '', '{nope', '{"phase":"focus"}', JSON.stringify({ ...r, phaseEnd: r.phaseStart })]) expect(parseRun(bad)).toBeNull();
  });
  it('session ids are stable per start time and device, and differ across devices', () => {
    expect(focusDocId(123456, 'dev-a')).toBe(focusDocId(123456, 'dev-a'));
    expect(focusDocId(123456, 'dev-a')).not.toBe(focusDocId(123456, 'dev-b'));
    expect(focusDocId(123456, 'dev-a')).toMatch(/^f[0-9a-z]+$/);
  });
  it('summary counts real minutes per local day over 7 days and the share finished', () => {
    const now = Date.UTC(2026, 11, 25, 6, 0);
    const mk = (hAgo: number, min: number, completed: boolean) => ({ startedAt: now - hAgo * 3600_000, endedAt: now - hAgo * 3600_000 + min * MIN, completed });
    const s = summarizeFocus([mk(1, 25, true), mk(2, 10, false), mk(30, 50, true), mk(24 * 9, 99, true)], now, 'UTC', dayKey);
    expect(s.days).toHaveLength(7);
    expect(s.todayMin).toBe(35);
    expect(s.weekMin).toBe(85);
    expect(s.sessions).toBe(3);
    expect(s.finishedPct).toBe(67);
  });
});
