import { requireUser } from '../_lib/auth';
import { listModels, resolveAi } from '../_lib/ai';
import { HttpError, json, route } from '../_lib/http';
import { rateLimit } from '../_lib/limits';

/** Lists the models the caller's own key can use. The key comes in headers, is used once and is never stored or logged. */
export const handle = route('POST', async (req) => {
  const uid = await requireUser(req);
  rateLimit(`aimodels:${uid}`, 30, 60 * 60 * 1000);
  const { user } = resolveAi(req, {});
  if (!user) throw new HttpError(400, 'Enter your API key first.', 'bad_key');
  return json({ provider: user.provider, models: await listModels(user) });
});
export const POST = handle;
export const OPTIONS = handle;
