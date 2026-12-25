import { requireUser } from '../_lib/auth';
import { HttpError, json, route } from '../_lib/http';
import { rateLimit } from '../_lib/limits';
import { exchangeCode, fetchRecentMail, googleClientFromEnv } from '../_lib/gmail';

/** Body: { code } from Google's sign-in pop-up, optional days (1-14), max (1-25), seen (mail ids already looked at). Returns { mail }. */
export const handle = route('POST', async (req) => {
  const uid = await requireUser(req);
  rateLimit(`gmail:${uid}`, 20, 60 * 60 * 1000);
  const client = googleClientFromEnv();
  if (!client) throw new HttpError(503, 'Gmail is not set up on the server yet.', 'not_configured');
  let b: { code?: unknown; days?: unknown; max?: unknown; seen?: unknown } | null = null;
  try { b = JSON.parse(await req.text()); } catch { /* below */ }
  const code = typeof b?.code === 'string' ? b.code : '';
  if (!/^[\w\-./~+]{10,600}$/.test(code)) throw new HttpError(400, 'Invalid request.', 'bad_request');
  const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : d);
  const seen = new Set((Array.isArray(b?.seen) ? b!.seen : []).filter((x): x is string => typeof x === 'string').slice(0, 600));
  const token = await exchangeCode(client, code);
  return json({ mail: await fetchRecentMail(token, { days: num(b?.days, 1, 14, 7), max: num(b?.max, 1, 25, 20), seen }) });
});
export const POST = handle;
export const OPTIONS = handle;
