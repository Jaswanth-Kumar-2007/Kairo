import { useEffect, useRef, useState } from 'react';
import { BrowserRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { isDesktop } from './lib/platform';
import { auth } from './lib/firebase';
import { DataProvider, useData } from './data/store';
import { useDesktopUsageUpload } from './data/usage';
import { AuthScreen } from './ui/AuthScreen';
import { Shell } from './ui/Shell';
import { Dashboard } from './pages/Dashboard';
import { TasksPage } from './pages/Tasks';
import { DsaPage } from './pages/Dsa';
import { PlannerPage } from './pages/Planner';
import { VaultPage } from './pages/Vault';
import { CalendarPage } from './pages/Calendar';
import { InfoPage } from './pages/Info';
import { NoteEditorPage } from './pages/NoteEditor';
import { AssistantPage } from './pages/Assistant';
import { GoalsPage } from './pages/Goals';
import { GradesPage } from './pages/Grades';
import { SettingsPage } from './pages/Settings';
import { OrbitMark } from './ui/Icons';
import { FocusPage } from './pages/Focus';
import { Companion } from './companion/Companion';
import { MascotGallery } from './companion/Gallery';
import { listenTauri } from './companion/bridge';

/** The desktop mascot asks the main window to open a page. */
/** Desktop main window only: uploads this computer's program time when the user switched sharing on (see data/usage.ts). */
function UsageUploader() {
  const { uid } = useData();
  useDesktopUsageUpload(uid, !location.pathname.startsWith('/companion'));
  return null;
}

function DesktopNav() {
  const nav = useNavigate();
  // Tauri delivers "navigate" to every window's global listener, not only the one it was sent to. The mascot window must ignore it,
  // otherwise "Open Kairo" turned the little mascot window into a copy of the whole website.
  const mascot = useRef(location.pathname.startsWith('/companion')).current;
  useEffect(() => {
    if (mascot) return;
    let un = () => {}; listenTauri<string>('kairo-navigate', (p) => nav(p)).then((u) => { un = u; }); return () => un();
  }, [nav, mascot]);
  return null;
}


export default function App() {
  return location.pathname === '/mascot' ? <MascotGallery /> : <Main />;
}

function Main() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  // The desktop app opens on the sign-in / create-account screen, unless "Keep me signed in on this computer" was ticked there.
  const [gate, setGate] = useState(() => isDesktop() && !location.pathname.startsWith('/companion'));
  useEffect(() => {
    if (!gate) return;
    let live = true;
    (async () => {
      await auth.authStateReady();
      if (sessionStorage.getItem('kairo.boot') !== '1') {
        sessionStorage.setItem('kairo.boot', '1');
        if (localStorage.getItem('kairo.desktop.keep') !== '1' && auth.currentUser) await signOut(auth).catch(() => {});
      }
      if (live) setGate(false);
    })();
    return () => { live = false; };
  }, [gate]);
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  if (gate || user === undefined) return <div className="boot" data-testid="boot"><OrbitMark size={96} /></div>;
  // The mascot window has no sign-in screen of its own: it stays hidden until the main window has signed in.
  if (!user) return location.pathname.startsWith('/companion') ? null : <AuthScreen />;
  return (
    <DataProvider key={user.uid} user={user}>
      <BrowserRouter>
        <DesktopNav />
        <UsageUploader />
        <Routes>
          <Route path="companion" element={<Companion />} />
          <Route element={<Shell />}>
            <Route index element={<Dashboard />} />
            <Route path="tasks" element={<TasksPage />} />
            <Route path="dsa" element={<DsaPage />} />
            <Route path="planner" element={<PlannerPage />} />
            <Route path="info" element={<InfoPage />} />
            {!isDesktop() && <Route path="calendar" element={<CalendarPage />} />}
            <Route path="goals" element={<GoalsPage />} />
            <Route path="grades" element={<GradesPage />} />
            <Route path="focus" element={<FocusPage />} />
            <Route path="vault" element={<VaultPage />} />
            <Route path="vault/:id" element={<NoteEditorPage />} />
            <Route path="assistant" element={<AssistantPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<div className="empty"><b>Page not found</b></div>} />
          </Route>
        </Routes>
      </BrowserRouter>
    </DataProvider>
  );
}
