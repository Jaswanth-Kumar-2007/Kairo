import type { MascotMood } from '@kairo/contracts';
import { Mascot } from './Mascot';
import { MascotOrange } from './MascotOrange';

export type KaiStyle = 'ring' | 'orange';
export const STYLE_KEY = 'kairo.companion.style';
export const getStyle = (): KaiStyle => (localStorage.getItem(STYLE_KEY) === 'orange' ? 'orange' : 'ring');
export const setStyle = (v: KaiStyle) => localStorage.setItem(STYLE_KEY, v);

export interface KaiProps { mood: MascotMood; style: KaiStyle; size?: number; progress?: number | null; facing?: -1 | 1; walking?: boolean; shy?: boolean; glance?: number }

/** The companion in the style the user picked. Both share the same moods and reactions. */
export function Kai({ style, progress, ...rest }: KaiProps) {
  return style === 'orange' ? <MascotOrange {...rest} /> : <Mascot {...rest} progress={progress} />;
}
