// Optional bring-your-own Gemini key. Stored ONLY in this app's local storage (each app keeps its own: web, desktop, extension),
// never in Firestore. It is sent as a header with AI requests so the user can swap it when their credits run out.
const KEY = 'kairo.geminiKey';
export const AI_KEY_PATTERN = /^[A-Za-z0-9._-]{20,256}$/;

export function getAiKey(): string | null {
  try { const v = localStorage.getItem(KEY)?.trim(); return v && AI_KEY_PATTERN.test(v) ? v : null; } catch { return null; }
}
export function setAiKey(v: string): void {
  const t = v.trim();
  if (!AI_KEY_PATTERN.test(t)) throw new Error('That does not look like a Gemini API key (20 to 256 letters, digits, dots, dashes).');
  localStorage.setItem(KEY, t);
}
export function clearAiKey(): void { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
export const maskKey = (k: string) => `${k.slice(0, 4)}…${k.slice(-4)}`;
