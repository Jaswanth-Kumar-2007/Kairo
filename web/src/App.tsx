import { useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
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
import { SettingsPage } from './pages/Settings';
import { Skeleton } from './ui/common';

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  if (user === undefined) return <div style={{ padding: 40, maxWidth: 420 }}><Skeleton rows={3} /></div>;
  if (!user) return <AuthScreen />;
  return (
    <DataProvider key={user.uid} user={user}>
      <BrowserRouter>
        <Routes>
          <Route element={<Shell />}>
            <Route index element={<Dashboard />} />
            <Route path="tasks" element={<TasksPage />} />
            <Route path="planner" element={<PlannerPage />} />
            <Route path="goals" element={<GoalsPage />} />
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
