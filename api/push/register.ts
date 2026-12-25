import { requireUser } from '../_lib/auth';
import { HttpError, json, route } from '../_lib/http';
import { rateLimit } from '../_lib/limits';
import { deleteAllTokens, deleteToken, saveToken, serviceAccountFromEnv } from '../_lib/push';

/** A signed-in device hands over its FCM token (enabled: true), or takes it back (enabled: false; all: true removes every device). */
export const handle = route('POST', async (req) => {
  const uid = await requireUser(req);
  rateLimit(`push-reg:${uid}`, 30, 60 * 60 * 1000);
  const sa = serviceAccountFromEnv();
  if (!sa) throw new HttpError(503, 'Push is not configured on the server yet.', 'not_configured');
  let b: { token?: unknown; platform?: unknown; enabled?: unknown; all?: unknown } | null = null;
  try { b = JSON.parse(await req.text()); } catch { /* below */ }
  if (!b || typeof b !== 'object') throw new HttpError(400, 'Invalid request.', 'bad_request');
  if (b.all === true && b.enabled === false) return json({ ok: true, removed: await deleteAllTokens(sa, uid) });
  const token = typeof b.token === 'string' ? b.token : '';
  if (token.length < 20 || token.length > 400 || /\s/.test(token)) throw new HttpError(400, 'Invalid request.', 'bad_request');
  if (b.enabled === false) { await deleteToken(sa, uid, token); return json({ ok: true }); }
  const platform = b.platform === 'web' ? 'web' : 'android';
  await saveToken(sa, uid, token, platform);
  return json({ ok: true });
});

export const POST = handle;
export const OPTIONS = handle;
