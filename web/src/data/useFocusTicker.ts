import { useEffect, useState } from 'react';
import { focusStore, useFocusRun } from './focusStore';
import { useData } from './store';
import { focusSource } from '../lib/platform';

/**
 * Ticks the shared focus run once a second while one exists and saves every finished block.
 * Mounted in each window; saving is idempotent (id derives from the start time), so two windows cannot double count.
 * `onFinished` lets the mascot celebrate.
 */
export function useFocusTicker(onFinished?: () => void) {
  const { actions } = useData();
  const run = useFocusRun();
  const active = run !== null;
  useEffect(() => {
    if (!active) return;
    const step = () => {
      const done = focusStore.tick(Date.now());
      for (const f of done) actions.saveFocusSession(f, focusSource());
      if (done.length) onFinished?.();
    };
    step();
    const t = setInterval(step, 1000);
    // Timers are throttled while hidden; catch up immediately when visible again.
    const vis = () => { if (!document.hidden) step(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, [active, actions, onFinished]);
}

export const fmtClock = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

/** A wall clock that re-renders every second while `active` (the shared data clock only moves every 30 s). */
export function useSecondClock(active: boolean): number {
  const [t, setT] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    setT(Date.now());
    const i = setInterval(() => setT(Date.now()), 1000);
    return () => clearInterval(i);
  }, [active]);
  return t;
}
