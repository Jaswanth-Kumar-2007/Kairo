import { createHash } from 'node:crypto';
import { SignJWT, importPKCS8 } from 'jose';
import { HttpError } from './http';

/**
 * Push notifications through Firebase Cloud Messaging (free on Spark). The server signs in with a service-account key
 * (env FIREBASE_SERVICE_ACCOUNT, JSON or base64 of the JSON) and uses two REST APIs: Firestore (to keep each user's device
 * tokens in users/{uid}/pushTokens, which no client can read because the security rules deny that path) and FCM v1.
 */
export interface ServiceAccount { project_id: string; client_email: string; private_key: string }
export interface PushMessage { title: string; body: string; kind?: string }

export function serviceAccountFromEnv(env: Record<string, string | undefined> = process.env): ServiceAccount | null {
  const raw = env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (!raw) return null;
  try {
    const text = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
    const j = JSON.parse(text) as Partial<ServiceAccount>;
    if (!j.project_id || !j.client_email || !j.private_key) return null;
    return { project_id: j.project_id, client_email: j.client_email, private_key: j.private_key };
  } catch { return null; }
}

let cached: { token: string; exp: number; email: string } | undefined;

async function accessToken(sa: ServiceAccount): Promise<string> {
  if (cached && cached.email === sa.client_email && cached.exp - 60_000 > Date.now()) return cached.token;
  const key = await importPKCS8(sa.private_key, 'RS256');
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/datastore' })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' }).setIssuer(sa.client_email).setSubject(sa.client_email)
    .setAudience('https://oauth2.googleapis.com/token').setIssuedAt().setExpirationTime('55m').sign(key);
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!r.ok) throw new HttpError(502, 'Push service could not sign in.', 'push_auth');
  const j = (await r.json()) as { access_token: string; expires_in: number };
  cached = { token: j.access_token, exp: Date.now() + j.expires_in * 1000, email: sa.client_email };
  return j.access_token;
}

const fsBase = (sa: ServiceAccount, uid: string) => `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/users/${encodeURIComponent(uid)}/pushTokens`;
export const tokenId = (token: string) => createHash('sha256').update(token).digest('hex').slice(0, 32);

export async function saveToken(sa: ServiceAccount, uid: string, token: string, platform: string): Promise<void> {
  const at = await accessToken(sa);
  const r = await fetch(`${fsBase(sa, uid)}/${tokenId(token)}`, {
    method: 'PATCH', headers: { authorization: `Bearer ${at}`, 'content-type': 'application/json' },
    body: JSON.stringify({ fields: { token: { stringValue: token }, platform: { stringValue: platform }, updatedAt: { integerValue: String(Date.now()) } } }),
  });
  if (!r.ok) throw new HttpError(502, 'Could not save this device for push.', 'push_store');
}

export async function listTokens(sa: ServiceAccount, uid: string): Promise<string[]> {
  const at = await accessToken(sa);
  const r = await fetch(`${fsBase(sa, uid)}?pageSize=50`, { headers: { authorization: `Bearer ${at}` } });
  if (r.status === 404) return [];
  if (!r.ok) throw new HttpError(502, 'Could not read devices.', 'push_store');
  const j = (await r.json()) as { documents?: { fields?: { token?: { stringValue?: string } } }[] };
  return (j.documents ?? []).flatMap((d) => (d.fields?.token?.stringValue ? [d.fields.token.stringValue] : []));
}

export async function deleteToken(sa: ServiceAccount, uid: string, token: string): Promise<void> {
  const at = await accessToken(sa);
  await fetch(`${fsBase(sa, uid)}/${tokenId(token)}`, { method: 'DELETE', headers: { authorization: `Bearer ${at}` } });
}

export async function deleteAllTokens(sa: ServiceAccount, uid: string): Promise<number> {
  const tokens = await listTokens(sa, uid);
  await Promise.all(tokens.map((t) => deleteToken(sa, uid, t)));
  return tokens.length;
}

/** Sends to every device of the user except `except`. Tokens FCM reports as dead are removed. */
export async function sendToUser(sa: ServiceAccount, uid: string, msg: PushMessage, except?: string): Promise<{ sent: number; removed: number; devices: number }> {
  const tokens = (await listTokens(sa, uid)).filter((t) => t !== except);
  const at = await accessToken(sa);
  let sent = 0, removed = 0;
  await Promise.all(tokens.map(async (token) => {
    const r = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
      method: 'POST', headers: { authorization: `Bearer ${at}`, 'content-type': 'application/json' },
      body: JSON.stringify({ message: { token, notification: { title: msg.title, body: msg.body }, data: { kind: msg.kind ?? 'info' },
        android: { priority: 'HIGH', notification: { channel_id: 'kairo_push' } } } }),
    });
    if (r.ok) { sent++; return; }
    if (r.status === 404 || r.status === 400) { await deleteToken(sa, uid, token); removed++; }
  }));
  return { sent, removed, devices: tokens.length };
}
