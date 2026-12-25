import { AI_KEY_PATTERN, AI_MODEL_PATTERN, AI_PROVIDER_IDS, aiProvider, type AiProviderId } from '@kairo/contracts';

// Optional bring-your-own AI: provider, model and key. Stored ONLY in this app's local storage (each app keeps its own: web, desktop,
// extension), never in Firestore. It is sent as headers with AI requests and is tried first; if it fails, Kairo's shared AI answers.
const KEY = 'kairo.ai';
const OLD_KEY = 'kairo.geminiKey';
export { AI_KEY_PATTERN };
export interface AiConfig { provider: AiProviderId; model: string; key: string }

export function getAiConfig(): AiConfig | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const j = JSON.parse(raw) as Partial<AiConfig>;
      if (j.provider && (AI_PROVIDER_IDS as readonly string[]).includes(j.provider) && typeof j.key === 'string' && AI_KEY_PATTERN.test(j.key) && (!j.model || AI_MODEL_PATTERN.test(j.model))) return { provider: j.provider, model: j.model ?? '', key: j.key };
    }
    const old = localStorage.getItem(OLD_KEY)?.trim(); // from before providers existed
    if (old && AI_KEY_PATTERN.test(old)) return { provider: 'gemini', model: '', key: old };
  } catch { /* storage unavailable: use the shared AI */ }
  return null;
}
export function setAiConfig(c: AiConfig): void {
  const key = c.key.trim(), model = c.model.trim();
  if (!AI_KEY_PATTERN.test(key)) throw new Error(`That does not look like a ${aiProvider(c.provider).label} API key (16 to 256 letters, digits and . _ - : ~).`);
  if (model && !AI_MODEL_PATTERN.test(model)) throw new Error('That model name is not valid (letters, digits and . _ - : /).');
  localStorage.setItem(KEY, JSON.stringify({ provider: c.provider, model, key }));
  localStorage.removeItem(OLD_KEY);
}
export function clearAiConfig(): void { try { localStorage.removeItem(KEY); localStorage.removeItem(OLD_KEY); } catch { /* ignore */ } }
/** Headers for AI requests; empty when the user has not set their own. */
export function aiHeaders(): Record<string, string> {
  const c = getAiConfig();
  return c ? { 'x-ai-provider': c.provider, 'x-ai-key': c.key, ...(c.model ? { 'x-ai-model': c.model } : {}) } : {};
}
export const maskKey = (k: string) => `${k.slice(0, 4)}…${k.slice(-4)}`;
