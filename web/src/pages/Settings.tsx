import { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDocs, onSnapshot, writeBatch } from 'firebase/firestore';
import { deleteUser, EmailAuthProvider, reauthenticateWithCredential, signOut } from 'firebase/auth';
import { AI_PROVIDERS, BACKUP_SETS, aiProvider, buildBackup, isValidTimeZone, parseBackup, type ParsedBackup, type AiProviderId, type Preferences } from '@kairo/contracts';
import { aiModels, aiTest, getPushFromHere, pushPurge, pushSend, setPushFromHere } from '../lib/api';
import { auth, db } from '../lib/firebase';
import { APP_VERSION, useData } from '../data/store';
import { lifecycle } from '../data/lifecycle';
import { ValidationError } from '../data/actions';
import { hhmmToMin, minToHHMM, relTime } from '../lib/format';
import { Field, Modal, PasswordInput, Spinner } from '../ui/common';
import { vaultRemoveFile } from '../lib/api';
import { activityClear } from '../companion/bridge';
import { AI_LIST_MAX, getAiList, maskKey, newAiEntry, saveAiList, type AiEntry } from '../lib/aiKey';

import { getStyle, setStyle, type KaiStyle } from '../companion/Kai';
import { isDesktop } from '../lib/platform';
import { getDeviceId } from '../lib/device';
import { disableWebPush, enableWebPush, webPushEnabled, webPushSupported } from '../lib/webpush';
import { getAnim, getAutostart, getReactions, setReactionsPref, getTrack, setTrackPref, applyWatch, getRoam, setRoamPref, mascotEnabled, setAnim, setAutostart, setMascotEnabled, setMascotVisible, type AnimLevel } from '../companion/bridge';
import { TimeInput } from '../ui/DateTime';
import { sendTestNotification, type TestResult } from '../lib/testNotify';
const COLLECTIONS = ['tasks', 'goals', 'semesters', 'courses', 'assessments', 'finalGrades', 'timetableEntries', 'academicEvents', 'vaultItems', 'focusSessions', 'reminders', 'deliveries', 'activity', 'devices', 'preferences'];

export function SettingsPage() {
  const { state, actions, uid, email } = useData();
  const p = state.prefs;
  const [draft, setDraft] = useState<Preferences>(p);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const zones = useMemo(() => {
    const z = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? [];
    return z.includes(p.timezone) ? z : [p.timezone, ...z];
  }, [p.timezone]);
  const set = <K extends keyof Preferences>(k: K, v: Preferences[K]) => { setDraft((d) => ({ ...d, [k]: v })); setSaved(false); };
  const sig = (x: Preferences) => JSON.stringify({ ...x, updatedAt: 0 });   // saving stamps updatedAt, which is not something the user changed
  const dirty = sig(draft) !== sig(p);

  function save() {
    setError('');
    if (!draft.displayName.trim()) return setError('Enter a display name.');
    if (!isValidTimeZone(draft.timezone)) return setError('Unknown time zone.');
    try { actions.savePreferences({ ...draft, displayName: draft.displayName.trim() }); setSaved(true); }
    catch (e) { setError(e instanceof ValidationError ? e.message : 'Could not save settings.'); }
  }
  const OFFSETS: [number, string][] = [[0, 'At due time'], [10, '10 min'], [60, '1 hour'], [1440, '1 day']];

  return (
    <>
      <div className="page-head"><div><h1>Settings</h1><div className="sub">{email}</div></div>
        <div className="row">{saved && !dirty && <span className="small muted" role="status">Saved</span>}<button className="btn primary" onClick={save} disabled={!dirty}>Save changes</button></div></div>
      {error && <div className="banner" role="alert">{error}</div>}
      <div className="stack" style={{ maxWidth: 640, gap: 28 }}>
        <section className="stack"><h2>Profile</h2>
          <Field label="Display name"><input className="input" value={draft.displayName} onChange={(e) => set('displayName', e.target.value)} maxLength={80} aria-label="Display name" /></Field>
          <Field label="Time zone"><select className="input" value={draft.timezone} onChange={(e) => set('timezone', e.target.value)} aria-label="Time zone">
            {zones.map((z) => <option key={z} value={z}>{z}</option>)}</select></Field>
          <div className="muted small">Deadlines, class times and reminders are interpreted in this zone. Changing it re-plans class reminders.</div>
        </section>
        <section className="stack"><h2>Appearance</h2>
          <div className="segmented" role="group" aria-label="Theme" style={{ alignSelf: 'flex-start' }}>
            {(['system', 'light', 'dark'] as const).map((t) => <button key={t} aria-pressed={draft.theme === t} onClick={() => set('theme', t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}</div>
        </section>
        <section className="stack"><h2>Notifications</h2>
          <label className="toggle"><input type="checkbox" checked={draft.notificationsEnabled} onChange={(e) => set('notificationsEnabled', e.target.checked)} /> Reminders enabled</label>
          <div className="muted small">Reminders are delivered by the Android app, even when it is closed. The website plans and syncs them but does not show notifications itself. In the desktop app, the mascot shows them as bubbles while the app is running.</div>
          <div className="field"><span className="label">Default reminders for new tasks with a deadline</span><div className="chips">{OFFSETS.map(([m, l]) => (
            <button key={m} className="chip" aria-pressed={draft.defaultReminderOffsetsMin.includes(m)} onClick={() => set('defaultReminderOffsetsMin', draft.defaultReminderOffsetsMin.includes(m) ? draft.defaultReminderOffsetsMin.filter((x) => x !== m) : [...draft.defaultReminderOffsetsMin, m])}>{l}</button>))}</div></div>
          <Field label="Snooze length (minutes)"><input className="input" style={{ maxWidth: 140 }} inputMode="numeric" value={draft.snoozeMinutes} onChange={(e) => set('snoozeMinutes', Math.max(1, Math.min(1440, Number(e.target.value.replace(/\D/g, '')) || 1)))} aria-label="Snooze minutes" /></Field>
          <label className="toggle"><input type="checkbox" checked={draft.quietHours.enabled} onChange={(e) => set('quietHours', { ...draft.quietHours, enabled: e.target.checked })} /> Quiet hours</label>
          {draft.quietHours.enabled && <div className="grid2" style={{ maxWidth: 360 }}>
            <Field label="From"><TimeInput label="Quiet hours from" value={minToHHMM(draft.quietHours.startMin)} onChange={(v) => v && set('quietHours', { ...draft.quietHours, startMin: hhmmToMin(v) })} /></Field>
            <Field label="Until"><TimeInput label="Quiet hours until" value={minToHHMM(draft.quietHours.endMin)} onChange={(v) => v && set('quietHours', { ...draft.quietHours, endMin: hhmmToMin(v) })} /></Field></div>}
        </section>
        <DevicesSection />
        <ActivitySection />
        <LocalHistorySection />
        <DataSection />
        <PushSection />
        <AiKeySection />
        <section className="stack"><h2>Check notifications</h2><TestNotification /></section>
        {isDesktop() && <DesktopSection />}
        <section className="stack"><h2>Account</h2>
          <div className="row"><button className="btn" onClick={() => signOut(auth)}>Sign out</button><button className="btn danger" onClick={() => setDeleting(true)}>Delete account…</button></div>
          <div className="faint small">User id: {uid}</div>
        </section>
      </div>
      {(dirty || saved) && (
        <div className="savebar" role="region" aria-label="Unsaved changes" data-testid="savebar">
          <span className="small">{dirty ? 'You have unsaved changes.' : 'Saved. Your changes are stored and will sync to your other apps.'}</span>
          <span className="row">{dirty && <button className="btn" onClick={() => { setDraft(p); setSaved(false); setError(''); }}>Discard</button>}
            {dirty && <button className="btn primary" onClick={save}>Save changes</button>}</span>
        </div>)}
      {deleting && <DeleteAccount onClose={() => setDeleting(false)} />}
    </>
  );
}

function DeleteAccount({ onClose }: { onClose: () => void }) {
  const { uid, email } = useData();
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function run() {
    setErr(''); setBusy(true);
    try {
      const user = auth.currentUser!;
      if (user.providerData.some((p) => p.providerId === 'password') && email) {
        await reauthenticateWithCredential(user, EmailAuthProvider.credential(email, pw));
      }
      lifecycle.deleting = true;
      // Stored files first (needs the signed-in session). If any cannot be removed, stop: deleting the account now would orphan them.
      const vault = await getDocs(collection(db, `users/${uid}/vaultItems`));
      for (const d of vault.docs) {
        const path = (d.data().file as { path?: string } | null)?.path;
        if (path) await vaultRemoveFile(path);
      }
      await pushPurge();
      // Delete all of the user's documents first (security rules only allow tombstoned deletes for core docs,
      // so tombstone then purge in two passes), then the auth user.
      for (const name of COLLECTIONS) {
        const snap = await getDocs(collection(db, `users/${uid}/${name}`));
        const docs = snap.docs;
        for (let i = 0; i < docs.length; i += 400) {
          const b = writeBatch(db);
          docs.slice(i, i + 400).forEach((d) => {
            if (d.data().deletedAt === null) b.update(d.ref, { deletedAt: Date.now() });
          });
          await b.commit().catch(() => {});
        }
        for (let i = 0; i < docs.length; i += 400) {
          const b = writeBatch(db);
          docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
          await b.commit();
        }
      }
      await deleteUser(user);
    } catch (e) {
      const code = (e as { code?: string }).code;
      setErr(code === 'auth/invalid-credential' || code === 'auth/wrong-password' ? 'Password is incorrect.'
        : code === 'auth/requires-recent-login' ? 'Please sign out, sign in again, and retry.' : 'Deletion failed. Some data may remain; try again.');
      lifecycle.deleting = false;
      setBusy(false);
    }
  }
  return (
    <Modal title="Delete account" onClose={onClose} footer={<><button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
      <button className="btn danger" onClick={run} disabled={busy || confirm !== 'DELETE'}>{busy ? 'Deleting…' : 'Delete everything'}</button></>}>
      <div className="modal-body">
        <p style={{ margin: 0 }}>This permanently deletes your account and all tasks, courses, goals and reminders on every device. It cannot be undone.</p>
        {auth.currentUser?.providerData.some((p) => p.providerId === 'password') && <Field label="Password"><PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" aria-label="Confirm password" /></Field>}
        <Field label="Type DELETE to confirm"><input className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="Type DELETE" /></Field>
        {err && <div className="err" role="alert">{err}</div>}
      </div>
    </Modal>
  );
}

/** Per-app Gemini key. Swap it when your credits run out; remove it to fall back to Kairo's shared key. */
/** Desktop only: the mascot window and start-with-computer. Nothing here is enabled without an explicit switch. */
function DesktopSection() {
  const [shown, setShown] = useState(mascotEnabled());
  const [anim, setAnimState] = useState<AnimLevel>(getAnim());
  const [roam, setRoamS] = useState(getRoam());
  const [kstyle, setKstyle] = useState<KaiStyle>(getStyle());
  const [react, setReact] = useState(getReactions());
  const [track, setTrack] = useState(getTrack());
  const [auto, setAuto] = useState<boolean | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { getAutostart().then(setAuto).catch(() => setAuto(false)); }, []);
  return (
    <section className="stack"><h2>Desktop companion</h2>
      <div className="muted small">Kai, the mascot, stays on top of your windows and shows reminders as bubbles. It only uses what is already stored on this computer, so it keeps working offline.</div>
      <label className="toggle"><input type="checkbox" checked={shown} onChange={(e) => { setShown(e.target.checked); setMascotEnabled(e.target.checked); setMascotVisible(e.target.checked); }} /> Show the mascot</label>
      <label className="toggle"><input type="checkbox" checked={roam} onChange={(e) => { setRoamS(e.target.checked); setRoamPref(e.target.checked); }} /> Let Kai wander along the bottom of the screen when nothing needs you</label>
      <Field label="Mascot style">
        <select className="input" style={{ maxWidth: 260 }} value={kstyle} onChange={(e) => { const v = e.target.value as KaiStyle; setKstyle(v); setStyle(v); }}>
          <option value="ring">Ring: the Kairo icon with a face</option><option value="orange">Orange: the classic round Kai</option>
        </select>
      </Field>
      <label className="toggle"><input type="checkbox" checked={react} onChange={(e) => { setReact(e.target.checked); setReactionsPref(e.target.checked); applyWatch(); }} /> Kai reacts to what I do: looks around when I switch apps, closes its eyes while I type in a password box</label>
      <div className="muted small" style={{ marginTop: -6 }}>Kai only learns two yes/no facts: “did the window change?” and “is the focused box a password box?”. It never reads window titles, page text or keystrokes, and does not store or send these facts.</div>
      <label className="toggle"><input type="checkbox" checked={track} onChange={(e) => { setTrack(e.target.checked); setTrackPref(e.target.checked); applyWatch(); }} /> Keep a private log of how long I use each program (off by default)</label>
      <div className="muted small" style={{ marginTop: -6 }}>Stores only the program name and seconds per day, in a file on this computer. Never uploaded, no window titles, idle time not counted. See it on the Focus page, where you can also delete it.</div>
      <Field label="Animation">
        <select className="input" style={{ maxWidth: 220 }} value={anim} onChange={(e) => { const v = e.target.value as AnimLevel; setAnimState(v); setAnim(v); }}>
          <option value="full">Full</option><option value="calm">Calm (slow, little movement)</option><option value="off">Off (still)</option>
        </select>
      </Field>
      <label className="toggle"><input type="checkbox" disabled={auto === null} checked={!!auto} onChange={async (e) => {
        setErr('');
        try { setAuto(await setAutostart(e.target.checked)); } catch (x) { setErr(`Couldn’t change this: ${String(x)}`); }
      }} /> Start Kairo when I sign in to this computer (opens in the tray with the mascot)</label>
      {err && <div className="err" role="alert">{err}</div>}
    </section>
  );
}

function AiKeySection() {
  const [list, setList] = useState<AiEntry[]>(() => getAiList());
  const [provider, setProvider] = useState<AiProviderId>('gemini');
  const [model, setModel] = useState('');
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [listed, setListed] = useState<string[]>([]);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const info = aiProvider(provider);
  const commit = (next: AiEntry[]) => { saveAiList(next); setList(next); };
  const move = (i: number, d: -1 | 1) => { const n = [...list]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; commit(n); };
  const patch = (id: string, p: Partial<AiEntry>) => commit(list.map((e) => (e.id === id ? { ...e, ...p } : e)));
  async function run(kind: 'test' | 'models', cfg?: { provider: AiProviderId; model: string; key: string }, id?: string) {
    setStatus(null); setError('');
    const c = cfg ?? { provider, model: model.trim(), key: value.trim() };
    if (!c.key) return setStatus({ ok: false, text: 'Enter your API key first.' });
    setBusy(id ?? kind);
    try {
      if (kind === 'test') { const r = await aiTest(c); setStatus({ ok: true, text: `Works: ${aiProvider(r.provider).label}, model ${r.model}, answered in ${(r.ms / 1000).toFixed(1)} s.` }); }
      else { const r = await aiModels({ provider: c.provider, key: c.key }); setListed(r.models); setStatus({ ok: r.models.length > 0, text: r.models.length ? `${r.models.length} models listed by ${aiProvider(c.provider).label}. Pick one in the Model box, then test it.` : `${aiProvider(c.provider).label} listed no models for this key.` }); }
    } catch (e) { setStatus({ ok: false, text: (e as Error).message }); } finally { setBusy(null); }
  }
  function add() {
    setError('');
    try {
      if (list.length >= AI_LIST_MAX) throw new Error(`You can keep up to ${AI_LIST_MAX} providers. Remove one first.`);
      commit([...list, newAiEntry({ provider, model, key: value })]); setValue(''); setModel(''); setListed([]); setStatus(null);
    } catch (e) { setError((e as Error).message); }
  }
  return (
    <section className="stack" data-testid="ai-section"><h2>AI providers</h2>
      <div className="muted small">
        Add your own AI keys. The assistant and timetable import use the first one that works and move to the next if it fails (wrong key, no credits, provider down). Keys stay on this device only (each app, such as the website, the desktop app and Android, keeps its own list). Add at least one key to use the AI features.
      </div>
      {list.length > 0 && <div className="stack" style={{ gap: 8 }} data-testid="ai-list">{list.map((e, i) => (
        <div className="card ai-row" key={e.id} style={{ padding: 10 }}>
          <div className="row" style={{ gap: 10 }}>
            <span className="ai-rank" aria-label={`Priority ${i + 1}`}>{i + 1}</span>
            <div className="grow" style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{aiProvider(e.provider).label}</div>
              <div className="small muted">{e.model || aiProvider(e.provider).defaultModel || 'default model'} · {maskKey(e.key)}</div>
            </div>
            <label className="toggle" title="Use this provider"><input type="checkbox" checked={e.enabled} aria-label={`Use ${aiProvider(e.provider).label}`} onChange={(ev) => patch(e.id, { enabled: ev.target.checked })} /></label>
          </div>
          <div className="row" style={{ flexWrap: 'wrap', marginTop: 8 }}>
            <label className="toggle small"><input type="checkbox" checked={e.allowPrivate} onChange={(ev) => patch(e.id, { allowPrivate: ev.target.checked })} /> May read private data (mail)</label>
            <span className="grow" />
            <button className="btn sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">↑</button>
            <button className="btn sm" disabled={i === list.length - 1} onClick={() => move(i, 1)} aria-label="Move down">↓</button>
            <button className="btn sm" disabled={busy !== null} onClick={() => void run('test', e, e.id)}>{busy === e.id ? 'Testing…' : 'Test'}</button>
            <button className="btn sm danger" onClick={() => commit(list.filter((x) => x.id !== e.id))}>Remove</button>
          </div>
        </div>))}
      </div>}
      {list.length === 0 && <div className="muted small" data-testid="ai-empty">No keys yet.</div>}
      <h3 style={{ margin: '8px 0 0', fontSize: 14 }}>Add a provider</h3>
      <Field label="AI provider"><select className="input" value={provider} onChange={(e) => { setProvider(e.target.value as AiProviderId); setModel(''); setError(''); setListed([]); setStatus(null); }}>
        {AI_PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
      </select></Field>
      <Field label="Model (optional)"><input className="input" list="ai-models" value={model} onChange={(e) => { setModel(e.target.value); setError(''); }} placeholder={info.defaultModel || 'Default model'} spellCheck={false} autoComplete="off" aria-label="Model (optional)" /></Field>
      <datalist id="ai-models">{[...new Set([...listed, ...info.models])].map((m) => <option key={m} value={m} />)}</datalist>
      {!info.canReadPdf && <div className="muted small">{info.label} cannot read PDF timetables; for those, another provider in your list is tried.</div>}
      <Field label={`${info.label} API key`}><PasswordInput autoComplete="off" spellCheck={false} value={value} onChange={(e) => { setValue(e.target.value); setError(''); }} placeholder="Paste your key" /></Field>
      <div className="small"><a href={info.keyUrl} target="_blank" rel="noreferrer">Get a {info.label} key</a></div>
      {error && <div role="alert" className="error">{error}</div>}
      {status && <div role="status" data-testid="ai-status" className={status.ok ? 'muted small' : 'error'}>{status.text}</div>}
      <div className="row">
        <button className="btn" disabled={busy !== null} onClick={() => void run('models')}>{busy === 'models' ? 'Loading…' : 'Load my models'}</button>
        <button className="btn" disabled={busy !== null} onClick={() => void run('test')}>{busy === 'test' ? 'Testing…' : 'Test key'}</button>
        <button className="btn primary" disabled={!value.trim()} onClick={add}>Add provider</button>
      </div>
    </section>
  );
}

/** Every app you are signed in on registers itself here, so you can see that they all share one account and one set of data. */
const APPS = [{ key: 'web', label: 'Website' }, { key: 'android', label: 'Android app' }, { key: 'windows', label: 'Windows app' }, { key: 'linux', label: 'Linux app' }];
/** Which app a registered device is. Older versions registered every desktop app as a "web" device named "Desktop app". */
function deviceKind(d: { platform: string; name: string }): 'web' | 'android' | 'windows' | 'linux' | 'extension' | 'other' {
  if (d.platform === 'android' || d.platform === 'windows' || d.platform === 'linux' || d.platform === 'extension') return d.platform;
  if (/^Browser extension/.test(d.name)) return 'extension';
  if (d.name === 'Desktop app' || d.name === 'Windows app') return 'windows';
  if (d.name === 'Linux app') return 'linux';
  return /^Website/.test(d.name) ? 'web' : 'other';   // anything else is an old entry that stored a raw browser string
}
const STALE_MS = 30 * 86_400_000;
function DevicesSection() {
  const { uid } = useData();
  type Dev = { id: string; name: string; platform: string; lastSeenAt: number };
  const [list, setList] = useState<Dev[] | null>(null);
  const [tick, setTick] = useState(Date.now());
  const [cleared, setCleared] = useState('');
  useEffect(() => {
    const off = onSnapshot(collection(db, `users/${uid}/devices`), (s) => setList(s.docs.map((d) => d.data() as Dev).sort((a, b) => b.lastSeenAt - a.lastSeenAt)), () => setList([]));
    const t = setInterval(() => setTick(Date.now()), 20_000);
    return () => { off(); clearInterval(t); };
  }, [uid]);
  const me = getDeviceId();
  const online = (d: Dev) => d.id === me || tick - d.lastSeenAt < 150_000;
  // One row per app: the same app reinstalled or reopened registers again, which used to show twice.
  const rows = [...(list ?? [])].sort((a, b) => Number(b.id === me) - Number(a.id === me)).filter((d) => { const k = deviceKind(d); return k !== 'extension' && k !== 'other' && (online(d) || tick - d.lastSeenAt < STALE_MS); })
    .filter((d, i, all) => all.findIndex((x) => deviceKind(x) === deviceKind(d) && (deviceKind(d) !== 'web' || x.name === d.name)) === i);
  const junk = (list ?? []).filter((d) => !online(d) && !rows.some((r) => r.id === d.id));
  async function removeOld() {
    const b = writeBatch(db); junk.forEach((d) => b.delete(doc(db, `users/${uid}/devices/${d.id}`)));
    try { await b.commit(); setCleared(`Removed ${junk.length} old entr${junk.length === 1 ? 'y' : 'ies'}.`); } catch { setCleared('Could not remove them. Try again.'); }
  }
  return (
    <section className="stack"><h2>Your devices</h2>
      <div className="muted small">Everything below is the same account on every app: tasks, semesters, grades, reminders and settings sync between them. A green dot means that app is open right now. Your AI keys are the one exception: each app keeps its own.</div>
      {list === null ? <div className="muted small"><Spinner /> Loading…</div> : (<>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 8 }} data-testid="app-status">
          {APPS.map((a) => {
            const mine = list.filter((d) => deviceKind(d) === a.key);
            const on = mine.some(online); const last = Math.max(0, ...mine.map((d) => d.lastSeenAt));
            return (<div className="card" key={a.key} data-testid={`app-${a.key}`} style={{ padding: 10 }}>
              <div className="row" style={{ gap: 8 }}><span className={`dot ${on ? 'on' : ''}`} aria-hidden="true" /><b>{a.label}</b></div>
              <div className={on ? 'small online' : 'muted small'}>{on ? 'Online' : last ? `Offline, last seen ${new Date(last).toLocaleDateString()}` : 'Never opened'}</div>
            </div>);
          })}
        </div>
        <div className="list" data-testid="devices">{rows.map((d) => (
          <div className="row" key={d.id} style={{ justifyContent: 'space-between', padding: '4px 0' }}>
            <span className="row" style={{ gap: 8 }}><span className={`dot ${online(d) ? 'on' : ''}`} aria-hidden="true" />{{ android: 'Android app', windows: 'Windows app', linux: 'Linux app' }[deviceKind(d) as string] ?? d.name}{d.id === me && <span className="tag">This device</span>}</span>
            <span className={online(d) ? 'small online' : 'muted small'}>{online(d) ? 'Online' : `Offline, last seen ${new Date(d.lastSeenAt).toLocaleString()}`}</span>
          </div>))}</div>
        {junk.length > 0 && <div className="row"><button className="btn sm" onClick={() => void removeOld()}>Remove {junk.length} old or duplicate entr{junk.length === 1 ? 'y' : 'ies'}</button><span className="small muted">Only the list of apps; none of your data.</span></div>}
        {cleared && <div className="small muted" role="status">{cleared}</div>}
      </>)}
    </section>
  );
}

/** History kept only on this device (not your account): the list of mails already checked, the calendar view, and on the desktop app the program-time log. */
function LocalHistorySection() {
  const [msg, setMsg] = useState('');
  async function clear() {
    for (const k of ['kairo.gmail.seen', 'kairo.calendar.view']) { try { localStorage.removeItem(k); } catch { /* ignore */ } }
    if (isDesktop()) { try { await activityClear(); } catch { /* ignore */ } }
    setMsg('Cleared. Your tasks, goals, notes and files are untouched.');
  }
  return (
    <section className="stack" data-testid="local-history"><h2>History on this device</h2>
      <div className="muted small">Clears what this app remembers locally: which emails it has already looked at, your calendar view{isDesktop() ? ' and the log of programs you used (desktop app)' : ''}. It does not touch anything stored in your account.</div>
      <div className="row"><button className="btn" onClick={() => void clear()}>Clear history on this device</button></div>
      {msg && <div className="small muted" role="status">{msg}</div>}
    </section>
  );
}

function ActivitySection() {
  const { state, actions, now } = useData();
  const [busy, setBusy] = useState(false);
  return (
    <section className="stack"><h2>Recent activity</h2>
      <div className="muted small">A short log of what you created, completed and deleted. It stays on your account only.</div>
      {state.activity.length === 0 ? <div className="muted small">Nothing yet.</div> : (
        <div className="list" data-testid="activity">{state.activity.slice(0, 8).map((a) => <div key={a.id} className="row small" style={{ padding: '4px 0' }}><span className="grow">{a.label}</span><span className="faint">{relTime(a.at, now)}</span></div>)}</div>)}
      <div><button className="btn" disabled={busy || state.activity.length === 0} onClick={() => { setBusy(true); try { actions.clearActivity(); } finally { setBusy(false); } }}>Clear activity</button></div>
    </section>
  );
}

/** Export everything as one JSON file, or restore from such a file. Restoring only adds what is missing: it never overwrites or deletes. */
function DataSection() {
  const { state, uid } = useData();
  const [parsed, setParsed] = useState<ParsedBackup | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  function exportAll() {
    const file = buildBackup({ semesters: state.semesters, courses: state.courses, goals: state.goals, tasks: state.tasks, assessments: state.assessments, finalGrades: state.finalGrades,
      timetableEntries: state.entries, academicEvents: state.events, vaultItems: state.vault, focusSessions: state.focusSessions }, `Kairo ${APP_VERSION}`);
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `kairo-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    setMsg(`Exported ${BACKUP_SETS.reduce((n, k) => n + (file.data[k.key]?.length ?? 0), 0)} items.`);
  }
  async function pick(f: File | undefined) {
    setMsg(''); setParsed(null);
    if (!f) return;
    if (f.size > 20_000_000) return setMsg('That file is too large for a Kairo backup.');
    setParsed(parseBackup(await f.text()));
  }
  async function restore() {
    if (!parsed?.ok) return;
    setBusy(true); setMsg('');
    try {
      let added = 0, existing = 0;
      for (const set of BACKUP_SETS) {
        const have = new Set((await getDocs(collection(db, `users/${uid}/${set.collection}`))).docs.map((d) => d.id));
        const todo = parsed.docs[set.key].filter((d) => { if (have.has(d.id as string)) { existing += 1; return false; } return true; });
        for (let i = 0; i < todo.length; i += 400) {
          const b = writeBatch(db);
          todo.slice(i, i + 400).forEach((d) => b.set(doc(db, `users/${uid}/${set.collection}/${d.id as string}`), d));
          await b.commit();
        }
        added += todo.length;
      }
      setMsg(`Restored ${added} item${added === 1 ? '' : 's'}; ${existing} already existed and were left as they are.`); setParsed(null);
    } catch { setMsg('The restore stopped part-way (check your connection). Nothing was overwritten; running it again continues where it stopped.'); }
    finally { setBusy(false); }
  }
  const total = parsed?.ok ? BACKUP_SETS.reduce((n, k) => n + parsed.counts[k.key], 0) : 0;
  return (
    <section className="stack" data-testid="data-section"><h2>Your data</h2>
      <div className="muted small">Take a copy of your tasks, courses, grades, goals, timetable, notes, links and focus history as one JSON file you can keep or open in any editor. Vault files are not inside it: open each file entry to download the original. Reminders are rebuilt from your tasks, classes and events.</div>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="btn" onClick={exportAll}>Export my data</button>
        <label className="btn" style={{ cursor: 'pointer' }}>Restore from a backup…<input type="file" accept="application/json,.json" aria-label="Backup file" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} /></label>
      </div>
      {parsed && (parsed.fatal ? <div className="err" role="alert">{parsed.fatal}</div> : (
        <div className="card stack" style={{ gap: 6 }} data-testid="restore-preview">
          <b>{total} item{total === 1 ? '' : 's'} can be restored</b>
          <div className="small muted">{BACKUP_SETS.filter((k) => parsed.counts[k.key] > 0).map((k) => `${parsed.counts[k.key]} ${k.key}`).join(', ') || 'nothing'}.</div>
          {parsed.repaired > 0 && <div className="small muted">{parsed.repaired} link{parsed.repaired === 1 ? '' : 's'} to items missing from the file were cleared.</div>}
          {parsed.problems.length > 0 && <details><summary className="small">{parsed.problems.length} entr{parsed.problems.length === 1 ? 'y was' : 'ies were'} skipped</summary><ul className="small muted">{parsed.problems.slice(0, 20).map((p) => <li key={p}>{p}</li>)}</ul></details>}
          <div className="row"><button className="btn primary" disabled={busy || total === 0} onClick={restore}>{busy ? <><Spinner /> Restoring</> : 'Restore these items'}</button><button className="btn" onClick={() => setParsed(null)} disabled={busy}>Cancel</button></div>
        </div>))}
      {msg && <div className="small" role="status">{msg}</div>}
    </section>
  );
}

function PushSection() {
  const [on, setOn] = useState(getPushFromHere());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <section className="stack"><h2>Push to my phone</h2>
      <div className="muted small">The Android app gets a short message from this device (for example “New task”), even when it is closed. Turn it on in the Android app’s Settings first. Reminders do not depend on this: they come from alarms on the phone itself.</div>
      <label className="toggle"><input type="checkbox" checked={on} onChange={(e) => { setOn(e.target.checked); setPushFromHere(e.target.checked); }} /> Tell my phone when I add a task here</label>
      <div className="row"><button className="btn" disabled={busy} onClick={async () => {
        setBusy(true); setNote('');
        try { const r = await pushSend('Kairo test', 'Push is working. This came from the website.', 'test'); setNote(r.sent > 0 ? `Sent to ${r.sent} device${r.sent === 1 ? '' : 's'}.` : 'No device received it. Open the Android app and turn push on in its Settings.'); }
        catch (e) { setNote((e as Error).message); } finally { setBusy(false); }
      }}>Send a test to my phone</button></div>
      {note && <div role="status" className="muted small">{note}</div>}
      <BrowserPush />
    </section>
  );
}

/** One button that sends a real test notification the way this app delivers them (system, extension or browser). */
function TestNotification() {
  const [res, setRes] = useState<TestResult | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="stack" style={{ marginTop: 8 }} data-testid="test-notification">
      <b>Test notification</b>
      <div className="muted small">{isDesktop() ? 'Sends a system notification from the desktop app, the same way reminders arrive when the mascot is off.' : 'Sends a notification from this browser, to check that reminders can reach you here.'}</div>
      <div><button className="btn sm" disabled={busy} onClick={async () => { setBusy(true); setRes(await sendTestNotification()); setBusy(false); }}>Send test notification</button></div>
      {res && <div role="status" className={res.ok ? 'muted small' : 'err'} data-via={res.via}>{res.message}</div>}
    </div>
  );
}

/** Notifications on this browser (not the phone). Each browser opts in for itself. */
function BrowserPush() {
  const support = webPushSupported();
  const [on, setOn] = useState(webPushEnabled());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="stack" style={{ marginTop: 8 }} data-testid="browser-push">
      <b>Notifications in this browser</b>
      {!support.ok ? <div className="muted small">{support.why}</div> : (
        <>
          <div className="muted small">Messages from your other devices appear as browser notifications, even when this tab is closed (the browser itself must be running). Each browser turns this on for itself.</div>
          <label className="toggle"><input type="checkbox" checked={on} disabled={busy} aria-label="Notifications in this browser" onChange={async (e) => {
            setBusy(true); setNote('');
            if (e.target.checked) { const r = await enableWebPush(); setOn(r.ok); setNote(r.message); } else { await disableWebPush(); setOn(false); setNote('Turned off for this browser.'); }
            setBusy(false);
          }} /> Show Kairo notifications in this browser</label>
        </>)}
      {note && <div role="status" className="muted small">{note}</div>}
    </div>
  );
}
