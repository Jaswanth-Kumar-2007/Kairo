import { requireUser } from '../_lib/auth';
import { json, route } from '../_lib/http';
import { ownedPath } from '../_lib/supabase';
import { providersFromEnv, storeSignDownload } from '../_lib/store';

/** Returns a signed link (valid 2 minutes) to one of the caller's own files. */
export const handle = route('POST', async (req) => {
  const uid = await requireUser(req);
  const b = (await req.json().catch(() => null)) as { path?: unknown } | null;
  const path = ownedPath(uid, b?.path);
  return json({ url: await storeSignDownload(providersFromEnv(), path) });
});

export const POST = handle;
export const OPTIONS = handle;
