/** True inside the Tauri desktop shell (not in a normal browser tab). */
export const isDesktop = (): boolean => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
export const focusSource = (): 'desktop' | 'web' => (isDesktop() ? 'desktop' : 'web');
