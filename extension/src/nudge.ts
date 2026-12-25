// Content script: runs only on sites the user chose, and shows a card only while a Kairo focus session is running.
// It reads nothing from the page. It knows the site name (location.hostname) and the focus goal from extension storage.
const HOST = location.hostname.replace(/^www\./, '');
const ROOT_ID = 'kairo-nudge-root';
type Run = { phase: 'focus' | 'break'; phaseEnd: number; label: string } | null;

async function state() {
  const s = await chrome.storage.local.get(['kairo.focus', 'kairo.nudge.pause']);
  return { run: (s['kairo.focus'] ?? null) as Run, pause: (s['kairo.nudge.pause'] ?? {}) as Record<string, number> };
}
const fmt = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

let timer: number | undefined;
async function render() {
  const { run, pause } = await state();
  document.getElementById(ROOT_ID)?.remove();
  window.clearInterval(timer);
  if (!run || run.phase !== 'focus' || run.phaseEnd <= Date.now() || (pause[HOST] ?? 0) > Date.now()) return;

  const host = document.createElement('div'); host.id = ROOT_ID;
  host.style.cssText = 'all:initial;position:fixed;top:16px;right:16px;z-index:2147483647;';
  const sh = host.attachShadow({ mode: 'open' });
  sh.innerHTML = `<style>
    .c{font:14px/1.4 system-ui,Segoe UI,sans-serif;background:#17181c;color:#faf8f4;border:1px solid #ff7a45;border-radius:14px;padding:12px 14px;width:260px;box-shadow:0 10px 30px rgba(0,0,0,.4)}
    .k{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#ff7a45;font-weight:700}
    .g{font-weight:650;margin:3px 0 2px;overflow-wrap:anywhere}.t{opacity:.75;font-variant-numeric:tabular-nums}
    .b{display:flex;gap:6px;margin-top:10px}button{font:inherit;font-size:12.5px;border-radius:999px;border:1px solid #55555e;background:#26272d;color:#faf8f4;padding:5px 11px;cursor:pointer}
    button.p{background:#ff7a45;color:#1a1208;border-color:transparent;font-weight:650}
  </style><div class="c" role="status"><div class="k">Kairo focus</div><div class="g"></div><div class="t"></div><div class="b"><button class="p" id="back">Back to work</button><button id="five">5 more minutes</button></div></div>`;
  (sh.querySelector('.g') as HTMLElement).textContent = run.label ? `You are working on: ${run.label}` : 'You are in a focus session.';
  const t = sh.querySelector('.t') as HTMLElement;
  const upd = () => { t.textContent = `${fmt(run.phaseEnd - Date.now())} left in this block`; if (run.phaseEnd <= Date.now()) void render(); };
  upd(); timer = window.setInterval(upd, 1000);
  sh.getElementById('back')!.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'kairo-close-tab' }));
  sh.getElementById('five')!.addEventListener('click', async () => {
    const cur = (await chrome.storage.local.get('kairo.nudge.pause'))['kairo.nudge.pause'] ?? {};
    await chrome.storage.local.set({ 'kairo.nudge.pause': { ...cur, [HOST]: Date.now() + 5 * 60_000 } });
  });
  document.documentElement.appendChild(host);
}

// Tell the background (and through it the desktop mascot, if it is running) that a site you chose is in front of you.
// Only the host name is sent to the background; the background turns it into a kind such as "social" before anything leaves the browser.
let beat: number | undefined;
function presence() {
  const here = document.visibilityState === 'visible' && document.hasFocus();
  window.clearInterval(beat);
  chrome.runtime.sendMessage({ type: 'kairo-site', host: HOST, here }).catch(() => {});
  if (here) beat = window.setInterval(() => chrome.runtime.sendMessage({ type: 'kairo-site', host: HOST, here: true }).catch(() => {}), 30_000);
}
document.addEventListener('visibilitychange', presence);
addEventListener('focus', presence); addEventListener('blur', presence); addEventListener('pagehide', () => chrome.runtime.sendMessage({ type: 'kairo-site', host: HOST, here: false }).catch(() => {}));
presence();
chrome.storage.onChanged.addListener((c, a) => { if (a === 'local' && (c['kairo.focus'] || c['kairo.nudge.pause'])) void render(); });
void render();
