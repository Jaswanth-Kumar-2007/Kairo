import { useMemo } from 'react';
import { homeMood } from '@kairo/contracts';
import { Kai, getStyle } from './Kai';
import './companion.css';

/**
 * Kai on the Home screen: the face follows the time of day (morning, afternoon, evening, night) and a different one is picked
 * every time the app is opened, with a short greeting. Works in the browser, the desktop app and the extension popup.
 * Uses the same animation setting as the mascot: with "reduce motion" it stays still.
 */
export function HomeKai({ hour, size = 84 }: { hour: number; size?: number }) {
  const seed = useMemo(() => Math.random(), []);
  const h = homeMood(hour, seed);
  return (
    <div className={`home-kai comp part-${h.part}`} data-testid="home-kai" data-part={h.part} data-mood={h.mood}>
      <Kai mood={h.mood} style={getStyle()} size={size} />
      <div className="home-kai-say" role="status">{h.line}</div>
    </div>
  );
}
