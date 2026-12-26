import { requireUser } from '../_lib/auth';
import { json, route } from '../_lib/http';
import { ownedPath } from '../_lib/supabase';
import { providersFromEnv, storeRemove } from '../_lib/store';

export const handle = route('POST', async (req) => {
  const uid = await requireUser(req);
  const b = (await req.json().catch(() => null)) as { path?: unknown } | null;
  await storeRemove(providersFromEnv(), ownedPath(uid, b?.path));
  return json({ ok: true });
});

export const POST = handle;
export const OPTIONS = handle;
