import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ACTIVITY_KINDS, activeAlerts, decodeSiteMessage, chooseMood, inQuietHours, isOpen, pruneAlertState, progress, remainingMs, visibleAlerts, zonedParts,
  type ActivityKind, type MascotMood, type AlertState, type CompanionAlert, type SiteKind,
} from '@kairo/contracts';
import { useData } from '../data/store';
import { focusStore, useFocusPlan, useFocusRun } from '../data/focusStore';
import { fmtClock, useFocusTicker } from '../data/useFocusTicker';
import { focusSource } from '../lib/platform';
import { MOOD_LABEL } from './Mascot';
import { IDLE_ACTS, Kai, getStyle, isFaceAct, type KaiAct, type KaiStyle } from './Kai';
import { notifyDesktop, applyWatch, fitCompanion, getAnim, getRoam, savePositions, setRoamState, listenTauri, markPlaced, mascotEnabled, openMain, placeCompanionDefault, setMascotEnabled, setMascotVisible, wasPlaced, type AnimLevel } from './bridge';
import './companion.css';

const ALERTS = 'kairo.companion.alerts';
const loadAlerts = (): AlertState => { try { const v = JSON.parse(localStorage.getItem(ALERTS) ?? 'null'); return { dismissed: v?.dismissed ?? {}, snoozed: v?.snoozed ?? {} }; } catch { return { dismissed: {}, snoozed: {} }; } };
const KIND: Record<CompanionAlert['kind'], string> = { task: 'Task', event: 'Event', class: 'Class' };
const OPEN_PATH: Record<CompanionAlert['kind'], string> = { task: '/tasks', event: '/planner', class: '/planner' };

/** The always-on-top mascot window. Reminders here are drawn by the app itself, never as OS notifications. */
export function Companion() {
  const { state, actions } = useData();
  const run = useFocusRun();
  const plan = useFocusPlan();
  const [clock, setClock] = useState(Date.now());
  const [alertState, setAlertState] = useState<AlertState>(loadAlerts);
  const [celebrateAt, setCelebrateAt] = useState<number | null>(null);
  const [anim, setAnimLevel] = useState<AnimLevel>(getAnim);
  const [menu, setMenu] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const root = useRef<HTMLDivElement>(null);
  const [roam, setRoam] = useState<{ moving: boolean; dir: -1 | 1 }>({ moving: false, dir: 1 });
  const [roamOn, setRoamOn] = useState(getRoam);
  const [dragging, setDragging] = useState(false);
  const [style, setKaiStyle] = useState<KaiStyle>(getStyle);
  const [shy, setShy] = useState(false);
  const [glance, setGlance] = useState(0);
  const [act, setAct] = useState<KaiAct | null>(null);
  // feelings: being carried, waking up when clicked, being petted (love) or poked too much (dizzy)
  const [held, setHeld] = useState(false);
  const [feel, setFeel] = useState<{ mood: MascotMood; until: number } | null>(null);
  const [awakeUntil, setAwakeUntil] = useState(0);
  const pressed = useRef(false);
  const heldT = useRef<ReturnType<typeof setTimeout>>();
  const clicks = useRef<number[]>([]);
  const [doing, setDoing] = useState<ActivityKind | null>(null);
  const [site, setSite] = useState<{ kind: SiteKind; focusing: boolean; at: number } | null>(null);
  const [say, setSay] = useState<{ text: string; until: number; tone: 'angry' | 'nudge' } | null>(null);

  useEffect(() => { document.documentElement.classList.add('companion-root'); return () => document.documentElement.classList.remove('companion-root'); }, []);
  // Follow the main app's theme.
  useEffect(() => {
    const t = state.prefs.theme;
    const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [state.prefs.theme]);

  // One clock: every second while focusing (the timer is on screen), every 15 s otherwise.
  useEffect(() => { const t = setInterval(() => setClock(Date.now()), run ? 1000 : 15000); return () => clearInterval(t); }, [run !== null]);
  useEffect(() => { const on = () => setOnline(true), off = () => setOnline(false); addEventListener('online', on); addEventListener('offline', off); return () => { removeEventListener('online', on); removeEventListener('offline', off); }; }, []);
  useEffect(() => { const f = (e: StorageEvent) => { if (e.key === 'kairo.companion.anim') setAnimLevel(getAnim()); if (e.key === 'kairo.companion.roam') setRoamOn(getRoam()); if (e.key === 'kairo.companion.style') setKaiStyle(getStyle()); if (e.key === 'kairo.companion.react' || e.key === 'kairo.activity.track') applyWatch(); if (e.key === ALERTS) setAlertState(loadAlerts()); }; addEventListener('storage', f); return () => removeEventListener('storage', f); }, []);

  const celebrate = useCallback(() => setCelebrateAt(Date.now()), []);
  useFocusTicker(celebrate);

  // First run: park the mascot bottom-right, then show it (if the user has not switched it off).
  useEffect(() => {
    (async () => {
      if (!wasPlaced()) { await placeCompanionDefault(); await savePositions(); markPlaced(); }
      if (mascotEnabled()) await setMascotVisible(true);
    })();
    let un = () => {};
    listenTauri<boolean>('kairo-mascot-visible', (v) => setMascotEnabled(v)).then((u) => { un = u; });
    applyWatch();
    let un3 = () => {}, un4 = () => {};
    listenTauri<boolean>('kairo-password', (v) => setShy(v)).then((u) => { un3 = u; });
    listenTauri<unknown>('kairo-appswitch', () => {
      // glance: look one way, then the other, then settle
      setGlance(5); setTimeout(() => setGlance(-5), 450); setTimeout(() => setGlance(0), 900);
    }).then((u) => { un4 = u; });
    // Which kind of program is in front (video / music / reading / working). Only that word arrives, never a title.
    let un5 = () => {};
    listenTauri<string>('kairo-activity', (k) => {
      setDoing((ACTIVITY_KINDS as readonly string[]).includes(k) ? (k as ActivityKind) : null);
      if (k !== 'browser') setSite(null);   // the site hint only counts while a browser is in front
    }).then((u) => { un5 = u; });
    // From the browser extension: the kind of site open (never its address) and whether its focus session is running.
    let un6 = () => {};
    listenTauri<string>('kairo-site', (m) => { const d = decodeSiteMessage(m); setSite(d ? { ...d, at: Date.now() } : null); }).then((u) => { un6 = u; });
    // The window moved: if the pointer is down on Kai it is being carried (the roaming walk also moves it, but then nothing is pressed).
    let un7 = () => {};
    listenTauri<unknown>('kairo-moved', () => {
      if (!pressed.current) return;
      setHeld(true);
      clearTimeout(heldT.current);
      heldT.current = setTimeout(() => { pressed.current = false; setHeld(false); }, 700);
    }).then((u) => { un7 = u; });
    let un2 = () => {};
    listenTauri<{ moving: boolean; dir: number }>('kairo-roam', (r) => setRoam({ moving: r.moving, dir: r.dir < 0 ? -1 : 1 })).then((u) => { un2 = u; });
    return () => { un(); un2(); un3(); un4(); un5(); un6(); un7(); };
  }, []);

  const tz = state.prefs.timezone;
  const quiet = inQuietHours(state.prefs.quietHours, clock, tz);
  const courseLabel = useCallback((id: string | null) => { const c = state.courses.find((x) => x.id === id); return c ? `${c.code ? c.code + ' ' : ''}${c.name}` : ''; }, [state.courses]);
  const all = useMemo(() => activeAlerts({ now: clock, tz, tasks: state.tasks, events: state.events, entries: state.entries, courseLabel }), [clock, tz, state.tasks, state.events, state.entries, courseLabel]);
  const { shown, waiting } = visibleAlerts(all, alertState, clock, quiet);
  // Mascot switched off: reminders still arrive, as system notifications (once per reminder, remembered across restarts).
  useEffect(() => {
    if (mascotEnabled() || quiet) return;
    let seen: Record<string, number> = {};
    try { seen = JSON.parse(localStorage.getItem('kairo.companion.notified') ?? '{}'); } catch { /* start fresh */ }
    const now = Date.now(); let changed = false;
    for (const a of shown) {
      if (seen[a.key]) continue;
      seen[a.key] = now; changed = true;
      void notifyDesktop(a.title, a.body).catch(() => {});
    }
    for (const k of Object.keys(seen)) if (now - seen[k]! > 3 * 86400_000) { delete seen[k]; changed = true; }
    if (changed) localStorage.setItem('kairo.companion.notified', JSON.stringify(seen));
  }, [shown, quiet]);
  const hasWork = state.tasks.some(isOpen);
  const dueSoon = state.tasks.some((t) => isOpen(t) && t.dueAt != null && t.dueAt < clock + 24 * 3600_000);
  // the extension re-sends every 30 s while the site is in front; silence for 90 s means it has gone
  const siteLive = site && clock - site.at < 90_000 ? site : null;
  const baseMood = chooseMood({ now: clock, online, quiet, focus: run, shown, hasWork, dueSoon, justCompletedAt: celebrateAt, hourLocal: zonedParts(clock, tz).hour, activity: doing, site: siteLive?.kind ?? null, siteFocusing: siteLive?.focusing ?? false, awake: awakeUntil > clock });
  const mood: MascotMood = held ? 'carried' : feel && feel.until > clock ? feel.mood : baseMood;

  // A short scolding or nudge when Kai first notices, then it just keeps the face. Not more than once every 2 minutes.
  const goal = state.goals.find((g) => g.status === 'active')?.title;
  const lastSaid = useRef(0);
  useEffect(() => {
    if (mood !== 'angry' && mood !== 'nudge') return;
    const now = Date.now();
    if (now - lastSaid.current < 120_000) return;
    lastSaid.current = now;
    const label = run?.label || goal;
    setSay(mood === 'angry'
      ? { text: label ? `Focus on your goal: ${label}. Close this tab!` : 'You are in a focus session. Close this tab and get back to it!', until: now + 9000, tone: 'angry' }
      : { text: 'Scrolling again? Go and read something instead, even ten pages.', until: now + 9000, tone: 'nudge' });
  }, [mood, run?.label, goal]);
  useEffect(() => { if (!say) return; const t = setTimeout(() => setSay(null), Math.max(0, say.until - Date.now())); return () => clearTimeout(t); }, [say]);

  // Kai wanders along the screen only when nothing needs you: no bubbles, no focus session, not asleep, not being dragged, menu closed.
  const idleEnough = shown.length === 0 && !run && mood !== 'sleeping' && !menu && !dragging && mood !== 'celebrating';
  useEffect(() => { setRoamState(roamOn, !idleEnough); }, [roamOn, idleEnough]);
  // Little flourishes: while nothing needs you Kai plays a random one every 7 to 16 seconds; a click makes it react at once.
  const play = useCallback((a: KaiAct) => {
    if (anim === 'off') return;
    setAct(a);
    if (a === 'look') { setGlance(5); setTimeout(() => setGlance(-5), 500); setTimeout(() => setGlance(0), 1000); }
    setTimeout(() => setAct((cur) => (cur === a ? null : cur)), a === 'spin' ? 1300 : a === 'look' ? 1100 : isFaceAct(a) ? 3000 : 1500);
  }, [anim]);
  useEffect(() => {
    if (!idleEnough || anim === 'off') return;
    const pool: KaiAct[] = anim === 'calm' ? ['wink', 'wiggle', 'look'] : IDLE_ACTS;
    let t: ReturnType<typeof setTimeout>;
    const next = () => { t = setTimeout(() => { play(pool[Math.floor(Math.random() * pool.length)]); next(); }, 7000 + Math.random() * 9000); };
    next();
    return () => clearTimeout(t);
  }, [idleEnough, anim, play]);
  useEffect(() => {
    if (!dragging) return;
    const up = () => setTimeout(() => setDragging(false), 8000);
    addEventListener('pointerup', up, { once: true });
    return () => removeEventListener('pointerup', up);
  }, [dragging]);

  // Celebration lasts a few seconds; make sure a re-render happens when it ends.
  useEffect(() => { if (!celebrateAt) return; const t = setTimeout(() => setClock(Date.now()), 6100); return () => clearTimeout(t); }, [celebrateAt]);

  const persist = (s: AlertState) => { const p = pruneAlertState(s, Date.now()); setAlertState(p); localStorage.setItem(ALERTS, JSON.stringify(p)); };
  const dismiss = (a: CompanionAlert) => persist({ ...alertState, dismissed: { ...alertState.dismissed, [a.key]: Date.now() } });
  const snooze = (a: CompanionAlert) => persist({ ...alertState, snoozed: { ...alertState.snoozed, [a.key]: Date.now() + state.prefs.snoozeMinutes * 60_000 } });
  const complete = (a: CompanionAlert) => {
    const t = state.tasks.find((x) => x.id === a.refId);
    if (t) { actions.complete(t); celebrate(); }
    dismiss(a);
  };

  // Keep the OS window exactly as tall as the content.
  useEffect(() => {
    const el = root.current; if (!el) return;
    const fit = () => fitCompanion(Math.ceil(el.getBoundingClientRect().height));
    fit();
    const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // After a drag ends, remember where the mascot was left.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const up = () => { clearTimeout(t); t = setTimeout(() => { savePositions(); }, 500); };
    addEventListener('pointerup', up);
    return () => { removeEventListener('pointerup', up); clearTimeout(t); };
  }, []);

  // A click wakes a sleeping Kai (and keeps it awake for 10 minutes); a few quick clicks are petting, many are too much.
  const onKaiClick = () => {
    const now = Date.now();
    clicks.current = [...clicks.current.filter((t) => now - t < 3000), now];
    if (mood === 'sleeping') { setAwakeUntil(now + 10 * 60_000); setFeel({ mood: 'waking', until: now + 2800 }); play('stretch'); setClock(now); return; }
    if (clicks.current.length >= 7) { setFeel({ mood: 'dizzy', until: now + 4000 }); clicks.current = []; setClock(now); return; }
    if (clicks.current.length >= 3) { setFeel({ mood: 'love', until: now + 4000 }); play('poke'); setClock(now); return; }
    play('poke'); setMenu((m) => !m);
  };
  useEffect(() => { if (!feel) return; const t = setTimeout(() => { setFeel(null); setClock(Date.now()); }, Math.max(0, feel.until - Date.now()) + 50); return () => clearTimeout(t); }, [feel]);
  useEffect(() => () => clearTimeout(heldT.current), []);

  const stopFocus = () => { const f = focusStore.stop(); if (f) actions.saveFocusSession(f, focusSource()); };

  return (
    <div className="comp" data-anim={anim} ref={root}>
      <div className="bubbles" aria-live="polite">
        {shown.map((a) => (
          <div key={a.key} className={`bubble ${a.overdue ? 'overdue' : ''}`} role="alert">
            <div className="b-kind">{KIND[a.kind]}</div>
            <div className="b-title">{a.title}</div>
            <div className="b-body">{a.body}</div>
            <div className="b-actions">
              {a.kind === 'task' && <button className="primary" onClick={() => complete(a)}>Done</button>}
              <button onClick={() => snooze(a)}>Snooze {state.prefs.snoozeMinutes} min</button>
              <button onClick={() => { openMain(OPEN_PATH[a.kind]); }}>Open</button>
              <button onClick={() => dismiss(a)}>Dismiss</button>
            </div>
          </div>
        ))}
        {say && shown.length === 0 && <div className={`bubble ${say.tone === 'angry' ? 'overdue' : ''}`} role="status"><div className="b-kind">Kai</div><div className="b-title">{say.text}</div></div>}
        {waiting > 0 && <div className="more-count">+{waiting} more waiting</div>}
        {!state.ready && <div className="comp-signin">Loading your schedule…</div>}
      </div>
      {menu && (
        <div className="comp-menu" role="menu">
          {run ? <button role="menuitem" onClick={() => { stopFocus(); setMenu(false); }}>{run.phase === 'focus' ? 'Stop focus' : 'End break'}</button>
            : <button role="menuitem" onClick={() => { focusStore.start(); setMenu(false); }}>Focus {plan.focusMin} min</button>}
          <button role="menuitem" onClick={() => { openMain('/'); setMenu(false); }}>Open Kairo</button>
          <button role="menuitem" onClick={() => { setMascotEnabled(false); setMascotVisible(false); }}>Hide</button>
        </div>
      )}
      <div className="stage">
        {run && <span className="chip-timer" data-testid="mascot-timer" aria-label={run.phase === 'focus' ? 'Focus time left' : 'Break time left'}>{fmtClock(remainingMs(run, clock))}</span>}
        <button className="kai-btn" data-tauri-drag-region aria-label="Kairo companion: drag to move, press Enter for the menu" aria-expanded={menu} onPointerDown={() => { setDragging(true); pressed.current = true; setTimeout(() => { if (!held) pressed.current = false; }, 3000); }} onClick={onKaiClick} title={MOOD_LABEL[mood]}>
          <span data-tauri-drag-region style={{ display: 'block', pointerEvents: 'none' }}><Kai style={style} mood={mood} progress={run ? progress(run, clock) : null} facing={roam.dir} walking={roam.moving && idleEnough} shy={shy} glance={glance} act={act} /></span>
        </button>
      </div>
    </div>
  );
}
