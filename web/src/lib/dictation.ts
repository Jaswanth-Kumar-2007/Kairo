/**
 * Voice typing with the browser's own speech recognition (Chrome and Edge provide it; Firefox and some embedded views do not).
 * Kairo never records or stores audio: the browser turns speech into text and hands us the words. Everything is wrapped so a missing
 * microphone, a denied permission or an unsupported browser gives a short message and never an error page.
 */
interface Rec { lang: string; interimResults: boolean; continuous: boolean; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null; onerror: ((e: { error?: string }) => void) | null; onend: (() => void) | null; start(): void; stop(): void; abort(): void }
type RecCtor = new () => Rec;
const ctor = (): RecCtor | null => { const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor }; return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null; };
export const dictationSupported = (): boolean => typeof window !== 'undefined' && ctor() !== null;

const MESSAGES: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked. Allow it in the browser’s site settings.',
  'service-not-allowed': 'Voice input is turned off for this browser.',
  'no-speech': 'Did not catch that. Try again.',
  'audio-capture': 'No microphone was found.',
  network: 'Voice input needs an internet connection.',
};

export interface Dictation { stop(): void }
/** Starts listening. `onText` receives the words so far (interim results too); `onEnd` fires once when listening stops. */
export function startDictation(onText: (text: string) => void, onEnd: (note?: string) => void, lang = navigator.language || 'en-US'): Dictation | null {
  const C = ctor(); if (!C) { onEnd('Voice input is not supported in this browser.'); return null; }
  let note: string | undefined, done = false;
  const finish = () => { if (!done) { done = true; onEnd(note); } };
  try {
    const r = new C(); r.lang = lang; r.interimResults = true; r.continuous = false;
    r.onresult = (e) => { let t = ''; for (let i = 0; i < e.results.length; i++) t += e.results[i]![0]?.transcript ?? ''; onText(t.trim()); };
    r.onerror = (e) => { note = MESSAGES[e.error ?? ''] ?? `Voice input failed (${e.error ?? 'unknown'}).`; };
    r.onend = finish;
    r.start();
    return { stop: () => { try { r.stop(); } catch { finish(); } } };
  } catch { note = 'Voice input could not start.'; finish(); return null; }
}
