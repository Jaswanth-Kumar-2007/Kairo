import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { collection, doc, enableNetwork, limit, onSnapshot, orderBy, query, setDoc, where, type DocumentData, type Query } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  DEFAULT_PREFERENCES, PreferencesSchema, type AcademicEvent, type Activity, type Assessment, type FinalGrade, type Course, type Goal, type Preferences,
  type FocusSession, type Reminder, type Semester, type Task, type TimetableEntry, type VaultItem,
} from '@kairo/contracts';
import { db } from '../lib/firebase';
import { getDeviceId } from '../lib/device';
import { deviceName } from '../lib/platform';
import { reportError } from '../lib/errors';
import { lifecycle } from './lifecycle';
import { Actions } from './actions';
import type { DataState } from './types';

const browserTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

interface Ctx { state: DataState; actions: Actions; uid: string; email: string | null; now: number }
const DataCtx = createContext<Ctx | null>(null);

export function useData(): Ctx {
  const c = useContext(DataCtx);
  if (!c) throw new Error('useData outside DataProvider');
  return c;
}

const LIVE = (path: string, uid: string) => query(collection(db, `users/${uid}/${path}`), where('deletedAt', '==', null));

export const APP_VERSION = '4.1.0';

export function DataProvider({ user, children }: { user: User; children: ReactNode }) {
  const uid = user.uid;
  const [now, setNow] = useState(Date.now());
  const [parts, setParts] = useState({
    tasks: [] as Task[], goals: [] as Goal[], semesters: [] as Semester[], courses: [] as Course[], assessments: [] as Assessment[], finalGrades: [] as FinalGrade[],
    entries: [] as TimetableEntry[], events: [] as AcademicEvent[], reminders: [] as Reminder[], activity: [] as Activity[], vault: [] as VaultItem[], focusSessions: [] as FocusSession[],
  });
  const [prefs, setPrefs] = useState<Preferences>(() => DEFAULT_PREFERENCES(browserTz(), user.displayName ?? ''));
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const [cacheFlags, setCacheFlags] = useState<Record<string, boolean>>({});
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const prefsWritten = useRef(false);
  // When the server last confirmed our data (a snapshot that did not come from the cache and has nothing waiting to upload). Kept across restarts.
  const [lastSyncAt, setLastSyncAt] = useState<number>(() => { try { return Number(localStorage.getItem('kairo.lastSync')) || 0; } catch { return 0; } });
  const markSyncedRef = useRef<() => void>(() => {});
  const markSynced = () => { const t = Date.now(); setLastSyncAt(t); try { localStorage.setItem('kairo.lastSync', String(t)); } catch { /* storage unavailable */ } };
  markSyncedRef.current = markSynced;
  // Firestore reconnects by itself; nudge it the moment the browser regains a connection instead of waiting for its back-off timer.
  useEffect(() => { const on = () => { void enableNetwork(db).catch(() => {}); }; window.addEventListener('online', on); return () => window.removeEventListener('online', on); }, []);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);

  useEffect(() => {
    const unsubs: Array<() => void> = [];
    const mark = (k: string, fromCache: boolean, hasPending: boolean) => {
      setLoaded((s) => (s[k] ? s : { ...s, [k]: true }));
      setCacheFlags((s) => (s[k] === fromCache ? s : { ...s, [k]: fromCache }));
      setPending((s) => (s[k] === hasPending ? s : { ...s, [k]: hasPending }));
      if (!fromCache && !hasPending) markSynced();
    };
    const listen = <T extends keyof typeof parts>(key: T, q: Query<DocumentData>) => {
      unsubs.push(onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
        setParts((p) => ({ ...p, [key]: snap.docs.map((d) => d.data()) as never }));
        mark(key, snap.metadata.fromCache, snap.metadata.hasPendingWrites);
      }, (err) => {
        // Never leave the UI on a skeleton forever: mark as loaded and tell the user.
        mark(key, true, false);
        reportError(`Couldn't load ${key}`, err);
      }));
    };
    listen('tasks', LIVE('tasks', uid));
    listen('goals', LIVE('goals', uid));
    listen('semesters', LIVE('semesters', uid));
    listen('courses', LIVE('courses', uid));
    listen('assessments', LIVE('assessments', uid));
    listen('finalGrades', LIVE('finalGrades', uid));
    listen('entries', LIVE('timetableEntries', uid));
    listen('events', LIVE('academicEvents', uid));
    listen('vault', LIVE('vaultItems', uid));
    listen('focusSessions', LIVE('focusSessions', uid));
    // Reminders: only the recent window, to keep Firestore reads (Spark: 50K/day) low.
    listen('reminders', query(collection(db, `users/${uid}/reminders`), where('fireAtUtc', '>=', Date.now() - 7 * 86400000)));
    listen('activity', query(collection(db, `users/${uid}/activity`), orderBy('at', 'desc'), limit(40)));

    unsubs.push(onSnapshot(doc(db, `users/${uid}/preferences/main`), { includeMetadataChanges: true }, (snap) => {
      if (snap.exists()) {
        const parsed = PreferencesSchema.safeParse(snap.data());
        if (parsed.success) setPrefs(parsed.data);
      } else if (!snap.metadata.fromCache && !prefsWritten.current && !lifecycle.deleting) {
        // First sign-in on a server-confirmed empty profile: seed defaults exactly once.
        prefsWritten.current = true;
        const d = DEFAULT_PREFERENCES(browserTz(), user.displayName ?? '');
        setDoc(doc(db, `users/${uid}/preferences/main`), d).catch((e) => console.error('seed prefs', e));
        setPrefs(d);
      }
      mark('prefs', snap.metadata.fromCache, snap.metadata.hasPendingWrites);
    }));
    return () => unsubs.forEach((u) => u());
  }, [uid, user.displayName]);

  const stateRef = useRef<DataState>(null as unknown as DataState);
  const state: DataState = useMemo(() => ({
    ...parts, prefs,
    ready: ['tasks', 'goals', 'semesters', 'courses', 'assessments', 'finalGrades', 'entries', 'events', 'vault', 'focusSessions', 'reminders', 'activity', 'prefs'].every((k) => loaded[k]),
    fromCache: Object.values(cacheFlags).some(Boolean),
    pendingWrites: Object.values(pending).some(Boolean),
    lastSyncAt,
  }), [parts, prefs, loaded, cacheFlags, pending, lastSyncAt]);
  stateRef.current = state;

  const actions = useMemo(
    () => new Actions({ uid, deviceId: getDeviceId(), state: () => stateRef.current, markSynced: () => markSyncedRef.current() }),
    [uid],
  );

  // A finished semester switches its own weekly class reminders off (writes only if something is still ringing).
  useEffect(() => { if (state.ready) actions.tidyClassReminders(); }, [state.ready, state.semesters, state.courses, state.entries, actions]);

  // Register this device and keep a heartbeat so every app can show who is online (best effort).
  useEffect(() => {
    const beat = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setDoc(doc(db, `users/${uid}/devices/${getDeviceId()}`), {
        id: getDeviceId(), platform: 'web', name: deviceName()   /* the rules accept only 'android' or 'web'; the name says which app */, lastSeenAt: Date.now(), appVersion: APP_VERSION,
      }).catch(() => {});
    };
    beat();
    const t = setInterval(beat, 60_000);
    document.addEventListener('visibilitychange', beat);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', beat); };
  }, [uid]);

  const value = useMemo(() => ({ state, actions, uid, email: user.email, now }), [state, actions, uid, user.email, now]);
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>;
}
