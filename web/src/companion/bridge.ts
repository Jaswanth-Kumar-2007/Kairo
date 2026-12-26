import { isDesktop } from '../lib/platform';

/** Thin wrapper over the Tauri commands in desktop/src-tauri/src/lib.rs. Every call is a no-op in a normal browser. */
async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T | undefined> {
  if (!isDesktop()) return undefined;
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

export const openMain = (path?: string) => call('open_main', { path });
export const setMascotVisible = (visible: boolean) => call('set_mascot_visible', { visible });
export const fitCompanion = (height: number) => call('fit_companion', { height });
export const setRoamState = (enabled: boolean, paused: boolean) => call('set_roam', { enabled, paused });
/** Tells the desktop app's local bridge whether a focus block is running, so the browser extension can nudge you. One short line, nothing else. */
export const setFocusState = (line: string) => call('set_focus_state', { line });
/** A system notification from the desktop app (Windows toast / Linux notification). */
export const notifyDesktop = (title: string, body: string) => call('notify_desktop', { title, body });
export const savePositions = () => call('save_positions');
export const placeCompanionDefault = () => call('place_companion_default');
export const getAutostart = async () => (await call<boolean>('get_autostart')) ?? false;
export const setAutostart = async (enabled: boolean) => (await call<boolean>('set_autostart', { enabled })) ?? false;

export async function listenTauri<T>(event: string, fn: (payload: T) => void): Promise<() => void> {
  if (!isDesktop()) return () => {};
  const { listen } = await import('@tauri-apps/api/event');
  return listen<T>(event, (e) => fn(e.payload));
}

// ---- mascot preferences (per device, so they live in localStorage, not in the synced profile) ----
export type AnimLevel = 'full' | 'calm' | 'off';
const ANIM = 'kairo.companion.anim', ENABLED = 'kairo.companion.enabled', PLACED = 'kairo.companion.placed';
export const getAnim = (): AnimLevel => { const v = localStorage.getItem(ANIM); return v === 'calm' || v === 'off' ? v : 'full'; };
export const setAnim = (v: AnimLevel) => localStorage.setItem(ANIM, v);
export const mascotEnabled = () => localStorage.getItem(ENABLED) !== 'false';
export const setMascotEnabled = (v: boolean) => localStorage.setItem(ENABLED, String(v));
export const wasPlaced = () => localStorage.getItem(PLACED) === '1';
export const markPlaced = () => localStorage.setItem(PLACED, '1');
export const getRoam = () => localStorage.getItem('kairo.companion.roam') !== 'false';
export const setRoamPref = (v: boolean) => localStorage.setItem('kairo.companion.roam', String(v));

// ---- what Kai may notice (desktop only; see desktop/src-tauri/src/watch.rs for the privacy rules) ----
export const getReactions = () => localStorage.getItem('kairo.companion.react') !== 'false';
export const setReactionsPref = (v: boolean) => localStorage.setItem('kairo.companion.react', String(v));
export const getTrack = () => localStorage.getItem('kairo.activity.track') === 'true';   // off unless the user turns it on
export const setTrackPref = (v: boolean) => localStorage.setItem('kairo.activity.track', String(v));
export const applyWatch = () => call('set_watch', { reactions: getReactions(), track: getTrack() });
export const activityRecent = async (days: number) => (await call<Array<[string, Array<[string, number]>]>>('activity_recent', { days })) ?? [];
export const activityClear = () => call('activity_clear');
