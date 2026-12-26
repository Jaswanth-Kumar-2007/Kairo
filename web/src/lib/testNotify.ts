import { isDesktop } from './platform';
import { notifyDesktop } from '../companion/bridge';

export type TestResult = { ok: boolean; via: 'desktop' | 'extension' | 'browser'; message: string };

/**
 * Sends one test notification the way this app really delivers them:
 *  - desktop app: a system notification from the desktop app itself
 *  - browser extension: a browser notification from the extension
 *  - website: a notification from this browser (asks permission the first time)
 */
export async function sendTestNotification(): Promise<TestResult> {
  const title = 'Kairo test notification';
  const body = 'If you can read this, reminders will reach you here.';
  if (isDesktop()) {
    try { await notifyDesktop(title, body); return { ok: true, via: 'desktop', message: 'Sent from the desktop app. Check your notification area.' }; }
    catch (e) { return { ok: false, via: 'desktop', message: `The desktop app could not show a notification: ${String(e)}` }; }
  }
  const c = (globalThis as { chrome?: { runtime?: { id?: string }; notifications?: { create: (id: string, o: unknown) => Promise<string> | void } } }).chrome;
  if (/^(chrome|moz)-extension:$/.test(location.protocol) && c?.notifications) {
    try { await c.notifications.create(`kairo-test-${Date.now()}`, { type: 'basic', iconUrl: 'icons/icon128.png', title, message: body }); return { ok: true, via: 'extension', message: 'Sent from the extension. If nothing appears, check the browser and system notification settings.' }; }
    catch (e) { return { ok: false, via: 'extension', message: `The extension could not show a notification: ${String(e)}` }; }
  }
  if (typeof Notification === 'undefined') return { ok: false, via: 'browser', message: 'This browser does not support notifications.' };
  let perm = Notification.permission;
  if (perm === 'default') perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, via: 'browser', message: 'Notifications are blocked for this site. Allow them in the browser (the lock icon next to the address), then try again.' };
  try { new Notification(title, { body, icon: '/favicon.svg' }); return { ok: true, via: 'browser', message: 'Sent from this browser.' }; }
  catch (e) { return { ok: false, via: 'browser', message: `The browser could not show it: ${String(e)}` }; }
}
