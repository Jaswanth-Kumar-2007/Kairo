/** True inside the Tauri desktop shell (not in a normal browser tab). */
export const isDesktop = (): boolean => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
/** A short name for this app in the "Your devices" list: the same account is open in several of these at once. */
export function deviceName(): string {
  if (typeof window === 'undefined') return 'Kairo';
  if (isDesktop()) return 'Desktop app';
  if (window.location.protocol === 'chrome-extension:') return 'Browser extension';
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'a browser';
  return `Website in ${browser}`;
}
export const focusSource = (): 'desktop' | 'web' => (isDesktop() ? 'desktop' : 'web');

/** Which app this is, for the online list: the website, the Windows or Linux desktop app, or the browser extension (not listed). */
export function devicePlatform(): 'web' | 'windows' | 'linux' | 'extension' {
  if (typeof window === 'undefined') return 'web';
  if (window.location.protocol === 'chrome-extension:') return 'extension';
  if (isDesktop()) return /Windows/i.test(navigator.userAgent) ? 'windows' : 'linux';
  return 'web';
}
