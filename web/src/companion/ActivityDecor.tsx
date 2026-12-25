import type { MascotMood } from '@kairo/contracts';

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
