import type { MascotMood } from '@kairo/contracts';
import { ActivityDecor, SPECIAL_EYES, SpecialEyesFor } from './ActivityDecor';

export const MOOD_LABEL: Record<MascotMood, string> = {
  idle: 'Relaxed', focused: 'Focusing with you', working: 'Keeping an eye on your tasks', upcoming: 'Something is coming up',
  overdue: 'Something is overdue', class: 'Class starting soon', break: 'Break time', completed: 'All done',
  celebrating: 'Celebrating', offline: 'Offline, your schedule still works', sleeping: 'Resting',
  watching: 'Laughing at a video', listening: 'Chilling to music', reading: 'Reading', laptop: 'Working on the laptop',
  angry: 'Not happy: you are meant to be focusing', nudge: 'Why not go and read something?',
  carried: 'Being carried', waking: 'Waking up', love: 'Feeling loved', dizzy: 'Dizzy',
};

interface Props { mood: MascotMood; size?: number; label?: string; /** 0..1: where the dot sits on the ring (focus progress). Default: top. */ progress?: number | null; /** -1 left, 1 right: where Kai looks and rolls. */ facing?: -1 | 1; walking?: boolean; /** eyes shut (a password is being typed) */ shy?: boolean; /** extra sideways look, in px (reacting to something) */ glance?: number }

/**
 * Kai is the Kairo icon come to life: the orange ring with its "moment" dot, and a face in the dark middle.
 * Eyes, brows and mouth change with the mood; the dot rides the ring (it counts a focus block, and Kai rolls when walking).
 * Motion is CSS only (class `kai-<mood>`), and colours come from CSS variables, so it follows light/dark and the Animation setting.
 */
export function Mascot({ mood, size = 132, label, progress = null, facing = 1, walking = false, shy = false, glance = 0 }: Props) {
  const happy = mood === 'celebrating' || mood === 'completed' || mood === 'watching';
  const sleepy = mood === 'sleeping' || shy;
  const eyesClosed = sleepy || mood === 'listening';
  const lookY = mood === 'reading' || mood === 'laptop' ? 3 : 0;
  const worried = mood === 'overdue';
  const angry = mood === 'angry';
  const wide = mood === 'upcoming' || mood === 'class' || mood === 'carried' || worried;
  const dotAngle = progress == null ? 0 : progress * 360;
  const look = facing * (walking ? 2.6 : 1.2) + glance;
  const ink = 'var(--kai-cream)';
  return (
    <svg className={`kai kai-${mood} ${walking ? 'kai-walking' : ''}`} width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={label ?? MOOD_LABEL[mood]} data-mood={mood} data-shy={shy ? "1" : "0"} data-glance={glance}>
      <defs>
        <linearGradient id="kai-ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--kai-hi)" /><stop offset="1" stopColor="var(--kai-lo)" /></linearGradient>
      </defs>
      <ellipse className="kai-shadow" cx="60" cy="113" rx="30" ry="4.5" fill="#000" opacity=".18" />
      <g className="kai-float">
        {/* the ring (rolls while walking) */}
        <g className="kai-ringg" style={{ transformOrigin: '60px 62px' }}>
          <circle cx="60" cy="62" r="41" fill="var(--kai-face)" stroke="url(#kai-ring)" strokeWidth="15" />
          <g className="kai-dotg" style={{ transformOrigin: '60px 62px', transform: `rotate(${dotAngle}deg)` }}>
            <circle className="kai-dot" cx="60" cy="21" r="6.4" fill="var(--kai-cream)" stroke="var(--kai-face)" strokeWidth="2" />
          </g>
        </g>
        {/* soft glow inside the face */}
        <circle cx="60" cy="62" r="33" fill="url(#kai-glow)" opacity="0" />
        <ellipse cx="38" cy="77" rx="6" ry="3.6" fill="var(--kai-cheek)" opacity={happy ? 0.75 : 0.35} />
        <ellipse cx="82" cy="77" rx="6" ry="3.6" fill="var(--kai-cheek)" opacity={happy ? 0.75 : 0.35} />

        {/* eyes */}
        <g className="kai-eyes">
          {SPECIAL_EYES.has(mood) ? <SpecialEyesFor mood={mood} cx1={47} cx2={73} cy={60} ink={ink} /> : eyesClosed ? (
            <g stroke={ink} strokeWidth="3.2" fill="none" strokeLinecap="round"><path d="M40 62 Q47 67 54 62" /><path d="M66 62 Q73 67 80 62" /></g>
          ) : happy ? (
            <g stroke={ink} strokeWidth="3.6" fill="none" strokeLinecap="round"><path d="M39 65 Q47 54 55 65" /><path d="M65 65 Q73 54 81 65" /></g>
          ) : (
            [47, 73].map((cx) => (
              <g key={cx} className="kai-eye">
                <ellipse cx={cx} cy="60" rx={wide ? 7.6 : 6.6} ry={wide ? 9.4 : 8.2} fill={ink} />
                <circle cx={cx + look} cy={(mood === 'focused' ? 61.5 : 60.5) + lookY} r={wide ? 3.8 : 3.4} fill="var(--kai-face)" />
                <circle cx={cx + look + 1.4} cy="58" r="1.2" fill={ink} />
              </g>
            ))
          )}
        </g>
        {mood === 'focused' && <g fill="var(--kai-face)"><path d="M38 47 H56 V57 H38 Z" opacity="0" /><rect x="39" y="49" width="17" height="6" rx="3" opacity="0" /></g>}
        {(mood === 'focused' || angry) && <g stroke={ink} strokeWidth={angry ? 4 : 3} strokeLinecap="round"><path d={angry ? 'M37 46 L56 54' : 'M39 49 L55 53'} /><path d={angry ? 'M83 46 L64 54' : 'M81 49 L65 53'} /></g>}
        {mood === 'nudge' && <g stroke={ink} strokeWidth="3" strokeLinecap="round" fill="none"><path d="M39 48 L55 48" /><path d="M66 43 Q73 40 81 44" /></g>}
        {worried && <g stroke={ink} strokeWidth="3" strokeLinecap="round"><path d="M39 50 L55 46" /><path d="M81 50 L65 46" /></g>}
        {(mood === 'upcoming' || mood === 'class' || mood === 'carried') && <g stroke={ink} strokeWidth="3" strokeLinecap="round" fill="none"><path d="M40 46 Q47 42 54 46" /><path d="M66 46 Q73 42 80 46" /></g>}

        {/* mouth */}
        {happy ? <path d="M49 76 Q60 90 71 76 Q60 80 49 76 Z" fill={ink} />
          : angry ? <path d="M50 84 Q60 74 70 84" stroke={ink} strokeWidth="3.4" fill="none" strokeLinecap="round" />
          : mood === 'nudge' ? <path d="M52 80 L68 80" stroke={ink} strokeWidth="3" strokeLinecap="round" />
          : worried ? <path d="M52 82 Q60 75 68 82" stroke={ink} strokeWidth="3" fill="none" strokeLinecap="round" />
          : mood === 'upcoming' || mood === 'class' || mood === 'carried' ? <ellipse cx="60" cy="79" rx="4" ry="5" fill={ink} />
          : mood === 'waking' ? <ellipse className="kai-yawn" cx="60" cy="80" rx="6" ry="8" fill={ink} />
          : mood === 'dizzy' ? <path d="M50 80 q3 -5 5 0 t5 0 t5 0 t5 0" stroke={ink} strokeWidth="3" fill="none" strokeLinecap="round" />
          : mood === 'offline' ? <path d="M52 80 L68 80" stroke={ink} strokeWidth="3" strokeLinecap="round" />
          : sleepy ? <ellipse cx="60" cy="79" rx="3.4" ry="2.6" fill={ink} />
          : mood === 'focused' ? <path d="M53 79 Q60 83 67 79" stroke={ink} strokeWidth="3" fill="none" strokeLinecap="round" />
          : <path d="M52 76 Q60 85 68 76" stroke={ink} strokeWidth="3" fill="none" strokeLinecap="round" />}

        {/* accessories */}
        <ActivityDecor mood={mood} ink="var(--kai-face)" paper="var(--kai-cream)" variant="ring" />
        {mood === 'focused' && (
          <g className="kai-acc">
            <path d="M14 64 C 12 24, 108 24, 106 64" stroke="var(--kai-cream)" strokeWidth="5" fill="none" strokeLinecap="round" />
            <rect x="7" y="55" width="13" height="24" rx="6.5" fill="var(--kai-cream)" stroke="var(--kai-face)" strokeWidth="2" /><rect x="100" y="55" width="13" height="24" rx="6.5" fill="var(--kai-cream)" stroke="var(--kai-face)" strokeWidth="2" />
          </g>
        )}
        {(mood === 'upcoming' || mood === 'class') && (
          <g transform="translate(92 14)"><g className="kai-bell">
            <path d="M0 14 C 0 4, 4 0, 8 0 C 12 0, 16 4, 16 14 L18 18 L-2 18 Z" fill="var(--kai-gold)" stroke="var(--kai-face)" strokeWidth="1.8" strokeLinejoin="round" />
            <circle cx="8" cy="21" r="2.6" fill="var(--kai-face)" />
          </g></g>
        )}
        {worried && <path className="kai-sweat" d="M96 36 C 96 36, 89 46, 96 50 C 103 46, 96 36, 96 36 Z" fill="#7cc4f2" stroke="var(--kai-face)" strokeWidth="1.4" />}
        {sleepy && <g className="kai-zzz" fill="var(--kai-cream)" stroke="var(--kai-face)" strokeWidth=".8" fontWeight="800" fontFamily="system-ui,sans-serif"><text x="92" y="30" fontSize="15">z</text><text x="103" y="18" fontSize="11">z</text></g>}
        {mood === 'break' && (
          <g className="kai-cup" transform="translate(86 86)">
            <path d="M0 0 H20 V12 C 20 20, 14 24, 10 24 C 6 24, 0 20, 0 12 Z" fill="#fff" stroke="var(--kai-face)" strokeWidth="2" />
            <path d="M20 4 C 28 4, 28 16, 20 16" fill="none" stroke="var(--kai-face)" strokeWidth="2" />
            <path className="kai-steam" d="M6 -4 C 3 -9, 9 -11, 6 -17 M13 -4 C 10 -9, 16 -11, 13 -17" stroke="var(--kai-cream)" strokeWidth="1.8" fill="none" strokeLinecap="round" opacity=".7" />
          </g>
        )}
        {mood === 'completed' && <g transform="translate(88 10)"><circle cx="10" cy="10" r="11" fill="var(--kai-ok)" stroke="var(--kai-face)" strokeWidth="1.6" /><path d="M5 10.5 L9 14.5 L16 6.5" stroke="#fff" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" /></g>}
        {mood === 'celebrating' && (
          <g className="kai-confetti">
            {[[14, 20, '#e0561b'], [100, 12, '#2f7d4f'], [4, 56, '#d08a1f'], [110, 48, '#5b7db1'], [32, 4, '#c2372e'], [80, 2, '#d08a1f']].map(([x, y, c], i) => (
              <rect key={i} x={x as number} y={y as number} width="6" height="6" rx="1.4" fill={c as string} style={{ animationDelay: `${i * 0.12}s` }} className="kai-bit" />
            ))}
          </g>
        )}
        {mood === 'working' && <g transform="translate(88 70) rotate(35)"><g className="kai-pencil"><rect x="0" y="0" width="7" height="26" rx="2" fill="var(--kai-gold)" stroke="var(--kai-face)" strokeWidth="1.6" /><path d="M0 26 L3.5 34 L7 26 Z" fill="#f3d6b0" stroke="var(--kai-face)" strokeWidth="1.4" /></g></g>}
        {mood === 'offline' && (
          <g transform="translate(88 10)"><circle cx="11" cy="11" r="12" fill="var(--kai-cream)" stroke="var(--kai-face)" strokeWidth="1.6" />
            <path d="M4 9 Q11 3 18 9 M7 13 Q11 10 15 13" stroke="var(--kai-face)" strokeWidth="1.8" fill="none" strokeLinecap="round" /><circle cx="11" cy="17" r="1.4" fill="var(--kai-face)" />
            <path d="M3 19 L19 3" stroke="var(--kai-danger)" strokeWidth="2.4" strokeLinecap="round" /></g>
        )}
      </g>
    </svg>
  );
}
