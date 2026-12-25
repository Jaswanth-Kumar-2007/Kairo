import { useSyncExternalStore } from 'react';
import {
  advance, DEFAULT_FOCUS_PLAN, normalizePlan, parseRun, startFocus, stopFocus,
  type FinishedFocus, type FocusPlan, type FocusRun,
} from '@kairo/contracts';
import { setFocusState } from '../companion/bridge';

/**
 * Focus timer state. Lives in localStorage (so a restart or crash never loses a running session) and is
 * shared by every window of the app (main window and the mascot) through the `storage` event.
 * Only wall-clock end times are stored; the displayed time is always derived from Date.now().
 */
const RUN = 'kairo.focus.run';
const PLAN = 'kairo.focus.plan';

const readPlan = (): FocusPlan => { try { return normalizePlan(JSON.parse(localStorage.getItem(PLAN) ?? 'null')); } catch { return DEFAULT_FOCUS_PLAN; } };
let run: FocusRun | null = parseRun(localStorage.getItem(RUN));
let plan: FocusPlan = readPlan();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
shareWithExtension();

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === RUN) { run = parseRun(e.newValue); emit(); }
    if (e.key === PLAN) { plan = readPlan(); emit(); }
  });
}
/** The browser extension (if installed) asks the desktop app whether you are focusing; see desktop/src-tauri/src/bridge.rs. */
function shareWithExtension() {
  const line = run && run.phase === 'focus' && run.phaseEnd > Date.now() ? `focus|${run.phaseEnd}|${(run.label ?? '').slice(0, 100)}` : 'none';
  void setFocusState(line).catch(() => {});
}
function persistRun() {
  shareWithExtension();
  if (run) localStorage.setItem(RUN, JSON.stringify(run)); else localStorage.removeItem(RUN);
  emit();
}

export const focusStore = {
  getRun: () => run,
  getPlan: () => plan,
  subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
  setPlan(p: Partial<FocusPlan>) { plan = normalizePlan({ ...plan, ...p }); localStorage.setItem(PLAN, JSON.stringify(plan)); emit(); },
  start(link: { taskId?: string | null; courseId?: string | null; label?: string } = {}, now = Date.now()) {
    run = startFocus(plan, now, link); persistRun();
  },
  /** Stops the session; returns what should be saved (null if under a minute or during a break). */
  stop(now = Date.now()): FinishedFocus | null {
    run = parseRun(localStorage.getItem(RUN)) ?? run;
    const out = run ? stopFocus(run, now) : null;
    run = null; persistRun();
    return out;
  },
  skipBreak(now = Date.now()) {
    if (run && run.phase === 'break') { run.phaseEnd = now; this.tick(now); }
  },
  /** Advances the run to `now` and returns the focus blocks that finished on the way. Call about once a second. */
  tick(now = Date.now()): FinishedFocus[] {
    // Re-read first: another window may already have advanced it, and then there is nothing left for us to report.
    run = parseRun(localStorage.getItem(RUN)) ?? run;
    if (!run) return [];
    const before = run.phaseEnd;
    const { finished } = advance(run, now);
    if (run.phaseEnd !== before) persistRun();
    return finished;
  },
};

export function useFocusRun(): FocusRun | null { return useSyncExternalStore(focusStore.subscribe, focusStore.getRun); }
export function useFocusPlan(): FocusPlan { return useSyncExternalStore(focusStore.subscribe, focusStore.getPlan); }
