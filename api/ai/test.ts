import { requireUser } from '../_lib/auth';
import { resolveAi, testUserAi } from '../_lib/ai';
import { HttpError, json, route } from '../_lib/http';
import { rateLimit } from '../_lib/limits';

/** "Test my key": one tiny request to the caller's own provider and model, with no fallback to the shared AI. */
export const handle = route('POST', async (req) => {
  const uid = await requireUser(req);
  rateLimit(`aitest:${uid}`, 30, 60 * 60 * 1000);
  const { user } = resolveAi(req, {});
  if (!user) throw new HttpError(400, 'Enter your API key first.', 'bad_key');
  const { ms } = await testUserAi(user);
  return json({ ok: true, provider: user.provider, model: user.model, ms });
});
export const POST = handle;
export const OPTIONS = handle;
