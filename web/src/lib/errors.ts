type Listener = (msg: string) => void;
const listeners = new Set<Listener>();

export function onError(l: Listener): () => void { listeners.add(l); return () => { listeners.delete(l); }; }

export function reportError(prefix: string, err: unknown): void {
  const code = (err as { code?: string })?.code;
  const detail = code === 'permission-denied' ? 'permission denied by security rules'
    : code === 'resource-exhausted' ? 'daily free quota reached; changes are kept on this device and will sync later'
    : (err as Error)?.message ?? String(err);
  console.error(prefix, err);
  listeners.forEach((l) => l(`${prefix}: ${detail}`));
}
