import { useState, type FormEvent } from 'react';
import {
  createUserWithEmailAndPassword, GoogleAuthProvider, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, updateProfile,
} from 'firebase/auth';
import { auth, useEmulators } from '../lib/firebase';
import { Field, PasswordInput, Spinner } from './common';
import { Logo, OrbitMark } from './Icons';
import { isDesktop } from '../lib/platform';

const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'Email or password is incorrect.',
  'auth/user-not-found': 'No account with that email.',
  'auth/wrong-password': 'Email or password is incorrect.',
  'auth/email-already-in-use': 'An account with that email already exists. Try signing in.',
  'auth/weak-password': 'Use at least 6 characters.',
  'auth/invalid-email': 'That email address does not look right.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
  'auth/too-many-requests': 'Too many attempts. Wait a moment and try again.',
  'auth/popup-closed-by-user': 'Sign-in was cancelled.',
};

// Google sign-in needs the provider enabled in Firebase and a real browser popup (not available in the desktop webview).
const googleEnabled = !useEmulators && import.meta.env.VITE_ENABLE_GOOGLE === 'true' && !('__TAURI_INTERNALS__' in window);

export function AuthScreen() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [keep, setKeep] = useState(() => localStorage.getItem('kairo.desktop.keep') === '1');

  const fail = (e: unknown) => setError(MESSAGES[(e as { code?: string }).code ?? ''] ?? 'Something went wrong. Please try again.');

  async function submit(e: FormEvent) {
    e.preventDefault(); setError(''); setInfo('');
    if (mode === 'up' && !name.trim()) return setError('Enter your name.');
    setBusy(true);
    if (isDesktop()) { try { localStorage.setItem('kairo.desktop.keep', keep ? '1' : '0'); } catch { /* ignore */ } }
    try {
      if (mode === 'up') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: name.trim() });
      } else await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) { fail(err); } finally { setBusy(false); }
  }
  async function google() {
    setError(''); setBusy(true);
    try { await signInWithPopup(auth, new GoogleAuthProvider()); } catch (err) { fail(err); } finally { setBusy(false); }
  }
  async function reset() {
    setError(''); setInfo('');
    if (!email.trim()) return setError('Enter your email first.');
    try { await sendPasswordResetEmail(auth, email.trim()); setInfo('If that account exists, a reset link is on its way.'); } catch (err) { fail(err); }
  }

  return (
    <div className="auth">
      <aside className="auth-art">
        <div className="row"><Logo size={30} /><b style={{ fontSize: 18 }}>Kairo</b></div>
        <div className="auth-orbit" data-testid="orbit"><OrbitMark size={190} /></div>
        <div>
        <h1>The right moment, every day.</h1>
        <p style={{ opacity: .7, maxWidth: 360 }}>Tasks, classes and goals in one place, with reminders that fire even when the app is closed.</p>
        </div>
      </aside>
      <main className="auth-form">
        <form onSubmit={submit} noValidate>
          <div><h1 style={{ fontSize: 24 }}>{mode === 'in' ? 'Welcome back' : 'Create your account'}</h1>
            <p className="muted" style={{ margin: '6px 0 0' }}>{mode === 'in' ? 'Sign in to continue.' : 'Your data syncs across Android and the web.'}</p></div>
          {mode === 'up' && <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></Field>}
          <Field label="Email"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></Field>
          <Field label="Password"><PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} required /></Field>
          {isDesktop() && <label className="toggle"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Keep me signed in on this computer</label>}
          {error && <div className="err" role="alert">{error}</div>}
          {info && <div className="muted small" role="status">{info}</div>}
          <button className="btn primary" disabled={busy} type="submit">{busy ? <><Spinner /> Please wait…</> : mode === 'in' ? 'Sign in' : 'Create account'}</button>
          {googleEnabled && <button className="btn" type="button" onClick={google} disabled={busy}>Continue with Google</button>}
          <div className="row small muted" style={{ justifyContent: 'space-between' }}>
            <button type="button" className="btn ghost sm" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setError(''); }}>
              {mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'}
            </button>
            {mode === 'in' && <button type="button" className="btn ghost sm" onClick={reset}>Forgot password?</button>}
          </div>
          {useEmulators && <div className="faint small">Development build: connected to local Firebase emulators.</div>}
        </form>
      </main>
    </div>
  );
}
