import type { MascotMood } from '@kairo/contracts';

/** Moods that draw their own eyes (so the normal round eyes are skipped). */
export const SPECIAL_EYES: ReadonlySet<MascotMood> = new Set<MascotMood>(['love', 'dizzy', 'waking']);

const heart = (cx: number, cy: number, r: number) => `M${cx} ${cy + r} C ${cx - r * 1.6} ${cy - r * 0.1}, ${cx - r * 0.7} ${cy - r * 1.3}, ${cx} ${cy - r * 0.35} C ${cx + r * 0.7} ${cy - r * 1.3}, ${cx + r * 1.6} ${cy - r * 0.1}, ${cx} ${cy + r} Z`;
const spiral = (cx: number, cy: number) => `M${cx} ${cy} m0 -1.5 a1.5 1.5 0 1 1 -1.5 1.5 a3.2 3.2 0 1 1 3.2 3.2 a5 5 0 1 1 -5 -5`;

/** Eyes for love (hearts), dizzy (spirals) and waking (heavy lids). cx1/cx2/cy are the style's normal eye positions. */
export function SpecialEyesFor({ mood, cx1, cx2, cy, ink }: { mood: MascotMood; cx1: number; cx2: number; cy: number; ink: string }) {
  if (mood === 'love') return <g className="kai-heart-eyes">{[cx1, cx2].map((x) => <path key={x} d={heart(x, cy, 7)} fill="#ff5d7a" stroke={ink} strokeWidth="1" />)}</g>;
  if (mood === 'dizzy') return <g className="kai-spiral-eyes" fill="none" stroke={ink} strokeWidth="2.2" strokeLinecap="round">{[cx1, cx2].map((x) => <path key={x} d={spiral(x, cy)} />)}</g>;
  if (mood === 'waking') return <g stroke={ink} strokeWidth="3.4" fill="none" strokeLinecap="round">{[cx1, cx2].map((x) => <path key={x} d={`M${x - 7} ${cy + 1} Q${x} ${cy + 5} ${x + 7} ${cy + 1}`} />)}<g fill={ink}>{[cx1, cx2].map((x) => <ellipse key={x} cx={x} cy={cy + 2} rx="3.4" ry="1.6" />)}</g></g>;
  return null;
}

/**
 * Props for the four "what you are doing on the computer" moods, shared by both mascot styles.
 * `ink` is the outline/dark colour and `paper` the light fill of the style being drawn.
 */
export function ActivityDecor({ mood, ink, paper, variant }: { mood: MascotMood; ink: string; paper: string; variant: 'ring' | 'orange' }) {
  if (mood === 'watching') {
    return (
      <g>
        {/* tears of laughter */}
        <path className="kai-tear" d="M33 70 C 33 70, 29 76, 33 79 C 37 76, 33 70, 33 70 Z" fill="#7cc4f2" stroke={ink} strokeWidth="1" />
        <path className="kai-tear kai-tear2" d="M87 70 C 87 70, 83 76, 87 79 C 91 76, 87 70, 87 70 Z" fill="#7cc4f2" stroke={ink} strokeWidth="1" />
        {/* the video it is laughing at */}
        <g transform="translate(82 4)" className="kai-screen">
          <rect x="0" y="0" width="30" height="20" rx="4" fill={paper} stroke={ink} strokeWidth="2" />
          <path d="M12 5.5 L21 10 L12 14.5 Z" fill="#e0561b" />
        </g>
      </g>
    );
  }
  if (mood === 'listening') {
    return (
      <g>
        {variant === 'ring' ? (
          <g className="kai-acc">
            <path d="M14 64 C 12 24, 108 24, 106 64" stroke="var(--kai-cream)" strokeWidth="5" fill="none" strokeLinecap="round" />
            <rect x="7" y="55" width="13" height="24" rx="6.5" fill="var(--kai-cream)" stroke="var(--kai-face)" strokeWidth="2" /><rect x="100" y="55" width="13" height="24" rx="6.5" fill="var(--kai-cream)" stroke="var(--kai-face)" strokeWidth="2" />
          </g>
        ) : (
          <g className="kai-acc">
            <path d="M20 66 C 18 36, 40 24, 60 24 C 80 24, 102 36, 100 66" stroke={ink} strokeWidth="5" fill="none" strokeLinecap="round" opacity=".85" />
            <rect x="12" y="58" width="12" height="22" rx="6" fill={ink} /><rect x="96" y="58" width="12" height="22" rx="6" fill={ink} />
          </g>
        )}
        <g fill={ink} stroke={paper} strokeWidth=".8" fontFamily="system-ui,sans-serif" fontWeight="800">
          <text className="kai-note" x="96" y="30" fontSize="15">♪</text>
          <text className="kai-note kai-note2" x="8" y="34" fontSize="13">♫</text>
        </g>
      </g>
    );
  }
  if (mood === 'carried') {
    return <g className="kai-sweatdrop"><path d="M96 34 C 96 34, 90 43, 96 47 C 102 43, 96 34, 96 34 Z" fill="#7cc4f2" stroke={ink} strokeWidth="1.2" /></g>;
  }
  if (mood === 'waking') {
    return <g fill={ink} stroke={paper} strokeWidth=".8" fontFamily="system-ui,sans-serif" fontWeight="800"><text className="kai-note" x="92" y="30" fontSize="14">z</text><text className="kai-note kai-note2" x="102" y="20" fontSize="10">z</text></g>;
  }
  if (mood === 'love') {
    return <g fill="#ff5d7a">{[[16, 40], [100, 34], [58, 8]].map(([x, y], i) => <path key={i} className="kai-note" style={{ animationDelay: `${i * 0.5}s` }} d={heart(x, y, 5)} />)}</g>;
  }
  if (mood === 'dizzy') {
    return <g className="kai-orbit" fill="#f0b429" stroke={ink} strokeWidth=".8">{[[30, 14], [60, 6], [90, 14]].map(([x, y], i) => <path key={i} d={`M${x} ${y - 5} L${x + 1.6} ${y - 1.6} L${x + 5} ${y - 1.4} L${x + 2.4} ${y + 0.9} L${x + 3.2} ${y + 4.4} L${x} ${y + 2.4} L${x - 3.2} ${y + 4.4} L${x - 2.4} ${y + 0.9} L${x - 5} ${y - 1.4} L${x - 1.6} ${y - 1.6} Z`} />)}</g>;
  }
  if (mood === 'angry') {
    return (
      <g>
        <g className="kai-puff"><circle cx="20" cy="30" r="6" fill={paper} stroke={ink} strokeWidth="1.6" opacity=".9" /><circle cx="11" cy="24" r="4" fill={paper} stroke={ink} strokeWidth="1.4" opacity=".7" /></g>
        <g className="kai-puff kai-puff2"><circle cx="100" cy="30" r="6" fill={paper} stroke={ink} strokeWidth="1.6" opacity=".9" /><circle cx="109" cy="24" r="4" fill={paper} stroke={ink} strokeWidth="1.4" opacity=".7" /></g>
        <g transform="translate(86 6)" stroke="#c2372e" strokeWidth="3" strokeLinecap="round" fill="none"><path d="M2 8 Q8 8 8 2" /><path d="M14 2 Q14 8 20 8" /><path d="M2 14 Q8 14 8 20" /><path d="M20 14 Q14 14 14 20" /></g>
      </g>
    );
  }
  if (mood === 'nudge') {
    return (
      <g transform="translate(30 82)"><g className="kai-book">
        <path d="M30 4 C 22 -1, 10 -1, 0 3 V 25 C 10 21, 22 21, 30 26 Z" fill={paper} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
        <path d="M30 4 C 38 -1, 50 -1, 60 3 V 25 C 50 21, 38 21, 30 26 Z" fill={paper} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
        <path d="M24 12 L36 12 M24 17 L36 17" stroke={ink} strokeWidth="1.6" strokeLinecap="round" opacity=".5" />
      </g></g>
    );
  }
  if (mood === 'reading') {
    return (
      <g transform="translate(30 82)"><g className="kai-book">
        <path d="M30 4 C 22 -1, 10 -1, 0 3 V 25 C 10 21, 22 21, 30 26 Z" fill={paper} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
        <path d="M30 4 C 38 -1, 50 -1, 60 3 V 25 C 50 21, 38 21, 30 26 Z" fill={paper} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
        <g stroke={ink} strokeWidth="1.4" strokeLinecap="round" opacity=".55"><path d="M6 9 C 12 7, 20 7, 25 9" /><path d="M6 14 C 12 12, 20 12, 25 14" /><path d="M35 9 C 40 7, 48 7, 54 9" /><path d="M35 14 C 40 12, 48 12, 54 14" /></g>
      </g></g>
    );
  }
  if (mood === 'laptop') {
    return (
      <g transform="translate(26 84)"><g className="kai-laptop">
        <rect x="6" y="0" width="56" height="22" rx="3.5" fill={paper} stroke={ink} strokeWidth="2" />
        <circle cx="34" cy="11" r="3" fill={ink} opacity=".35" />
        <path d="M0 24 H68 L64 29 H4 Z" fill={paper} stroke={ink} strokeWidth="2" strokeLinejoin="round" />
        <g className="kai-keys" fill={ink} opacity=".5"><circle cx="20" cy="26.5" r="1" /><circle cx="30" cy="26.5" r="1" /><circle cx="40" cy="26.5" r="1" /><circle cx="50" cy="26.5" r="1" /></g>
      </g></g>
    );
  }
  return null;
}


/** One-off expressions drawn over the face (idle flourishes). Positions follow each style's eyes. */
export type FaceAct = 'shades' | 'think' | 'sparkle' | 'blush';
export const FACE_ACTS: FaceAct[] = ['shades', 'think', 'sparkle', 'blush'];
export function ActOverlay({ act, variant, size }: { act: FaceAct; variant: 'ring' | 'orange'; size: number }) {
  const eyeY = variant === 'ring' ? 60 : 62, x1 = variant === 'ring' ? 47 : 45, x2 = variant === 'ring' ? 73 : 75;
  return (
    <svg className={`kai-face-act kai-face-${act}`} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      {act === 'shades' && (
        <g className="kai-shades"><rect x={x1 - 11} y={eyeY - 8} width="22" height="15" rx="6" fill="#23232a" stroke="#fff" strokeWidth="1.6" /><rect x={x2 - 11} y={eyeY - 8} width="22" height="15" rx="6" fill="#23232a" stroke="#fff" strokeWidth="1.6" />
          <path d={`M${x1 + 11} ${eyeY - 3} H${x2 - 11}`} stroke="#fff" strokeWidth="3" /><path d={`M${x1 - 6} ${eyeY - 5} l5 0`} stroke="#fff" strokeWidth="1.6" strokeLinecap="round" opacity=".6" /><path d={`M${x2 - 6} ${eyeY - 5} l5 0`} stroke="#fff" strokeWidth="1.6" strokeLinecap="round" opacity=".6" /></g>
      )}
      {act === 'think' && (
        <g className="kai-think" fill="#fff" stroke="#222" strokeWidth="1.4"><circle cx="92" cy="40" r="2.2" /><circle cx="99" cy="31" r="3.4" /><ellipse cx="106" cy="16" rx="11" ry="8.5" /><text x="106" y="20" fontSize="12" fontWeight="800" textAnchor="middle" fill="#222" stroke="none" fontFamily="system-ui,sans-serif">?</text></g>
      )}
      {act === 'sparkle' && (
        <g className="kai-sparkles" fill="#f0b429" stroke="#222" strokeWidth=".7">{[[20, 28, 6], [100, 22, 7], [104, 62, 4.5], [14, 66, 4]].map(([x, y, r], i) => <path key={i} style={{ animationDelay: `${i * 0.18}s` }} d={`M${x} ${y - r} L${x + r * 0.3} ${y - r * 0.3} L${x + r} ${y} L${x + r * 0.3} ${y + r * 0.3} L${x} ${y + r} L${x - r * 0.3} ${y + r * 0.3} L${x - r} ${y} L${x - r * 0.3} ${y - r * 0.3} Z`} />)}</g>
      )}
      {act === 'blush' && (
        <g className="kai-blushes" fill="#ff7a9a"><ellipse cx={x1 - 8} cy={eyeY + 15} rx="8" ry="5" opacity=".7" /><ellipse cx={x2 + 8} cy={eyeY + 15} rx="8" ry="5" opacity=".7" /><path d="M58 18 c-3 -4 -9 -1 -6 4 l6 6 l6 -6 c3 -5 -3 -8 -6 -4 z" /></g>
      )}
    </svg>
  );
}
