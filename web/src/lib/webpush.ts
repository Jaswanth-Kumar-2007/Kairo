import { firebaseConfig } from './firebase';
import { isDesktop } from './platform';
import { call } from './api';

/**
 * Push messages in the browser (Firebase Cloud Messaging web push, free on Spark). Everything here is feature-detected and wrapped so an
 * unsupported browser, a blocked permission or a missing setting only ever produces a short message, never an error page.
 * Not available in the desktop app (its web view has no push) or in the extension popup.
 */
const KEY = 'kairo.webpush.token';

export function webPushSupported(): { ok: boolean; why?: string } {
  if (typeof window === 'undefined') return { ok: false, why: 'Not available here.' };
  if (isDesktop()) return { ok: false, why: 'The desktop app shows reminders through the mascot instead; browser push does not run inside it.' };
  if (window.location.protocol === 'chrome-extension:') return { ok: false, why: 'Open Kairo on the website to turn this on.' };
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return { ok: false, why: 'This browser does not support push notifications.' };
  if (!firebaseConfig.messagingSenderId || !firebaseConfig.apiKey || firebaseConfig.apiKey === 'demo-key') return { ok: false, why: 'Push for the website is not configured on this server yet.' };
  return { ok: true };
}
export const webPushEnabled = (): boolean => { try { return !!localStorage.getItem(KEY) && Notification.permission === 'granted'; } catch { return false; } };

async function messagingAndSw() {
  const { getMessaging, getToken, deleteToken } = await import('firebase/messaging');
  const { initializeApp, getApps } = await import('firebase/app');
  const app = getApps()[0] ?? initializeApp(firebaseConfig);
  const c = firebaseConfig;
  const url = `/firebase-messaging-sw.js?k=${encodeURIComponent(c.apiKey)}&p=${encodeURIComponent(c.projectId)}&s=${encodeURIComponent(c.messagingSenderId)}&a=${encodeURIComponent(c.appId)}`;
  const reg = await navigator.serviceWorker.register(url, { scope: '/firebase-cloud-messaging-push-scope' });
  return { messaging: getMessaging(app), getToken, deleteToken, reg };
}

/** Asks permission, gets this browser's push address and hands it to the account. Returns a message for the user. */
export async function enableWebPush(): Promise<{ ok: boolean; message: string }> {
  const s = webPushSupported(); if (!s.ok) return { ok: false, message: s.why! };
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return { ok: false, message: 'Notifications are blocked for this site. Allow them in the browser’s site settings, then try again.' };
    const { messaging, getToken, reg } = await messagingAndSw();
    const vapidKey = (import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined) || undefined;
    const token = await getToken(messaging, { serviceWorkerRegistration: reg, ...(vapidKey ? { vapidKey } : {}) });
    if (!token) return { ok: false, message: 'The browser did not give a push address. Try again later.' };
    await call('/api/push/register', { method: 'POST', json: { token, platform: 'web', enabled: true }, timeoutMs: 15_000 });
    localStorage.setItem(KEY, token);
    return { ok: true, message: 'Turned on. This browser will get Kairo messages even when the site is closed.' };
  } catch (e) {
    return { ok: false, message: e instanceof Error && e.message ? `Could not turn push on: ${e.message}` : 'Could not turn push on in this browser.' };
  }
}

export async function disableWebPush(): Promise<void> {
  try {
    const token = localStorage.getItem(KEY);
    localStorage.removeItem(KEY);
    if (token) await call('/api/push/register', { method: 'POST', json: { token, enabled: false }, timeoutMs: 15_000 }).catch(() => {});
    const { messaging, deleteToken } = await messagingAndSw();
    await deleteToken(messaging).catch(() => {});
  } catch { /* nothing more to undo */ }
}
