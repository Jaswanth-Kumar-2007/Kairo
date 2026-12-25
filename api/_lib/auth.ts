import { createRemoteJWKSet, decodeJwt, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { HttpError } from './http';

const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let remote: JWTVerifyGetKey | undefined;

export interface AuthOptions { projectId: string; keyResolver?: JWTVerifyGetKey; emulator?: boolean }

/** Verifies a Firebase ID token (signature via Google's JWKS, issuer, audience, expiry). Returns the user id. */
export async function verifyIdToken(token: string, opts: AuthOptions): Promise<string> {
  try {
    if (opts.emulator) {
      // The Auth emulator issues unsigned tokens. Only reachable when FIREBASE_AUTH_EMULATOR_HOST is set and not on Vercel production.
      const c = decodeJwt(token);
      if (c.aud !== opts.projectId || !c.sub) throw new Error('aud');
      return c.sub;
    }
    remote ??= createRemoteJWKSet(new URL(JWKS_URL));
    const { payload } = await jwtVerify(token, opts.keyResolver ?? remote, {
      issuer: `https://securetoken.google.com/${opts.projectId}`, audience: opts.projectId, algorithms: ['RS256'],
    });
    if (!payload.sub) throw new Error('sub');
    return payload.sub;
  } catch {
    throw new HttpError(401, 'Sign in again.', 'unauthenticated');
  }
}

export interface Env { [k: string]: string | undefined }

export async function requireUser(req: Request, env: Env = process.env, keyResolver?: JWTVerifyGetKey): Promise<string> {
  const projectId = env.FIREBASE_PROJECT_ID;
  if (!projectId) throw new HttpError(500, 'Server is missing FIREBASE_PROJECT_ID.', 'misconfigured');
  const m = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '');
  if (!m) throw new HttpError(401, 'Sign in first.', 'unauthenticated');
  const emulator = !!env.FIREBASE_AUTH_EMULATOR_HOST && env.VERCEL_ENV !== 'production';
  return verifyIdToken(m[1]!, { projectId, emulator, keyResolver });
}
