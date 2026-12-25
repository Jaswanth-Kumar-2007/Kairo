import { useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from './lib/firebase';
import { DataProvider } from './data/store';
import { AuthScreen } from './ui/AuthScreen';
import { Shell } from './ui/Shell';
import { Dashboard } from './pages/Dashboard';
import { TasksPage } from './pages/Tasks';
import { PlannerPage } from './pages/Planner';
import { VaultPage } from './pages/Vault';
import { AssistantPage } from './pages/Assistant';
import { GoalsPage } from './pages/Goals';
import { GradesPage } from './pages/Grades';
import { SettingsPage } from './pages/Settings';
import { Skeleton } from './ui/common';
import { FocusPage } from './pages/Focus';
import { Companion } from './companion/Companion';
import { MascotGallery } from './companion/Gallery';
import { listenTauri } from './companion/bridge';

/** The desktop mascot asks the main window to open a page. */
function DesktopNav() {
  const nav = useNavigate();
  useEffect(() => { let un = () => {}; listenTauri<string>('kairo-navigate', (p) => nav(p)).then((u) => { un = u; }); return () => un(); }, [nav]);
  return null;
}


export default function App() {
  return location.pathname === '/mascot' ? <MascotGallery /> : <Main />;
}

function Main() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  if (user === undefined) return <div style={{ padding: 40, maxWidth: 420 }}><Skeleton rows={3} /></div>;
  // The mascot window has no sign-in screen of its own: it stays hidden until the main window has signed in.
  if (!user) return location.pathname.startsWith('/companion') ? null : <AuthScreen />;
  return (
    <DataProvider key={user.uid} user={user}>
      <BrowserRouter>
        <DesktopNav />
        <Routes>
          <Route path="companion" element={<Companion />} />
          <Route element={<Shell />}>
            <Route index element={<Dashboard />} />
            <Route path="tasks" element={<TasksPage />} />
            <Route path="planner" element={<PlannerPage />} />
            <Route path="goals" element={<GoalsPage />} />
            <Route path="grades" element={<GradesPage />} />
            <Route path="focus" element={<FocusPage />} />
            <Route path="vault" element={<VaultPage />} />
            <Route path="assistant" element={<AssistantPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<div className="empty"><b>Page not found</b></div>} />
          </Route>
        </Routes>
      </BrowserRouter>
    </DataProvider>
  );
}
