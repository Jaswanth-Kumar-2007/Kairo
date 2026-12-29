import {
  activeAlerts, classOccursOn, inQuietHours, isDsaTask, pruneAlertState, visibleAlerts, advance, stopFocus, startFocus, DEFAULT_FOCUS_PLAN, parseRun,
  type AcademicEvent, type AlertState, type CompanionAlert, type Course, type Semester, type FinishedFocus, type FocusRun, type Task, type TimetableEntry,
} from '@kairo/contracts';

/** Everything the background worker needs, copied here by the popup (when it is open) and refreshed from Firestore every 30 min. */
export interface Snapshot {
  uid: string; at: number; tz: string; snoozeMin: number; notificationsEnabled?: boolean;
  quiet: { enabled: boolean; startMin: number; endMin: number };
  tasks: Task[]; events: AcademicEvent[]; entries: TimetableEntry[]; courses: Array<Pick<Course, 'id' | 'semesterId' | 'deletedAt'> & { label: string }>; semesters: Semester[];
}
export interface StoredAlertState extends AlertState { notified: Record<string, number> }
export interface NudgeConfig { sites: string[] }

export const K = {
  snapshot: 'kairo.snapshot', alerts: 'kairo.alerts', focus: 'kairo.focus', pending: 'kairo.focus.pending',
  nudge: 'kairo.nudge', pause: 'kairo.nudge.pause', captures: 'kairo.captures',
  usageOn: 'kairo.usage.on', usageDay: 'kairo.usage.day', usageDevice: 'kairo.usage.device', usageSent: 'kairo.usage.sent',
} as const;

/** Sites suggested in the popup. Nothing is watched until the user grants access to a site. */
export const SUGGESTED_SITES = ['youtube.com', 'netflix.com', 'instagram.com', 'primevideo.com', 'hotstar.com', 'reddit.com', 'x.com', 'facebook.com', 'tiktok.com'];
/** Firefox runs this same extension, but its notifications cannot have buttons, a priority or "stay until clicked". */
export const isFirefox = typeof navigator !== 'undefined' && /Firefox\//.test(navigator.userAgent);
type NoteOptions = chrome.notifications.NotificationOptions<true>;
/** Notification options that every browser accepts: the extras are dropped where the browser does not support them. */
export const noteOptions = (o: NoteOptions): NoteOptions => {
  if (!isFirefox) return o;
  const { buttons: _b, priority: _p, requireInteraction: _r, ...rest } = o as NoteOptions & { requireInteraction?: boolean };
  return rest as NoteOptions;
};

/** Smallest and largest focus block the popup accepts (minutes). */
export const FOCUS_MIN = 1, FOCUS_MAX = 180;
export const clampFocusMin = (v: unknown, fallback = DEFAULT_FOCUS_PLAN.focusMin) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(FOCUS_MAX, Math.max(FOCUS_MIN, n)) : fallback;
};
/** True when `host` is `site` or one of its sub-domains (m.youtube.com for youtube.com). */
export const hostMatches = (host: string, site: string) => host === site || host.endsWith(`.${site}`);
export const HOST_RE = /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/;

export const get = async <T>(key: string, fallback: T): Promise<T> => ((await chrome.storage.local.get(key))[key] as T | undefined) ?? fallback;
export const set = (key: string, value: unknown) => chrome.storage.local.set({ [key]: value });

export const emptyAlerts = (): StoredAlertState => ({ dismissed: {}, snoozed: {}, notified: {} });
export async function loadAlertState(): Promise<StoredAlertState> {
  const v = await get<Partial<StoredAlertState>>(K.alerts, {});
  return { dismissed: v.dismissed ?? {}, snoozed: v.snoozed ?? {}, notified: v.notified ?? {} };
}
export async function saveAlertState(s: StoredAlertState, now: number) {
  const p = pruneAlertState(s, now);
  const notified = Object.fromEntries(Object.entries(s.notified).filter(([, t]) => now - t < 3 * 86400_000));
  await set(K.alerts, { ...p, notified });
}

export interface Evaluation { shown: CompanionAlert[]; badge: string; overdue: boolean; quiet: boolean }
export function evaluate(snap: Snapshot | null, st: StoredAlertState, now: number): Evaluation {
  if (!snap) return { shown: [], badge: '', overdue: false, quiet: false };
  const labels = new Map(snap.courses.map((c) => [c.id, c.label]));
  const all = activeAlerts({ now, tz: snap.tz, tasks: snap.notificationsEnabled === false ? snap.tasks.filter((task) => !isDsaTask(task)) : snap.tasks, events: snap.events, entries: snap.semesters ? snap.entries.filter((entry) => classOccursOn(entry, now, snap.tz, snap.courses, snap.semesters, snap.events)) : [], courseLabel: (id) => (id ? labels.get(id) ?? '' : '') });
  const quiet = inQuietHours(snap.quiet, now, snap.tz);
  // The badge still counts things during quiet hours (it is silent); only pop-ups are held back.
  const { shown } = visibleAlerts(all, st, now, false, 99);
  return { shown, badge: shown.length ? String(Math.min(99, shown.length)) : '', overdue: shown.some((a) => a.overdue), quiet };
}

// ---- focus (stored in chrome.storage so the background worker and the popup agree) ----
export const loadFocus = async (): Promise<FocusRun | null> => parseRun(JSON.stringify(await get<unknown>(K.focus, null)));
export async function startExtFocus(label: string, focusMin = DEFAULT_FOCUS_PLAN.focusMin, now = Date.now()) {
  await set(K.focus, startFocus({ ...DEFAULT_FOCUS_PLAN, focusMin }, now, { label }));
}
export async function stopExtFocus(now = Date.now()): Promise<FinishedFocus | null> {
  const run = await loadFocus(); await chrome.storage.local.remove(K.focus);
  const f = run ? stopFocus(run, now) : null;
  if (f) await set(K.pending, [...(await get<FinishedFocus[]>(K.pending, [])), f]);
  return f;
}
/** Moves the run forward; finished blocks are queued for the popup to save (it owns the Firestore connection). */
export async function tickExtFocus(now = Date.now()): Promise<{ run: FocusRun | null; finished: FinishedFocus[] }> {
  const run = await loadFocus();
  if (!run) return { run: null, finished: [] };
  const { finished } = advance(run, now);
  await set(K.focus, run);
  if (finished.length) await set(K.pending, [...(await get<FinishedFocus[]>(K.pending, [])), ...finished]);
  return { run, finished };
}

/** Text the user selected on a page and sent with "Add to Kairo". Only the words are kept: no page address, title or time of day. */
export interface Capture { id: string; text: string }
export const MAX_CAPTURES = 20;
export function cleanCapture(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, 160) : '';
}
