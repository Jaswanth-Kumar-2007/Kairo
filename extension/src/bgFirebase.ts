import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { collection, connectFirestoreEmulator, doc, getDoc, getDocsFromServer, initializeFirestore, query, setDoc, where } from 'firebase/firestore';
import { PreferencesSchema, type UsageDay, type AcademicEvent, type Course, type Semester, type Task, type TimetableEntry } from '@kairo/contracts';
import type { Snapshot } from './shared';

// The service worker has no window, so it cannot use the web app's persistent-cache setup. It reads with a plain memory cache
// and shares the signed-in user with the popup through IndexedDB (same extension origin).
const env = import.meta.env;
const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY || 'demo-key', authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'demo-kairo.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'demo-kairo', appId: env.VITE_FIREBASE_APP_ID || 'demo-app',
});
const auth = getAuth(app);
const db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
if (env.VITE_USE_EMULATORS === 'true') { connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true }); connectFirestoreEmulator(db, 'localhost', 8080); }

/** One refresh = 6 small reads. Called at most every 30 minutes to stay far inside the free Spark read quota. */
export async function fetchSnapshot(): Promise<Snapshot | null> {
  await auth.authStateReady();
  const u = auth.currentUser; if (!u) return null;
  const live = (name: string) => query(collection(db, `users/${u.uid}/${name}`), where('deletedAt', '==', null));
  const [tasks, events, entries, courses, semesters, prefs] = await Promise.all([
    getDocsFromServer(live('tasks')), getDocsFromServer(live('academicEvents')), getDocsFromServer(live('timetableEntries')), getDocsFromServer(live('courses')), getDocsFromServer(live('semesters')), getDoc(doc(db, `users/${u.uid}/preferences/main`)),
  ]);
  const p = prefs.exists() ? PreferencesSchema.safeParse(prefs.data()) : null;
  const pr = p?.success ? p.data : null;
  return {
    uid: u.uid, at: Date.now(), tz: pr?.timezone ?? 'UTC', snoozeMin: pr?.snoozeMinutes ?? 10,
    notificationsEnabled: pr?.notificationsEnabled,
    quiet: pr?.quietHours ?? { enabled: false, startMin: 1320, endMin: 420 },
    tasks: tasks.docs.map((d) => d.data() as Task).filter((t) => t.status !== 'completed' && t.status !== 'cancelled'),
    events: events.docs.map((d) => d.data() as AcademicEvent), entries: entries.docs.map((d) => d.data() as TimetableEntry),
    semesters: semesters.docs.map((d) => d.data() as Semester),
    courses: courses.docs.map((d) => { const c = d.data() as Course; return { id: c.id, semesterId: c.semesterId, deletedAt: c.deletedAt, label: `${c.code ? c.code + ' ' : ''}${c.name}` }; }),
  };
}
export const currentUid = async () => { await auth.authStateReady(); return auth.currentUser?.uid ?? null; };

/** Writes this browser's usage for one day (names and seconds only). Returns false if nobody is signed in. */
export async function uploadUsage(d: UsageDay): Promise<boolean> {
  await auth.authStateReady();
  const u = auth.currentUser; if (!u) return false;
  await setDoc(doc(db, `users/${u.uid}/usage/${d.id}`), d);
  return true;
}
