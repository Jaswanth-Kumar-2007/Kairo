import { HttpError } from './http';

/**
 * Gmail to-do finder, server side. The browser gets a one-time authorization code from Google's sign-in pop-up (read-only Gmail scope);
 * this swaps it for a short-lived access token using the OAuth client secret (kept in the server environment, never sent to a browser),
 * reads only sender, subject and Google's own short preview of recent primary mail, and throws the token away. Nothing is stored or logged.
 */
export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

export interface GoogleClient { id: string; secret: string }
export function googleClientFromEnv(env: Record<string, string | undefined> = process.env): GoogleClient | null {
  const id = env.GOOGLE_CLIENT_ID?.trim() || env.VITE_GOOGLE_CLIENT_ID?.trim(), secret = env.GOOGLE_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : null;
}
export interface MailItem { id: string; from: string; subject: string; snippet: string }

export async function exchangeCode(c: GoogleClient, code: string, f: typeof fetch = fetch): Promise<string> {
  let res: Response;
  try {
    res = await f(TOKEN_URL, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(15_000),
      body: new URLSearchParams({ code, client_id: c.id, client_secret: c.secret, redirect_uri: 'postmessage', grant_type: 'authorization_code' }),
    });
  } catch { throw new HttpError(504, 'Google did not respond in time.', 'upstream_timeout'); }
  const j = (await res.json().catch(() => null)) as { access_token?: string; scope?: string; error?: string } | null;
  if (!res.ok || !j?.access_token) {
    if (j?.error === 'invalid_grant') throw new HttpError(400, 'That Google sign-in expired or was already used. Press the button again.', 'bad_code');
    if (j?.error === 'invalid_client' || j?.error === 'unauthorized_client') throw new HttpError(503, 'Gmail is not set up correctly on the server (Google rejected the client).', 'not_configured');
    throw new HttpError(502, 'Google would not complete the sign-in.', 'upstream_error');
  }
  if (!(j.scope ?? '').split(' ').includes(GMAIL_SCOPE)) throw new HttpError(403, 'Gmail access was not allowed. Tick the Gmail permission in Google’s window.', 'scope_denied');
  return j.access_token;
}

const clean = (v: string, n: number) => v.replace(/\s+/g, ' ').trim().slice(0, n);

export async function fetchRecentMail(token: string, opts: { days: number; max: number; seen: Set<string> }, f: typeof fetch = fetch): Promise<MailItem[]> {
  const get = async <T,>(path: string): Promise<T> => {
    let r: Response;
    try { r = await f(`${API}/${path}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) }); }
    catch { throw new HttpError(504, 'Gmail did not respond in time.', 'upstream_timeout'); }
    if (r.status === 401) throw new HttpError(400, 'Gmail sign-in expired. Try again.', 'bad_code');
    if (r.status === 403) throw new HttpError(403, 'Gmail refused access. The Gmail API must be enabled for this app and your Google account added as a test user.', 'gmail_denied');
    if (r.status === 429) throw new HttpError(429, 'Gmail is busy. Try again in a minute.', 'quota');
    if (!r.ok) throw new HttpError(502, 'Gmail returned an error.', 'upstream_error');
    return r.json() as Promise<T>;
  };
  const q = `in:inbox category:primary newer_than:${opts.days}d`;
  const list = await get<{ messages?: { id: string }[] }>(`messages?maxResults=${opts.max}&q=${encodeURIComponent(q)}`);
  const ids = (list.messages ?? []).map((m) => m.id).filter((id) => /^[A-Za-z0-9]+$/.test(id) && !opts.seen.has(id));
  return Promise.all(ids.map(async (id) => {
    const m = await get<{ snippet?: string; payload?: { headers?: { name: string; value: string }[] } }>(`messages/${id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From`);
    const h = (n: string) => m.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? '';
    return { id, from: clean(h('from').replace(/<.*>/, ''), 60), subject: clean(h('subject'), 120), snippet: clean(m.snippet ?? '', 200) };
  }));
}
