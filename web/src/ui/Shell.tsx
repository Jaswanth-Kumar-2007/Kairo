import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { DsaReminder } from '../pages/Dsa';
import { Calendar, GradeCap, Info, Month, Home, Logo, Settings, Target, Sparkle, Tasks, Timer, Vault } from './Icons';
import { useFocusTicker } from '../data/useFocusTicker';
import { useData } from '../data/store';
import { Toasts } from './common';
import { isDesktop } from '../lib/platform';

const NAV = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/tasks', label: 'Tasks', icon: Tasks },
  { to: '/planner', label: 'Planner', icon: Calendar },
  // The month / week / day calendar is a website feature (the desktop app and the phone keep the Planner).
  ...(isDesktop() ? [] : [{ to: '/calendar', label: 'Calendar', icon: Month }]),
  { to: '/goals', label: 'Goals', icon: Target },
  { to: '/grades', label: 'Grades', icon: GradeCap },
  { to: '/focus', label: 'Focus', icon: Timer },
  { to: '/vault', label: 'Vault', icon: Vault },
  { to: '/assistant', label: 'Assistant', icon: Sparkle },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/info', label: 'Info', icon: Info, sideOnly: true as boolean | undefined },
];

export function Shell() {
  const { state, actions } = useData();
  const [syncMsg, setSyncMsg] = useState('');
  const [syncing, setSyncing] = useState(false);
  async function syncNow() { setSyncing(true); setSyncMsg(''); const r = await actions.syncNow(); setSyncing(false); setSyncMsg(r.message); setTimeout(() => setSyncMsg(''), 6000); }
  useFocusTicker();
  const theme = state.prefs.theme;
  useEffect(() => {
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
    if (theme !== 'system') return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);

  const offline = state.fromCache && state.ready;
  const status = (
    <div className="status-bar" role="status">
      <span className={`dot ${offline || state.pendingWrites ? 'off' : ''}`} />
      {offline ? 'Offline: changes saved on this device' : state.pendingWrites ? 'Syncing…' : 'Synced'}
      <button type="button" className="btn" data-testid="sync-now" disabled={syncing} onClick={syncNow} style={{ marginLeft: 8, padding: '2px 8px' }}>{syncing ? 'Syncing…' : 'Sync now'}</button>
      {syncMsg && <span className="faint" role="status" data-testid="sync-msg"> {syncMsg}</span>}
      {state.lastSyncAt > 0 && <span className="faint" data-testid="last-sync"> · last sync {new Date(state.lastSyncAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>}
    </div>
  );
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><Logo /> Kairo</div>
        <nav className="nav" aria-label="Primary">
          {NAV.map(({ to, label, icon: I, end }) => <NavLink key={to} to={to} end={end}><I />{label}</NavLink>)}
        </nav>
        <div className="spacer" />
        {status}
      </aside>
      <main className="main">
        {offline && <div className="banner" role="status">You’re offline. Everything keeps working and will sync when you reconnect.</div>}
        {!isDesktop() && <DsaReminder />}
        <Outlet />
      </main>
      <nav className="tabbar" aria-label="Primary">
        {NAV.filter((n) => !('sideOnly' in n && n.sideOnly)).map(({ to, label, icon: I, end }) => <NavLink key={to} to={to} end={end}><I />{label}</NavLink>)}
      </nav>
      <Toasts />
    </div>
  );
}
