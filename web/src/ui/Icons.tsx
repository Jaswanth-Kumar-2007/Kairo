import type { SVGProps } from 'react';
const base = (p: SVGProps<SVGSVGElement>) => ({ width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true, ...p });
export const Home = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><path d="M4 11l8-7 8 7v9a1 1 0 01-1 1h-4v-6H9v6H5a1 1 0 01-1-1z" /></svg>;
export const Tasks = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><path d="M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2" /></svg>;
export const Calendar = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>;
export const Month = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><rect x="3.5" y="4.5" width="17" height="16" rx="2" /><path d="M3.5 9.5h17M8.5 9.5v11M15.5 9.5v11M3.5 15h17M8 2.8v3.4M16 2.8v3.4" /></svg>;
export const Target = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="1" /></svg>;
export const Settings = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" /></svg>;
export const Vault = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><path d="M4 5a2 2 0 012-2h12v15H6a2 2 0 00-2 2zM4 20a2 2 0 002 2h14v-4M9 8h6M9 12h4" /></svg>;
export const Sparkle = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" /></svg>;
export const Plus = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><path d="M12 5v14M5 12h14" /></svg>;
export const Check = (p: SVGProps<SVGSVGElement>) => <svg {...base({ strokeWidth: 3, width: 12, height: 12, ...p })}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
export const X = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><path d="M6 6l12 12M18 6L6 18" /></svg>;
export const Trash = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>;
export const Repeat = (p: SVGProps<SVGSVGElement>) => <svg {...base({ width: 13, height: 13, ...p })}><path d="M17 2l4 4-4 4M3 11V9a3 3 0 013-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 01-3 3H3" /></svg>;
export const Bell = (p: SVGProps<SVGSVGElement>) => <svg {...base({ width: 13, height: 13, ...p })}><path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0" /></svg>;
export const Logo = ({ size = 26 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="50" fill="#15161A" /><circle cx="50" cy="50" r="31.5" fill="none" stroke="#FF7A45" strokeWidth="9" /><circle cx="50" cy="23" r="6.8" fill="#fff" /></svg>;
export const Timer = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><circle cx="12" cy="13.5" r="7.5" /><path d="M12 9.5v4l2.5 1.5M9.5 3h5" /></svg>;
export const GradeCap = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><path d="M2 9l10-5 10 5-10 5zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5M22 9v6" /></svg>;

/** Kairo's mark in motion: a ring with a dot travelling around it. Pauses for people who asked their system for less motion. */
export const OrbitMark = ({ size = 160, label = 'Kairo' }: { size?: number; label?: string }) => (
  <svg className="orbit-mark" width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={label}>
    <circle cx="50" cy="50" r="50" fill="#15161A" />
    <circle cx="50" cy="50" r="31.5" fill="none" stroke="#FF7A45" strokeWidth="9" />
    <g className="orbit-dot"><circle cx="50" cy="23" r="6.8" fill="#fff" /></g>
  </svg>
);

export const Info = (p: SVGProps<SVGSVGElement>) => <svg {...base(p)}><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8v.01" /></svg>;
