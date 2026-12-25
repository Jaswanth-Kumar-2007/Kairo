import { requireUser } from '../_lib/auth';
import { HttpError, json, route } from '../_lib/http';
import { rateLimit } from '../_lib/limits';
import { sendToUser, serviceAccountFromEnv } from '../_lib/push';

/** Sends a notification to the signed-in user's own other devices. It can never target anyone else: the user id comes from the verified token. */
export const handle = route('POST', async (req) => {
  const uid = await requireUser(req);
  rateLimit(`push-send:${uid}`, 40, 60 * 60 * 1000);
  const sa = serviceAccountFromEnv();
  if (!sa) throw new HttpError(503, 'Push is not configured on the server yet.', 'not_configured');
  let b: { title?: unknown; body?: unknown; kind?: unknown; except?: unknown } | null = null;
  try { b = JSON.parse(await req.text()); } catch { /* below */ }
  const title = typeof b?.title === 'string' ? b.title.trim().slice(0, 80) : '';
  const body = typeof b?.body === 'string' ? b.body.trim().slice(0, 240) : '';
  if (!title || !body) throw new HttpError(400, 'A title and a message are needed.', 'bad_request');
  const kind = typeof b?.kind === 'string' ? b.kind.slice(0, 24) : 'info';
  const except = typeof b?.except === 'string' ? b.except : undefined;
  return json(await sendToUser(sa, uid, { title, body, kind }, except));
});

export const POST = handle;
export const OPTIONS = handle;
