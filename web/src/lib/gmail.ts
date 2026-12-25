import { isDesktop } from './platform';

/**
 * Gmail to-do finder. The user signs in with Google (read-only Gmail access) in the browser; Kairo reads only the sender, subject and a
 * short preview of recent mail, sends that to the assistant to pick out real to-dos, and the user confirms each one. The access token lives
 * in memory only (never stored, never sent to Kairo's server), mail is never stored by Kairo, and nothing is sent anywhere until the user
 * presses the button. Requires a Google OAuth client id (VITE_GOOGLE_CLIENT_ID); without one the feature explains that and does nothing.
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

interface TokenResponse { access_token?: string; error?: string; error_description?: string }
interface TokenClient { requestAccessToken(o?: { prompt?: string }): void }
interface GoogleGlobal { accounts: { oauth2: { initTokenClient(c: { client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback?: (e: { type?: string }) => void }): TokenClient } } }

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

/** Opens Google's consent pop-up and resolves with a short-lived access token (memory only). */
export async function connectGmail(): Promise<string> {
  const s = gmailSupported(); if (!s.ok) throw new Error(s.why);
  await loadGis();
  const g = (window as unknown as { google: GoogleGlobal }).google;
  return new Promise<string>((resolve, reject) => {
    try {
      const client = g.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID, scope: SCOPE,
        callback: (r) => r.access_token ? resolve(r.access_token) : reject(new Error(r.error === 'access_denied' ? 'Gmail access was not allowed.' : `Google sign-in failed${r.error ? ` (${r.error})` : ''}.`)),
        error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? 'The Google window was closed.' : e.type === 'popup_failed_to_open' ? 'The browser blocked the Google window. Allow pop-ups for this site.' : 'Google sign-in failed.')),
      });
      client.requestAccessToken({ prompt: '' });
    } catch { reject(new Error('Google sign-in could not start.')); }
  });
}

const clean = (v: string, n: number) => v.replace(/\s+/g, ' ').trim().slice(0, n);
const seenIds = (): string[] => { try { return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[]; } catch { return []; } };
export function markSeen(ids: string[]): void { try { localStorage.setItem(SEEN_KEY, JSON.stringify([...new Set([...seenIds(), ...ids])].slice(-500))); } catch { /* ignore */ } }
export const forgetSeen = (): void => { try { localStorage.removeItem(SEEN_KEY); } catch { /* ignore */ } };

/** Recent inbox mail (primary tab, last N days) that Kairo has not looked at before: sender, subject and Gmail's own short preview only. */
export async function fetchRecentMail(token: string, days = 7, max = 20): Promise<MailItem[]> {
  const get = async <T,>(path: string): Promise<T> => {
    let r: Response;
    try { r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) }); }
    catch { throw new Error('Could not reach Gmail. Check your connection.'); }
    if (r.status === 401 || r.status === 403) throw new Error(r.status === 403 ? 'Gmail refused access. Check that the Gmail API is enabled and your account is allowed for this app.' : 'Gmail sign-in expired. Try again.');
    if (!r.ok) throw new Error('Gmail returned an error. Try again later.');
    return r.json() as Promise<T>;
  };
  const list = await get<{ messages?: { id: string }[] }>(`messages?maxResults=${max}&q=${encodeURIComponent(`in:inbox category:primary newer_than:${days}d`)}`);
  const seen = new Set(seenIds());
  const ids = (list.messages ?? []).map((m) => m.id).filter((id) => !seen.has(id));
  const out: MailItem[] = [];
  for (const id of ids) {
    const m = await get<{ snippet?: string; payload?: { headers?: { name: string; value: string }[] } }>(`messages/${id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From`);
    const h = (n: string) => m.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? '';
    out.push({ id, from: clean(h('from').replace(/<.*>/, ''), 60), subject: clean(h('subject'), 120), snippet: clean(m.snippet ?? '', 200) });
  }
  return out;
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
