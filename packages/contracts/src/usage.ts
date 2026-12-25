import { z } from 'zod';

/**
 * One device's usage for one day, synced to the account so every app shows the same picture:
 * Android app time, desktop program time, and time on the websites the browser extension may read.
 * Only a name (app, program or site) and whole seconds are stored. Never window titles, page addresses, content or keystrokes.
 * Each device only writes its own documents (`<day>_<deviceId>`), so devices never overwrite each other.
 */
export const USAGE_KINDS = ['android', 'web', 'windows', 'linux', 'extension'] as const;
export type UsageKind = (typeof USAGE_KINDS)[number];
export const USAGE_MAX_ITEMS = 300;

export const UsageDaySchema = z.object({
  id: z.string().min(1).max(100),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  deviceId: z.string().min(1).max(64),
  kind: z.enum(USAGE_KINDS),
  name: z.string().max(60),
  items: z.record(z.string().min(1).max(80), z.number().int().min(0).max(86_400)),
  updatedAt: z.number().int().nonnegative(),
});
export type UsageDay = z.infer<typeof UsageDaySchema>;

export const usageDocId = (day: string, deviceId: string) => `${day}_${deviceId}`;

/** Cleans a raw name→seconds map: trims names, drops empties and junk, caps seconds at a day and keeps the biggest USAGE_MAX_ITEMS. */
export function cleanUsageItems(raw: Record<string, number>): Record<string, number> {
  const out: Array<[string, number]> = [];
  for (const [k, v] of Object.entries(raw)) {
    const name = k.trim().slice(0, 80);
    const s = Math.round(Number(v));
    if (name && Number.isFinite(s) && s > 0) out.push([name, Math.min(s, 86_400)]);
  }
  return Object.fromEntries(out.sort((a, b) => b[1] - a[1]).slice(0, USAGE_MAX_ITEMS));
}

export interface UsageSummary {
  /** Per device kind, the seconds that device kind recorded and its top items. */
  devices: Array<{ kind: UsageKind; name: string; seconds: number; top: Array<[string, number]> }>;
  /** Items with the same name on different devices are added together (YouTube on the phone plus youtube.com in the browser). */
  items: Array<{ name: string; seconds: number; kinds: UsageKind[] }>;
}

/** Combines every device's documents for one or more days. Total time is per device (browser time is also inside the desktop browser program), so no grand total is claimed. */
export function summarizeUsage(days: UsageDay[], topN = 8): UsageSummary {
  const byDevice = new Map<string, { kind: UsageKind; name: string; seconds: number; items: Map<string, number> }>();
  const byItem = new Map<string, { seconds: number; kinds: Set<UsageKind> }>();
  for (const d of days) {
    const key = d.deviceId;
    const dev = byDevice.get(key) ?? { kind: d.kind, name: d.name, seconds: 0, items: new Map() };
    for (const [n, s] of Object.entries(d.items)) {
      dev.seconds += s; dev.items.set(n, (dev.items.get(n) ?? 0) + s);
      const key2 = n.toLowerCase().replace(/^www\./, '').replace(/\.(com|tv|org|net)$/, '');
      const it = byItem.get(key2) ?? { seconds: 0, kinds: new Set<UsageKind>() };
      it.seconds += s; it.kinds.add(d.kind); byItem.set(key2, it);
    }
    byDevice.set(key, dev);
  }
  const label = new Map<string, string>();
  for (const d of days) for (const n of Object.keys(d.items)) { const k = n.toLowerCase().replace(/^www\./, '').replace(/\.(com|tv|org|net)$/, ''); if (!label.has(k) || n.length < label.get(k)!.length) label.set(k, n); }
  return {
    devices: [...byDevice.values()].sort((a, b) => b.seconds - a.seconds).map((d) => ({ kind: d.kind, name: d.name, seconds: d.seconds, top: [...d.items.entries()].sort((a, b) => b[1] - a[1]).slice(0, topN) })),
    items: [...byItem.entries()].sort((a, b) => b[1].seconds - a[1].seconds).slice(0, 20).map(([k, v]) => ({ name: label.get(k) ?? k, seconds: v.seconds, kinds: [...v.kinds] })),
  };
}

export function fmtDuration(seconds: number): string {
  const m = Math.round(seconds / 60);
  if (m < 1) return seconds < 30 ? '<1 min' : '1 min';
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}
