import type { MascotMood } from '@kairo/contracts';
import { Mascot } from './Mascot';
import { MascotOrange } from './MascotOrange';
import { ActOverlay, FACE_ACTS, type FaceAct } from './ActivityDecor';

export type KaiStyle = 'ring' | 'orange';
export const STYLE_KEY = 'kairo.companion.style';
export const getStyle = (): KaiStyle => (localStorage.getItem(STYLE_KEY) === 'orange' ? 'orange' : 'ring');
export const setStyle = (v: KaiStyle) => localStorage.setItem(STYLE_KEY, v);

/** One-off flourishes layered on top of the mood: Kai plays one now and then when idle, and pokes back when clicked. */
export type KaiAct = 'hop' | 'spin' | 'wiggle' | 'stretch' | 'wink' | 'wave' | 'poke' | 'look' | FaceAct;
export const IDLE_ACTS: KaiAct[] = ['hop', 'spin', 'wiggle', 'stretch', 'wink', 'wave', 'look', ...FACE_ACTS];
export const isFaceAct = (a: KaiAct | null): a is FaceAct => !!a && (FACE_ACTS as string[]).includes(a);

export interface KaiProps { mood: MascotMood; style: KaiStyle; size?: number; progress?: number | null; facing?: -1 | 1; walking?: boolean; shy?: boolean; glance?: number; act?: KaiAct | null }

/** The companion in the style the user picked. Both share the same moods and reactions. */
export function Kai({ style, progress, act = null, ...rest }: KaiProps) {
  const body = style === 'orange' ? <MascotOrange {...rest} /> : <Mascot {...rest} progress={progress} />;
  return (
    <span className={`kai-act ${act ? `kai-act-${act}` : ''}`} data-act={act ?? ''}>
      {body}
      {isFaceAct(act) && <ActOverlay act={act} variant={style === 'orange' ? 'orange' : 'ring'} size={rest.size ?? 132} />}
      {act === 'wave' && <span className="kai-wave" aria-hidden="true">👋</span>}
      {act === 'poke' && <span className="kai-hearts" aria-hidden="true"><i>♥</i><i>♥</i><i>♥</i></span>}
    </span>
  );
}
