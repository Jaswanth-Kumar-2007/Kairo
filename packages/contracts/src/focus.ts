/**
 * Focus-session logic shared by the web app, the desktop companion and the extension. Mirrors mobile/lib/core/focus.dart.
 * Timers use WALL-CLOCK end times, never a ticking counter, so they stay right across sleep, restarts and throttled background tabs.
 */
export const FOCUS_PHASE = { focus: 'focus', break: 'break' } as const;
export type FocusPhase = (typeof FOCUS_PHASE)[keyof typeof FOCUS_PHASE];

export interface FocusPlan { focusMin: number; breakMin: number; longBreakMin: number; roundsBeforeLong: number }
export const DEFAULT_FOCUS_PLAN: FocusPlan = { focusMin: 25, breakMin: 5, longBreakMin: 15, roundsBeforeLong: 4 };

const clamp = (n: unknown, lo: number, hi: number, d: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d);
export function normalizePlan(p: Partial<FocusPlan> | null | undefined): FocusPlan {
  return {
    focusMin: clamp(p?.focusMin, 1, 480, 25), breakMin: clamp(p?.breakMin, 0, 120, 5),
    longBreakMin: clamp(p?.longBreakMin, 0, 120, 15), roundsBeforeLong: clamp(p?.roundsBeforeLong, 1, 12, 4),
  };
}

export interface FocusRun {
  plan: FocusPlan; phase: FocusPhase; phaseStart: number; phaseEnd: number; round: number;
  taskId: string | null; courseId: string | null; label: string;
}
export interface FinishedFocus { startedAt: number; endedAt: number; plannedMin: number; completed: boolean; taskId: string | null; courseId: string | null; label: string }

export function startFocus(plan: FocusPlan, now: number, link: { taskId?: string | null; courseId?: string | null; label?: string } = {}): FocusRun {
  const p = normalizePlan(plan);
  return { plan: p, phase: 'focus', phaseStart: now, phaseEnd: now + p.focusMin * 60_000, round: 1, taskId: link.taskId ?? null, courseId: link.courseId ?? null, label: (link.label ?? '').slice(0, 120) };
}

export const remainingMs = (r: FocusRun, now: number) => Math.max(0, r.phaseEnd - now);
export const progress = (r: FocusRun, now: number) => Math.min(1, Math.max(0, (now - r.phaseStart) / (r.phaseEnd - r.phaseStart)));

/**
 * Moves a run forward to `now`, returning every focus block that completed on the way with its true start and end.
 * Safe after hours asleep: missed phases are replayed once, never lost or double counted. Mutates and returns `run`.
 */
export function advance(run: FocusRun, now: number): { run: FocusRun; finished: FinishedFocus[] } {
  const finished: FinishedFocus[] = [];
  let guard = 0;
  while (run.phaseEnd <= now && guard++ < 200) {
    if (run.phase === 'focus') {
      finished.push({ startedAt: run.phaseStart, endedAt: run.phaseEnd, plannedMin: run.plan.focusMin, completed: true, taskId: run.taskId, courseId: run.courseId, label: run.label });
      const b = run.round % run.plan.roundsBeforeLong === 0 ? run.plan.longBreakMin : run.plan.breakMin;
      run.phase = 'break'; run.phaseStart = run.phaseEnd; run.phaseEnd = run.phaseStart + b * 60_000;
      if (b === 0) { run.phase = 'focus'; run.round++; run.phaseEnd = run.phaseStart + run.plan.focusMin * 60_000; }
    } else {
      run.phase = 'focus'; run.round++; run.phaseStart = run.phaseEnd; run.phaseEnd = run.phaseStart + run.plan.focusMin * 60_000;
    }
  }
  return { run, finished };
}

/** What to save when the user stops. Under a minute, or during a break, saves nothing. */
export function stopFocus(run: FocusRun, now: number): FinishedFocus | null {
  if (run.phase !== 'focus') return null;
  const end = Math.min(now, run.phaseEnd);
  if (end - run.phaseStart < 60_000) return null;
  return { startedAt: run.phaseStart, endedAt: end, plannedMin: run.plan.focusMin, completed: false, taskId: run.taskId, courseId: run.courseId, label: run.label };
}

export function parseRun(raw: string | null): FocusRun | null {
  if (!raw) return null;
  try {
    const m = JSON.parse(raw) as Partial<FocusRun>;
    if (!m || (m.phase !== 'focus' && m.phase !== 'break') || typeof m.phaseStart !== 'number' || typeof m.phaseEnd !== 'number' || typeof m.round !== 'number' || m.phaseEnd <= m.phaseStart) return null;
    return { plan: normalizePlan(m.plan), phase: m.phase, phaseStart: m.phaseStart, phaseEnd: m.phaseEnd, round: m.round, taskId: m.taskId ?? null, courseId: m.courseId ?? null, label: String(m.label ?? '').slice(0, 120) };
  } catch { return null; }
}

/** Deterministic id from the start time so replaying a session after a crash cannot create a duplicate document. */
export const focusDocId = (startedAt: number, deviceId: string) => `f${startedAt.toString(36)}${[...deviceId].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36)}`;

export interface FocusSummary { todayMin: number; weekMin: number; sessions: number; finishedPct: number; days: Array<{ day: string; min: number }> }

/** Totals from real elapsed time (not planned time). `days` is the last 7 local days, oldest first. */
export function summarizeFocus(sessions: Array<{ startedAt: number; endedAt: number; completed: boolean }>, now: number, tz: string, dayOf: (ms: number, tz: string) => string): FocusSummary {
  const days: Array<{ day: string; min: number }> = [];
  for (let i = 6; i >= 0; i--) days.push({ day: dayOf(now - i * 86400_000, tz), min: 0 });
  const idx = new Map(days.map((d, i) => [d.day, i]));
  let sessionsInWeek = 0, finished = 0;
  for (const s of sessions) {
    const i = idx.get(dayOf(s.startedAt, tz));
    if (i === undefined) continue;
    days[i]!.min += (s.endedAt - s.startedAt) / 60_000;
    sessionsInWeek++; if (s.completed) finished++;
  }
  for (const d of days) d.min = Math.round(d.min);
  return { todayMin: days[6]!.min, weekMin: days.reduce((a, d) => a + d.min, 0), sessions: sessionsInWeek, finishedPct: sessionsInWeek ? Math.round((finished / sessionsInWeek) * 100) : 0, days };
}
