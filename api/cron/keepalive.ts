import { timingSafeEqual } from 'node:crypto';
import { HttpError, json, route } from '../_lib/http';
import { pingStorage, storageFromEnv } from '../_lib/supabase';

/**
 * Supabase's free tier pauses a project after 7 idle days. Vercel Cron calls this every 3 days (see vercel.json).
 * Vercel sends `Authorization: Bearer $CRON_SECRET` when CRON_SECRET is set; without that secret the endpoint refuses everyone.
 */
function authorised(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = Buffer.from(req.headers.get('authorization') ?? '');
  const want = Buffer.from(`Bearer ${secret}`);
  return given.length === want.length && timingSafeEqual(given, want);
}

export const handle = route('GET', async (req) => {
  if (!authorised(req)) throw new HttpError(401, 'Not allowed.', 'unauthorized');
  await pingStorage(storageFromEnv());
  return json({ ok: true, pingedAt: new Date().toISOString() });
});

export const GET = handle;
export const OPTIONS = handle;
