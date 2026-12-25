import { call } from './api';
import { isDesktop } from './platform';

/**
 * Gmail to-do finder. The user signs in with Google in a pop-up (read-only Gmail). The pop-up gives this page a one-time code; Kairo's
 * server swaps it for a short-lived token using the OAuth client secret (which never reaches a browser), reads only sender, subject and
 * Google's short preview of recent primary mail, and discards the token. Nothing is stored. The previews go to the assistant, which finds
 * real to-dos; the user confirms each one. Needs the Google client id (VITE_GOOGLE_CLIENT_ID); without it the feature says so and does nothing.
 * Every step is wrapped so a blocked pop-up, a denied permission or a network failure becomes a short message, never a crash.
 */
const CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || '';
const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const SEEN_KEY = 'kairo.gmail.seen';

export interface MailItem { id: string; from: string; subject: string; snippet: string }

export function gmailSupported(): { ok: boolean; why?: string } {
  if (typeof window === 'undefined') return { ok: false, why: 'Not available here.' };
  if (isDesktop()) return { ok: false, why: 'Google blocks sign-in inside desktop apps. Open Kairo on the website to use Gmail.' };
  if (window.location.protocol === 'chrome-extension:') return { ok: false, why: 'Open Kairo on the website to use Gmail.' };
  if (!CLIENT_ID) return { ok: false, why: 'Gmail is not set up on this server yet (it needs a Google sign-in client id).' };
  return { ok: true };
}

interface CodeResponse { code?: string; error?: string }
interface CodeClient { requestCode(): void }
interface GoogleGlobal { accounts: { oauth2: { initCodeClient(c: { client_id: string; scope: string; ux_mode: 'popup'; callback: (r: CodeResponse) => void; error_callback?: (e: { type?: string }) => void }): CodeClient } } }

let loading: Promise<void> | null = null;
function loadGis(): Promise<void> {
  if ((window as unknown as { google?: GoogleGlobal }).google?.accounts?.oauth2) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { loading = null; reject(new Error('Could not load Google sign-in. Check your connection or an ad blocker.')); };
    document.head.appendChild(s);
    setTimeout(() => { loading = null; reject(new Error('Google sign-in did not load in time.')); }, 15_000);
  });
  return loading;
}

/** Opens Google's consent pop-up and resolves with a one-time authorization code (useless without the server's secret). */
export async function connectGmail(): Promise<string> {
  const s = gmailSupported(); if (!s.ok) throw new Error(s.why);
  await loadGis();
  const g = (window as unknown as { google: GoogleGlobal }).google;
  return new Promise<string>((resolve, reject) => {
    try {
      g.accounts.oauth2.initCodeClient({
        client_id: CLIENT_ID, scope: SCOPE, ux_mode: 'popup',
        callback: (r) => r.code ? resolve(r.code) : reject(new Error(r.error === 'access_denied' ? 'Gmail access was not allowed.' : `Google sign-in failed${r.error ? ` (${r.error})` : ''}.`)),
        error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? 'The Google window was closed.' : e.type === 'popup_failed_to_open' ? 'The browser blocked the Google window. Allow pop-ups for this site.' : 'Google sign-in failed.')),
      }).requestCode();
    } catch { reject(new Error('Google sign-in could not start.')); }
  });
}

const seenIds = (): string[] => { try { return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[]; } catch { return []; } };
export function markSeen(ids: string[]): void { try { localStorage.setItem(SEEN_KEY, JSON.stringify([...new Set([...seenIds(), ...ids])].slice(-500))); } catch { /* ignore */ } }
export const forgetSeen = (): void => { try { localStorage.removeItem(SEEN_KEY); } catch { /* ignore */ } };

/** Recent primary inbox mail (last N days) that Kairo has not looked at before: sender, subject and Gmail's own short preview only. */
export async function fetchRecentMail(code: string, days = 7, max = 20): Promise<MailItem[]> {
  const r = await call<{ mail: MailItem[] }>('/api/gmail/mail', { method: 'POST', json: { code, days, max, seen: seenIds() }, timeoutMs: 60_000 });
  return Array.isArray(r.mail) ? r.mail : [];
}

/** The text sent to the assistant: one numbered line per email, kept under the server's limit. */
export function mailToText(items: MailItem[], limit = 6800): { text: string; used: MailItem[] } {
  let text = ''; const used: MailItem[] = [];
  for (const m of items) {
    const line = `${used.length + 1}. From ${m.from || 'unknown'} | ${m.subject || '(no subject)'} | ${m.snippet}\n`;
    if (text.length + line.length > limit) break;
    text += line; used.push(m);
  }
  return { text, used };
}
