import type { MascotMood } from '@kairo/contracts';

import { MOOD_LABEL } from './Mascot';
import { ActivityDecor, SPECIAL_EYES, SpecialEyesFor } from './ActivityDecor';

/**
 * Kai, the companion. One SVG, state shown by swapping eyes, mouth and accessories; motion is CSS only
 * (class `kai-<mood>` on the root) so it costs almost nothing and can be turned off.
 * Colours come from CSS variables, so it follows the light/dark theme.
 */
export function MascotOrange({ mood, size = 132, label, facing = 1, walking = false, shy = false, glance = 0 }: { mood: MascotMood; size?: number; label?: string; facing?: -1 | 1; walking?: boolean; shy?: boolean; glance?: number }) {
  const look = facing * (walking ? 2.6 : 1.2) + glance;
  const happy = mood === 'celebrating' || mood === 'completed' || mood === 'watching';
  const sleepy = mood === 'sleeping' || shy;
  const eyesClosed = sleepy || mood === 'listening';
  const lookY = mood === 'reading' || mood === 'laptop' ? 3 : 0;
  const worried = mood === 'overdue';
  const angry = mood === 'angry';
  return (
    <svg className={`kai kai-orange kai-${mood} ${walking ? 'kai-walking' : ''}`} width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={label ?? MOOD_LABEL[mood]} data-mood={mood} data-shy={shy ? "1" : "0"} data-glance={glance}>
      <defs>
        <radialGradient id="kai-body-o" cx="38%" cy="30%" r="80%">
          <stop offset="0" stopColor="var(--kai-hi)" /><stop offset="1" stopColor="var(--kai-lo)" />
        </radialGradient>
      </defs>
      <ellipse className="kai-shadow" cx="60" cy="110" rx="28" ry="5" fill="#000" opacity=".16" />
      <g className="kai-float">
        <g className="kai-bodyg">
          {/* little leaf on top, Kairo's mark */}
          <path className="kai-leaf" d="M60 22 C 60 10, 72 6, 80 8 C 79 18, 71 24, 60 24 Z" fill="var(--kai-leaf)" />
          <path d="M60 24 L60 14" stroke="var(--kai-leaf-dark)" strokeWidth="2" strokeLinecap="round" />
          <path className="kai-blob" d="M60 24 C 90 24, 102 46, 102 68 C 102 92, 84 104, 60 104 C 36 104, 18 92, 18 68 C 18 46, 30 24, 60 24 Z" fill="url(#kai-body-o)" />
          <ellipse cx="42" cy="44" rx="10" ry="6" fill="#fff" opacity=".28" transform="rotate(-25 42 44)" />
          <ellipse className="kai-cheek" cx="35" cy="74" rx="7" ry="4.5" fill="var(--kai-cheek)" opacity={happy ? 0.9 : 0.5} />
          <ellipse className="kai-cheek" cx="85" cy="74" rx="7" ry="4.5" fill="var(--kai-cheek)" opacity={happy ? 0.9 : 0.5} />

          {/* eyes */}
          <g className="kai-eyes">
            {SPECIAL_EYES.has(mood) ? <SpecialEyesFor mood={mood} cx1={45} cx2={75} cy={62} ink="var(--kai-ink)" /> : eyesClosed ? (
              <>
                <path d="M38 64 Q45 69 52 64" stroke="var(--kai-ink)" strokeWidth="3" fill="none" strokeLinecap="round" />
                <path d="M68 64 Q75 69 82 64" stroke="var(--kai-ink)" strokeWidth="3" fill="none" strokeLinecap="round" />
              </>
            ) : happy ? (
              <>
                <path d="M37 66 Q45 55 53 66" stroke="var(--kai-ink)" strokeWidth="3.4" fill="none" strokeLinecap="round" />
                <path d="M67 66 Q75 55 83 66" stroke="var(--kai-ink)" strokeWidth="3.4" fill="none" strokeLinecap="round" />
              </>
            ) : (
              <>
                <g className="kai-eye"><ellipse cx={45 + look} cy={62 + lookY} rx={mood === 'overdue' || mood === 'upcoming' || mood === 'class' || mood === 'carried' ? 6.4 : 5.4} ry={mood === 'overdue' ? 8 : 7} fill="var(--kai-ink)" /><circle cx={46.6 + look} cy={59.4 + lookY} r="2" fill="#fff" /></g>
                <g className="kai-eye"><ellipse cx={75 + look} cy={62 + lookY} rx={mood === 'overdue' || mood === 'upcoming' || mood === 'class' || mood === 'carried' ? 6.4 : 5.4} ry={mood === 'overdue' ? 8 : 7} fill="var(--kai-ink)" /><circle cx={76.6 + look} cy={59.4 + lookY} r="2" fill="#fff" /></g>
              </>
            )}
          </g>
          {(mood === 'focused' || angry) && <g stroke="var(--kai-ink)" strokeWidth={angry ? 4 : 3} strokeLinecap="round"><path d={angry ? 'M34 48 L53 56' : 'M37 50 L52 53'} /><path d={angry ? 'M86 48 L67 56' : 'M83 50 L68 53'} /></g>}
          {mood === 'nudge' && <g stroke="var(--kai-ink)" strokeWidth="3" strokeLinecap="round" fill="none"><path d="M37 51 L52 51" /><path d="M68 46 Q75 43 83 47" /></g>}
          {worried && <g stroke="var(--kai-ink)" strokeWidth="3" strokeLinecap="round"><path d="M37 52 L52 49" /><path d="M83 52 L68 49" /></g>}

          {/* mouth */}
          {happy ? <path d="M48 80 Q60 94 72 80 Q60 84 48 80 Z" fill="var(--kai-ink)" />
            : angry ? <path d="M49 88 Q60 77 71 88" stroke="var(--kai-ink)" strokeWidth="3.4" fill="none" strokeLinecap="round" />
            : mood === 'nudge' ? <path d="M51 84 L69 84" stroke="var(--kai-ink)" strokeWidth="3" strokeLinecap="round" />
            : worried ? <path d="M51 86 Q60 79 69 86" stroke="var(--kai-ink)" strokeWidth="3" fill="none" strokeLinecap="round" />
            : mood === 'upcoming' || mood === 'class' || mood === 'carried' ? <ellipse cx="60" cy="83" rx="4" ry="5" fill="var(--kai-ink)" />
            : mood === 'waking' ? <ellipse className="kai-yawn" cx="60" cy="84" rx="6" ry="8" fill="var(--kai-ink)" />
            : mood === 'dizzy' ? <path d="M50 84 q3 -5 5 0 t5 0 t5 0 t5 0" stroke="var(--kai-ink)" strokeWidth="3" fill="none" strokeLinecap="round" />
            : mood === 'offline' ? <path d="M51 84 L69 84" stroke="var(--kai-ink)" strokeWidth="3" strokeLinecap="round" />
            : sleepy ? <ellipse cx="60" cy="83" rx="3.4" ry="2.6" fill="var(--kai-ink)" />
            : <path d="M51 80 Q60 88 69 80" stroke="var(--kai-ink)" strokeWidth="3" fill="none" strokeLinecap="round" />}
        </g>

        {/* accessories */}
        <ActivityDecor mood={mood} ink="var(--kai-ink)" paper="var(--kai-surface)" variant="orange" />
        {mood === 'focused' && (
          <g className="kai-acc">
            <path d="M20 66 C 18 36, 40 24, 60 24 C 80 24, 102 36, 100 66" stroke="var(--kai-ink)" strokeWidth="5" fill="none" strokeLinecap="round" opacity=".85" />
            <rect x="12" y="58" width="12" height="22" rx="6" fill="var(--kai-ink)" /><rect x="96" y="58" width="12" height="22" rx="6" fill="var(--kai-ink)" />
          </g>
        )}
        {(mood === 'upcoming' || mood === 'class') && (
          <g transform="translate(92 22)"><g className="kai-bell">
            <path d="M0 14 C 0 4, 4 0, 8 0 C 12 0, 16 4, 16 14 L18 18 L-2 18 Z" fill="var(--kai-gold)" stroke="var(--kai-ink)" strokeWidth="1.6" strokeLinejoin="round" />
            <circle cx="8" cy="21" r="2.6" fill="var(--kai-ink)" />
          </g></g>
        )}
        {worried && <path className="kai-sweat" d="M92 44 C 92 44, 85 54, 92 58 C 99 54, 92 44, 92 44 Z" fill="#7cc4f2" stroke="var(--kai-ink)" strokeWidth="1.4" />}
        {sleepy && <g className="kai-zzz" fill="var(--kai-ink)" fontWeight="700" fontFamily="system-ui,sans-serif"><text x="88" y="38" fontSize="14">z</text><text x="98" y="26" fontSize="11">z</text></g>}
        {mood === 'break' && (
          <g className="kai-cup" transform="translate(84 84)">
            <path d="M0 0 H20 V12 C 20 20, 14 24, 10 24 C 6 24, 0 20, 0 12 Z" fill="#fff" stroke="var(--kai-ink)" strokeWidth="2" />
            <path d="M20 4 C 28 4, 28 16, 20 16" fill="none" stroke="var(--kai-ink)" strokeWidth="2" />
            <path className="kai-steam" d="M6 -4 C 3 -9, 9 -11, 6 -17 M13 -4 C 10 -9, 16 -11, 13 -17" stroke="var(--kai-ink)" strokeWidth="1.6" fill="none" strokeLinecap="round" opacity=".5" />
          </g>
        )}
        {mood === 'completed' && <g transform="translate(88 20)"><circle cx="10" cy="10" r="11" fill="var(--kai-ok)" /><path d="M5 10.5 L9 14.5 L16 6.5" stroke="#fff" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" /></g>}
        {mood === 'celebrating' && (
          <g className="kai-confetti">
            {[[18, 20, '#e0561b'], [98, 16, '#2f7d4f'], [8, 54, '#d08a1f'], [110, 50, '#5b7db1'], [30, 8, '#c2372e'], [80, 6, '#d08a1f']].map(([x, y, c], i) => (
              <rect key={i} x={x as number} y={y as number} width="6" height="6" rx="1.4" fill={c as string} style={{ animationDelay: `${i * 0.12}s` }} className="kai-bit" />
            ))}
          </g>
        )}
        {mood === 'working' && <g transform="translate(88 72) rotate(35)"><g className="kai-pencil"><rect x="0" y="0" width="7" height="26" rx="2" fill="var(--kai-gold)" stroke="var(--kai-ink)" strokeWidth="1.6" /><path d="M0 26 L3.5 34 L7 26 Z" fill="#f3d6b0" stroke="var(--kai-ink)" strokeWidth="1.4" /></g></g>}
        {mood === 'offline' && (
          <g transform="translate(88 20)"><circle cx="11" cy="11" r="12" fill="var(--kai-surface)" stroke="var(--kai-ink)" strokeWidth="1.6" />
            <path d="M4 9 Q11 3 18 9 M7 13 Q11 10 15 13" stroke="var(--kai-ink)" strokeWidth="1.8" fill="none" strokeLinecap="round" /><circle cx="11" cy="17" r="1.4" fill="var(--kai-ink)" />
            <path d="M3 19 L19 3" stroke="var(--kai-danger)" strokeWidth="2.4" strokeLinecap="round" /></g>
        )}
      </g>
    </svg>
  );
}
