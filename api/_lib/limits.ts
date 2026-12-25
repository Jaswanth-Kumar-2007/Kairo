import { HttpError } from './http';

// Best-effort per-instance limiter (serverless instances do not share memory). It protects the free Gemini quota
// from a runaway client, not from a determined attacker; the real cap is Gemini's own free-tier limit.
const hits = new Map<string, number[]>();
export function rateLimit(key: string, max: number, windowMs: number, now = Date.now()): void {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) throw new HttpError(429, 'Too many requests. Try again later.', 'rate_limited');
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (v.every((t) => now - t >= windowMs)) hits.delete(k);
}
export const _resetLimits = () => hits.clear();
