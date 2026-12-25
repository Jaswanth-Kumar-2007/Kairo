import { classifySite, encodeSiteMessage, remainingMs } from '@kairo/contracts';
import { fetchSnapshot, currentUid } from './bgFirebase';
import { MAX_CAPTURES, cleanCapture, evaluate, get, K, loadAlertState, loadFocus, saveAlertState, set, tickExtFocus, type Snapshot } from './shared';

/**
 * Background worker: wakes once a minute (chrome.alarms) and
 *  1. sets the toolbar badge to the number of reminders that need attention (red when something is overdue),
 *  2. shows a notification once per reminder (never during focus or quiet hours, and never twice),
 *  3. advances the focus timer, and
 *  4. refreshes its copy of your schedule from Firestore every 30 minutes (and the popup refreshes it whenever it is open).
 * Everything it decides comes from data stored on this computer, so it keeps working offline.
 */
const REFRESH_MS = 30 * 60_000;

async function refreshIfStale(force = false) {
  const snap = await get<Snapshot | null>(K.snapshot, null);
  if (!force && snap && Date.now() - snap.at < REFRESH_MS) return;
  try {
    const uid = await currentUid();
    if (!uid) { await chrome.storage.local.remove(K.snapshot); return; }   // signed out: forget the schedule
    const fresh = await fetchSnapshot();
    if (fresh) await set(K.snapshot, fresh);
  } catch (e) { console.warn('refresh failed (offline?)', e); }
}

export async function tick(now = Date.now()) {
  await refreshIfStale();
  const snap = await get<Snapshot | null>(K.snapshot, null);
  const st = await loadAlertState();
  const ev = evaluate(snap, st, now);

  const { run, finished } = await tickExtFocus(now);
  await chrome.action.setBadgeBackgroundColor({ color: ev.overdue ? '#c2372e' : '#e0561b' });
  await chrome.action.setBadgeText({ text: run ? '' : ev.badge });
  if (run) { await chrome.action.setBadgeBackgroundColor({ color: '#2f7d4f' }); await chrome.action.setBadgeText({ text: String(Math.ceil(remainingMs(run, now) / 60_000)) }); }
  await chrome.action.setTitle({ title: ev.shown.length ? `Kairo: ${ev.shown.map((a) => a.title).slice(0, 3).join(', ')}` : 'Kairo' });

  if (finished.length) {
    await chrome.notifications.create(`focus-${now}`, { type: 'basic', iconUrl: 'icons/icon128.png', title: 'Focus block done', message: 'Nice work. Take a short break.', priority: 1 });
  }
  // Pop-ups: not while focusing, not in quiet hours.
  if (!run && !ev.quiet) {
    let changed = false;
    for (const a of ev.shown.slice(0, 3)) {
      if (st.notified[a.key]) continue;
      st.notified[a.key] = now; changed = true;
      await chrome.notifications.create(a.key, {
        type: 'basic', iconUrl: 'icons/icon128.png', title: a.title, message: a.body, priority: a.overdue ? 2 : 1,
        buttons: [{ title: `Snooze ${snap?.snoozeMin ?? 10} min` }, { title: 'Dismiss' }],
      });
    }
    if (changed) await saveAlertState(st, now);
  }
}

/** "Add to Kairo" on selected text: kept on this computer until the user confirms it as a task in the popup. */
export async function capture(raw: unknown): Promise<boolean> {
  const text = cleanCapture(raw);
  if (!text) return false;
  const list = await get<{ id: string; text: string }[]>(K.captures, []);
  if (list.some((c) => c.text === text)) return true;
  list.push({ id: `cap-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, text });
  await set(K.captures, list.slice(-MAX_CAPTURES));
  await chrome.action.setBadgeBackgroundColor({ color: '#e0561b' });
  await chrome.action.setBadgeText({ text: '+' });
  return true;
}
function registerMenu() {
  chrome.contextMenus.removeAll(() => chrome.contextMenus.create({ id: 'kairo-add', title: 'Add to Kairo', contexts: ['selection'] }));
}
chrome.contextMenus.onClicked.addListener((info) => { if (info.menuItemId === 'kairo-add') void capture(info.selectionText); });

chrome.runtime.onInstalled.addListener(() => { registerMenu(); chrome.alarms.create('tick', { periodInMinutes: 1 }); void tick(); void registerNudges(); });
chrome.runtime.onStartup.addListener(() => { chrome.alarms.create('tick', { periodInMinutes: 1 }); void tick(); void registerNudges(); });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'tick') void tick(); });

chrome.notifications.onButtonClicked.addListener(async (id, button) => {
  if (id.startsWith('kairo-focus-site:')) {   // from the "you opened a distracting site" notification
    const [, host, tab] = id.split(':');
    if (button === 0 && Number(tab) > 0) { try { await chrome.tabs.remove(Number(tab)); } catch { /* already closed */ } }
    else if (button === 1 && host) { const cur = await get<Record<string, number>>(K.pause, {}); await set(K.pause, { ...cur, [host]: Date.now() + 5 * 60_000 }); }
    chrome.notifications.clear(id); return;
  }
  const st = await loadAlertState(); const snap = await get<Snapshot | null>(K.snapshot, null); const now = Date.now();
  if (button === 0) st.snoozed[id] = now + (snap?.snoozeMin ?? 10) * 60_000; else st.dismissed[id] = now;
  st.notified[id] = st.notified[id] ?? now;
  await saveAlertState(st, now); chrome.notifications.clear(id); await tick(now);
});
chrome.notifications.onClicked.addListener((id) => { chrome.notifications.clear(id); chrome.action.openPopup?.().catch(() => {}); });

// Snoozed reminders may need to pop up again: forget that we notified so the next tick shows them.
async function releaseSnoozed(now: number) {
  const st = await loadAlertState(); let ch = false;
  for (const [k, until] of Object.entries(st.snoozed)) if (until <= now && st.notified[k]) { delete st.notified[k]; delete st.snoozed[k]; ch = true; }
  if (ch) await saveAlertState(st, now);
}

// ---- the desktop mascot ----
// If the Kairo desktop app is running it listens on this computer only. We send one short word (site kind and whether a focus
// session is running), never an address or title. No answer is fine: the desktop app is simply not running.
const MASCOT_URL = 'http://127.0.0.1:47213/site';
let lastSent = '';
async function tellMascot(msg: string, force = false) {
  if (!force && msg === lastSent) return;
  lastSent = msg;
  try { await fetch(MASCOT_URL, { method: 'POST', mode: 'no-cors', cache: 'no-store', headers: { 'content-type': 'text/plain' }, body: msg }); } catch { /* desktop app not running */ }
}
const NOTE_EVERY_MS = 3 * 60_000;
const noted = new Map<string, number>();
async function siteSeen(host: string, here: boolean, tabId?: number) {
  const run = await loadFocus();
  const focusing = !!run && run.phase === 'focus' && run.phaseEnd > Date.now();
  const kind = classifySite(host);
  await tellMascot(here ? encodeSiteMessage(kind, focusing) : 'clear', here);   // a heartbeat refreshes the mascot's memory
  // Opened a time-sink site you chose while a focus block is running: a desktop notification (at most one per site every 3 minutes, and not while snoozed).
  if (here && focusing && run && (kind === 'social' || kind === 'video')) {
    const pause = await get<Record<string, number>>(K.pause, {});
    const now = Date.now();
    if ((pause[host] ?? 0) > now || now - (noted.get(host) ?? 0) < NOTE_EVERY_MS) return;
    noted.set(host, now);
    const left = Math.max(1, Math.ceil(remainingMs(run, now) / 60_000));
    await chrome.notifications.create(`kairo-focus-site:${host}:${tabId ?? 0}`, {
      type: 'basic', iconUrl: 'icons/icon128.png', priority: 2, requireInteraction: false,
      title: run.label ? `Focus on: ${run.label}` : 'You are in a focus session',
      message: `You opened ${host}. ${left} min left in this block. Get back to it!`,
      buttons: [{ title: 'Close this tab' }, { title: 'Allow 5 minutes' }],
    });
  }
}

// ---- messages from the popup ----
chrome.runtime.onMessage.addListener((msg: { type?: string; host?: string; text?: unknown; here?: boolean }, sender, reply) => {
  (async () => {
    if (msg.type === 'kairo-site') { if (sender.id === chrome.runtime.id && typeof msg.host === 'string' && msg.host.length < 200) await siteSeen(msg.host.replace(/^www\./, ''), msg.here === true, sender.tab?.id); reply({ ok: true }); return; }
    if (msg.type === 'kairo-tick') { await releaseSnoozed(Date.now()); await tick(); reply({ ok: true }); }
    else if (msg.type === 'kairo-refresh') { await refreshIfStale(true); await tick(); reply({ ok: true }); }
    else if (msg.type === 'kairo-capture' && sender.id === chrome.runtime.id && !!sender.url?.startsWith(chrome.runtime.getURL(''))) { reply({ ok: await capture((msg as { text?: unknown }).text) }); }
    else if (msg.type === 'kairo-nudges') { await registerNudges(); reply({ ok: true }); }
    else if (msg.type === 'kairo-close-tab' && sender.tab?.id) { await chrome.tabs.remove(sender.tab.id); reply({ ok: true }); }
    else reply({ ok: false });
  })();
  return true;
});
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && (ch[K.focus] || ch[K.alerts])) void tick(); });

/**
 * Focus nudges: a small card on sites you chose, only while a focus session runs. The browser asks you to allow each site first.
 * Kairo never reads page contents, history or titles; the script only knows the current site's name.
 */
async function registerNudges() {
  const cfg = await get<{ sites: string[] }>(K.nudge, { sites: [] });
  const granted: string[] = [];
  for (const s of cfg.sites) if (await chrome.permissions.contains({ origins: [`*://*.${s}/*`] })) granted.push(`*://*.${s}/*`, `*://${s}/*`);
  try { await chrome.scripting.unregisterContentScripts({ ids: ['kairo-nudge'] }); } catch { /* not registered yet */ }
  if (granted.length) await chrome.scripting.registerContentScripts([{ id: 'kairo-nudge', js: ['nudge.js'], matches: granted, runAt: 'document_idle', persistAcrossSessions: true }]);
}
void loadFocus;
