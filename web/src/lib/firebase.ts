import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import {
  connectFirestoreEmulator, initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
} from 'firebase/firestore';

const env = import.meta.env;
export const useEmulators = env.VITE_USE_EMULATORS === 'true';

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'demo-key',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'demo-kairo.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'demo-kairo',
  appId: env.VITE_FIREBASE_APP_ID || 'demo-app',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
};
const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
// Offline-first: IndexedDB cache shared across tabs; writes queue while offline and replay on reconnect.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

// Extension pages (chrome-extension://) have no useful hostname; the emulators always run on localhost there.
const host = location.protocol.startsWith('http') ? location.hostname : 'localhost';

if (useEmulators) {
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, host, 8080);
}
