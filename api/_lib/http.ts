export class HttpError extends Error {
  constructor(public status: number, message: string, public code = 'error') { super(message); }
}

// Auth is a bearer token, not a cookie, so any origin may call (web, extension, desktop) without CSRF exposure.
const CORS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'authorization, content-type, x-gemini-key, x-ai-provider, x-ai-model, x-ai-key, x-ai-strict, x-ai-private',
  'access-control-max-age': '86400',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS } });
}

/** Wraps a handler: CORS preflight, method check, and error -> JSON. Never leaks stack traces or upstream bodies. */
export function route(method: 'GET' | 'POST', fn: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (req.method !== method) return json({ error: 'method_not_allowed' }, 405);
    try { return await fn(req); } catch (e) {
      if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status);
      console.error('unhandled api error', e instanceof Error ? e.name : typeof e);
      return json({ error: 'internal', message: 'Something went wrong.' }, 500);
    }
  };
}
