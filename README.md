<p align="center"><img src="docs/images/banner.svg" alt="Kairo: the right moment, every day" width="100%"></p>

<p align="center">
  <a href="https://kairo-pi-sepia.vercel.app"><b>Open the web app</b></a> ·
  <a href="FEATURE_TRACKER.md">Feature tracker</a> ·
  <a href="docs/08-implementation-report.md">Implementation report</a> ·
  <a href="https://github.com/Jaswanth-Kumar-2007/Kairo/releases">Releases</a>
</p>

*Kairos (καιρός): the right moment.* Kairo is a personal operating system for academics, tasks, knowledge, focus and goals, shared across the web, Android, a browser extension and a Windows/Linux desktop app.

**Philosophy:** Capture → Organize → Understand → Schedule → Execute → Track → Improve.

**Free-tier only.** Firebase Spark, Vercel Hobby, Render free and Supabase free. Nothing paid is enabled, and `npm run guard:spark` fails the build if a paid Firebase feature sneaks into the config. Kairo is independent of Orbive: its own Firebase project, package id, data and codebase.

## Install and test (start here)

Every download is in the `downloads/` folder next to this README on the machine that built them (it is not committed to git because the files are large). Verify a file with `SHA256SUMS.txt` in the same folder (`certutil -hashfile <file> SHA256` on Windows). All apps sign in to the **same account**; create one on the first screen or use the test account you were given. Do the steps in this order.

### 1. Website (nothing to install)
Open **https://kairo-pi-sepia.vercel.app** in Chrome, Edge or Firefox and sign in. Use this first: everything you create here appears in the other apps.

### 2. Android phone: `Kairo-Android-0.1.0.apk` (58 MB)
What it is: the full app, and the only one that rings reminders when it is closed (system alarms), blocks distractions during Focus, tracks screen time, takes voice input and receives push messages.
1. Copy the file to the phone (USB, cloud drive or `adb install -r Kairo-Android-0.1.0.apk` from a computer with USB debugging on).
2. Open it. Android asks to allow installs from that app (Files, Chrome...): allow once. Google Play Protect may say the app is unrecognised: it is signed with a debug key, not a Play Store key. Choose *Install anyway*.
3. Open **Kairo**. You see the ring-and-dot opening animation, then the sign-in screen.
4. Grant when asked, and why: **Notifications** (reminders and push), **Alarms & reminders** (exact reminder times), **Microphone** (voice typing). Optional, from Settings and Focus: **Usage access** (screen time and the focus guard), **Do not disturb access** (silence notifications during Focus), and set Kairo's battery use to **Unrestricted** so reminders are never delayed (on vivo, iQOO, Xiaomi, Oppo and similar phones also allow *Autostart*).
5. Updating later: install the newer APK over the old one; data stays (it lives in your account).

### 3. Windows PC: `Kairo-Setup-0.1.0-x64.exe` (2.3 MB, use this one)
What it is: the desktop app with the mascot companion (reminder bubbles, focus timer, tray icon), the same planner, tasks, grades and assistant as the website, and the private app-time log. Windows 10 or 11, 64-bit; it uses Microsoft Edge WebView2, which Windows 11 already has (the installer fetches it on Windows 10 if missing).
1. Double-click the file. Windows SmartScreen may say *Windows protected your PC* because the installer is not signed: click **More info → Run anyway**.
2. Choose *Install for the current user* (no administrator needed), finish, and start **Kairo** from the Start menu.
3. Sign in. Allow the mascot to stay in the corner or close it from its menu.
4. Remove it from *Settings → Apps → Installed apps → Kairo*.

`Kairo-0.1.0-x64.msi` (3.3 MB) is the same app as a Windows Installer package for managed or silent installs (`msiexec /i Kairo-0.1.0-x64.msi /qn`). Most people should use the `.exe`.

### 4. Browser extension: `Kairo-Extension-0.1.0.zip` (0.3 MB)
What it is: a toolbar popup with today's tasks, quick add, focus mode, a badge with your pending reminders, nudges on distracting sites you choose, and a right-click **Add to Kairo** for selected text. It works in Edge and Chrome, only while the browser is running.
1. Unzip the file into a folder you will keep (the browser reads it from there).
2. Edge: open `edge://extensions`, turn on **Developer mode**, click **Load unpacked**, pick the unzipped folder. Chrome: `chrome://extensions`, same steps.
3. Click the puzzle icon, pin **Kairo**, open it and sign in. A new zip needs *Reload* on the extensions page.

### 5. Linux: `Kairo-Linux-0.1.0-amd64.deb`
What it is: the same desktop app for Ubuntu 22.04 or newer and Debian-based systems (X11 session). It was built inside Docker (Ubuntu 22.04) and started under a virtual display to confirm it opens its windows; it has not been used on a real Linux desktop, and Wayland tracking is not claimed.
1. Install: `sudo apt install ./Kairo-Linux-0.1.0-amd64.deb` (apt pulls WebKitGTK and the other libraries it needs).
2. Start **Kairo** from the applications menu, or run `kairo` in a terminal. Sign in as everywhere else.
3. Remove: `sudo apt remove kairo`.
Rebuild it yourself with `docker build --secret id=webenv,src=web/.env.production.local -f docker/linux-test.Dockerfile -t kairo-linux-test .` and copy the `.deb` out of `/app/desktop/src-tauri/target/release/bundle/deb/`.

### Which file for what
| I want to... | Use |
|---|---|
| Try everything quickly | Website |
| Get reminders that ring on my phone, Focus guard, screen time | Android APK |
| Have the mascot and desktop reminders on Windows | `Kairo-Setup-0.1.0-x64.exe` |
| The desktop app on Ubuntu or Debian | `Kairo-Linux-0.1.0-amd64.deb` |
| Install on many PCs without clicks | `.msi` |
| Add tasks while browsing | Extension zip |

<p align="center"><img src="docs/images/android-splash.png" alt="Android opening animation" width="220"> <img src="docs/images/android-login.png" alt="Android sign-in" width="220"></p>

**The logo** is a black disc with an orange ring and a white dot that circles it. It is the app icon on Android, Windows, Linux, the browser extension and the browser tab, and it animates (the dot orbits the ring) on the website and desktop sign-in screen, the start-up loading screen, and Android when the app opens. The sign-in screen of the website and the desktop app shows the same ring-and-dot mark on its left side with the sign-in form on the right; Android shows it when the app opens and above its sign-in form. It holds still if the device is set to reduce motion.

## Screenshots

All pictures below were taken from a local build running against the Firebase emulators with **invented data**. The assistant picture uses a scripted stand-in for Gemini, so it shows the flow (propose, then confirm), not model quality.

| | |
|---|---|
| ![Dashboard](docs/images/dashboard.png) **Dashboard**: today, up next, reminders, progress, quick add | ![Tasks](docs/images/tasks.png) **Tasks**: deadlines, priority, recurrence, filters |
| ![Planner](docs/images/planner.png) **Planner**: weekly timetable, courses, events | ![Import review](docs/images/import-review.png) **Schedule import**: read a timetable, review every row, then confirm |
| ![Goals](docs/images/goals.png) **Goals**: progress derived from linked tasks | ![Vault](docs/images/vault.png) **Knowledge Vault**: notes and files, tags, search |
| ![Assistant](docs/images/assistant.png) **Assistant**: proposes changes, nothing happens until you confirm | ![Dark mode](docs/images/dashboard-dark.png) **Dark theme** |

<p align="center"><img src="docs/images/dashboard-mobile.png" alt="Dashboard on a phone-width screen" width="240"><br><sub>Web at phone width</sub></p>

**Android app** (emulator screenshots, local test data and a scripted stand-in for Gemini):

<p align="center">
  <img src="docs/images/android-assistant.png" alt="Android assistant with a proposal" width="200">
  <img src="docs/images/android-import-review.png" alt="Android schedule import review" width="200">
  <img src="docs/images/android-vault.png" alt="Android Knowledge Vault" width="200">
  <img src="docs/images/android-planner.png" alt="Android planner" width="200">
</p>

**Desktop app and the Kai mascot** (the built Windows `app.exe`, signed in to the live project; the mascot images are transparent crops of its real window):

<p align="center">
  <img src="docs/images/desktop-mascot-reminder.png" alt="Kai with a reminder bubble: Done, Snooze, Open, Dismiss" width="300">
  <img src="docs/images/desktop-mascot-focus.png" alt="Kai wearing headphones with the focus timer" width="300">
</p>

<p align="center">
  <img src="docs/images/desktop-mascot-orange.png" alt="The classic orange Kai" width="200">
  <img src="docs/images/desktop-mascot-shy.png" alt="Kai with eyes closed while a password box has focus" width="200">
</p>

Two Kai styles (the ring one and the classic orange one) can be switched in Settings → Desktop.

![All eleven mascot states](docs/images/mascot-states.png)

![Focus page in the desktop app](docs/images/desktop-focus.png)

## Tech stack

| Layer | What is used | Why |
|---|---|---|
| Web app | React 18, TypeScript, Vite, hand-written CSS (light and dark themes), Playwright for end-to-end tests | One UI reused by the website, the desktop app and the extension popup |
| Shared logic | `packages/contracts`: TypeScript + zod schemas, recurrence, reminder planner, semesters, grade scale, assistant contract; golden-tested and ported to Kotlin and Dart | The same rules on every client |
| Android | Flutter (Dart) for screens, Kotlin native engine: Room, AlarmManager exact alarms, WorkManager, a foreground focus-guard service, usage-stats access, FCM push | Reminders must fire with the app closed |
| Desktop | Tauri 2 (Rust) wrapping the web build, system tray, mascot window, WebView2 on Windows and WebKitGTK on Linux; installers via NSIS, MSI and deb | Small installers (about 2 to 3 MB) |
| Extension | Chrome/Edge Manifest V3 popup, background service worker (alarms, notifications, context menu) | Quick capture and nudges while browsing |
| Accounts and data | Firebase Auth and Firestore (Spark plan), security rules tested with the emulator (27 tests), per-user data paths | One account, same data everywhere, offline cache |
| Files | Supabase Storage (free) in a private bucket, signed URLs minted by the API | Vault files without Firebase Storage's paid plan |
| API | Vercel serverless functions in TypeScript (`/api`): assistant, schedule extraction, AI model list and key test, Gmail finder, vault URLs, push registration and send, keep-alive cron | Keys stay server-side |
| OCR worker | Node worker on Render free tier for large PDFs and images | Heavy files |
| AI | Gemini by default (shared key as fallback), or your own OpenAI, Anthropic, Gemini or NVIDIA key and model, sent per request and never stored on the server | Your key first, shared one only if yours fails |
| Push | Firebase Cloud Messaging: Android and the browser | Reach your other devices |
| CI and hosting | GitHub Actions (tests, typecheck, rules, builds, tag-triggered release), Vercel Hobby for web and API | Free tiers only |

## Features in detail

**Capture.** Add a task in one line from the dashboard, from the browser extension, from a right-click on selected text, by voice (web dictation, Android microphone), by photo or PDF import, or by asking the assistant. Tasks have a due date and time, priority, category, tags, estimate, repeat rule (daily, weekly, monthly, custom), and links to a course or goal. Completing a repeating task creates the next one.

**Knowledge Vault.** Notes and files (PNG, JPEG, WebP, PDF, text) with tags and course links, searchable, kept in a private bucket and opened through short-lived signed links. Deleting your account removes the files too.

**Academics.** Create semesters with start and end dates (overlaps are refused), add courses and a weekly timetable, exams and events. The planner shows the active semester; past semesters are labelled *Ended* and stop generating class reminders. Import a timetable from a photo, PDF or pasted text, review the rows, and save them all at once. Weekly class reminders are planned for you and re-tidied when the semester changes.

**Reminders.** On Android they are exact system alarms that survive a restart and keep working when the app is closed. The extension shows notifications while the browser runs; the desktop mascot shows reminder bubbles; the browser can receive push after you allow it in Settings.

**Goals.** Goals with progress, linked tasks and courses, and a dashboard summary.

**Grades.** Per-course grades with credits, semester GPA and CGPA, on the IIT Bhilai scale (A+ 10, A 10, A- 9, B 8, B- 7, C 6, C- 5, D 4, F 0).

**Focus.** A timer with sessions, a desktop mascot companion that reacts to focus and reminders, and on Android a focus guard that nudges or blocks apps you list while a session runs, plus screen time and an app-time log. Kairo never records keystrokes, screenshots, passwords or window titles.

**Assistant (the central AI brain).** Ask in plain language; it sees your tasks, semesters and goals and proposes changes (new tasks, reminders, edits). By default every proposal waits for your Confirm; the *make changes without asking* switch applies them at once. Modes include chat, schedule import and email. Choose your own provider and model in Settings, press *Test key* to check the key and *Load my models* to list what it can use; if your key fails the shared Gemini key takes over.

**Gmail to-do finder.** Sign in with Google in a popup, Kairo reads the sender, subject and a short snippet of recent inbox mail once, discards the token, and the assistant proposes tasks you confirm. Needs the Gmail API enabled and your account added as a test user (see the Gmail section below).

**One account everywhere.** The same data on the website, Android, desktop and extension, with a *Devices* list in Settings showing where you are signed in.

**Privacy and cost.** Free tiers only; secrets live in server environment variables and never in the apps; delete-account removes your data.

## Every feature, and how far it really is

Statuses: **Verified** = exercised end to end on the real target · **Tested** = automated tests pass · **Built** = code exists and compiles, not exercised · **Planned** = not started. The detail and evidence for each row is in [FEATURE_TRACKER.md](FEATURE_TRACKER.md).

### Capture and organise
| Feature | Web | Android | Notes |
|---|---|---|---|
| Accounts: email and password, sign out, delete account (removes files too) | Tested | Verified (emulator) | Google sign-in is built but hidden until the provider is enabled |
| Tasks: create, edit, delete, complete, search, filter, sort | Tested | Built | Quick add from the dashboard |
| Recurring tasks (daily, weekly, monthly, custom) | Tested | Built | Next-occurrence logic is golden-tested in TypeScript, Kotlin and Dart |
| Categories, priorities, tags, estimates, links to courses and goals | Tested | Built | |
| Knowledge Vault: notes and files (PNG, JPEG, WebP, PDF, text), tags, course link, search | Tested | Verified (emulator, local API) | Files in a private Supabase bucket via signed URLs, 12 MB per file, 50 MB per user |
| Offline create, sync on reconnect | Tested | Planned | Firestore offline cache |

### Academics
| Feature | Web | Android | Notes |
|---|---|---|---|
| Semesters, courses, weekly timetable, exams and events, overlap guard | Tested | Built | |
| **Schedule import**: photo, PDF or pasted text → review → one atomic save | Tested (fake Gemini) and tried on real Gemini | Verified (emulator, pasted text, local API with fake Gemini) | 5/5 rows on pasted text, 8/8 on a drawn grid. Not yet tried on messy, handwritten or scanned timetables. Big files go to the Render worker |
| Weekly class reminders that advance themselves | Tested (unit) | Tested (unit) | No real class-time delivery run yet |

### Execute
| Feature | Web | Android | Notes |
|---|---|---|---|
| Reminders at the right moment | Tested | **Verified (emulator)** | Native alarm engine. Fires with the app killed, survives reboot, notification actions Complete / Snooze / Tomorrow work |
| Dashboard: today, up next, pending, progress, activity | Tested | Verified (emulator) | |
| Goals with progress derived from linked tasks | Tested | Built | |
| Light and dark theme, phone-width layout | Tested | Built | |

### Grades and GPA
<p align="center"><img src="docs/images/grades.png" alt="Grades page: GPA, plan ahead and per-course scores" width="640"></p>

| Feature | Web | Android | Notes |
|---|---|---|---|
| Scores per course (quiz, midterm, lab...) with weights; running percentage over what is graded; "what average do I need on the rest to finish with X%" | Tested (browser e2e, 20 unit tests in the shared logic) | **Verified on an emulator against the live project** (release APK, test account): the course list synced from the web data, final grade A+ → GPA 10, B- → cumulative 8.71 (matches the hand sum), plan ahead "average of 9.1 over the next 20 credits", a quiz score gave "18% so far" and "70.5% needed on the remaining 80%" for a 60% goal, a bad weight is refused. Not driven on the device: the "leave F out" switch, editing a score, deleting an item, switching scale. A crash on reopening the screen was found by this test and fixed | Items without a score yet are fine; the page warns when weights do not add to 100% |
| Final grade per course from a grade scale. **Default: IIT Bhilai (A+ 10, A 10, A- 9, B 8, B- 7, C 6, C- 5, D 4, F 0)**; also 10-point O/A+/A... and 4.0 with plus/minus; semester GPA and cumulative GPA, weighted by credits; courses without credits or a grade are left out | Tested (e2e incl. a second device) | Verified (see above) | The IIT Bhilai points come from its Students' Handbook (July 2023) as reported by a web search; the PDF itself could not be opened here. **Not confirmed: whether a failed (F) course stays in the CGPA.** So Kairo counts F as 0 by default and has a switch "Leave failed courses (F) out of the GPA". Check your handbook and set it. Repeat-course rules are not modelled |
| **Plan ahead**: "to reach GPA X over N credits next term I need an average of Y" (says when it is not reachable) | Tested | Built | Plain arithmetic, not a prediction |
| Rules | Firestore rules for `assessments` and `finalGrades` pass 4 new rule tests (bad weights, kinds, scales, other users, delete only after tombstone) | | **Deployed to the live project.** Checked with real writes: valid write accepted, weight 150 refused, delete without a tombstone refused, delete after a tombstone accepted |

### Push notifications (to your other devices)
| Feature | Status | Notes |
|---|---|---|
| Android receives a push sent from the website (or another phone): Settings → "Push to my phone" on the web, "Messages from my other devices" on Android | **Verified end to end on the emulator against the live server**: a real FCM message sent through `/api/push/send` arrived, both with the app open and in the background | Free on Spark. The server signs in with a service-account key held only in Vercel's environment (never in the repo). Tokens are stored under `users/{uid}/pushTokens`, which no client can read |
| Switch off removes this phone from the server; sign-out and account deletion do too | **Verified** (device count went 1 → 0 → 1 on the live server) | A phone that was force-stopped from Settings cannot receive pushes (Android rule) until the app is opened once |
| The website can tell your phone when you add a task there (off by default); a "send a test" button on both | Test buttons **verified** (Android → "Sent to 1 device"); web test button built, not clicked on the live site | Reminders do not use push: they come from alarms on the phone itself, so they work without internet |
| Browser push (website) | Built, see "Gmail, browser push and voice typing" | Real delivered notification not run |

### Focus
<p align="center"><img src="docs/images/focus.png" alt="Focus page" width="520"> <img src="docs/images/android-focus-guard-apps.png" alt="Android focus guard app picker" width="150"> <img src="docs/images/android-screen-time.png" alt="Android screen time" width="150"></p>

| Feature | Web | Android | Notes |
|---|---|---|---|
| Focus timer: Pomodoro 25/5, Deep work 50/10, custom lengths, link to a task or course | Tested (browser e2e, saves with source `web`) · **Verified in the desktop app** (Windows, live project) | **Verified (emulator, live services)** | Based on wall-clock end times, so it survives the app being killed. End-of-block notification from a native alarm. Every 4th break is long |
| **Focus page redesign**: bordered cards, a progress ring with a per-second countdown, weekday bars, tidy history. Checked at desktop and phone widths | Tested (browser e2e 19 passed, screenshots reviewed) | n/a | Fixes the unbordered, cramped Pomodoro panel |
| **Focus guard (notifications, not app restriction)**: while a session runs, Do Not Disturb is set to "priority only" and put back afterwards; optionally a quiet "Back to your goal" nudge when you open an app you picked | n/a | **Verified (emulator)**: Do Not Disturb went 0 → 1 during the session and back to 0 after it ended; opening Chrome posted the nudge. Nothing is blocked | Needs Do Not Disturb access (and Usage access for the nudge), both granted in Android settings. Not tried on a physical phone or other Android versions |
| **Screen time** (Android): which apps you used today | n/a | **Verified (emulator)**: Chrome listed with its minutes | Read on demand from Android's usage stats, never stored or uploaded |
| Focus history and summary (today, 7 days, share of sessions finished) | Tested (browser e2e) | Verified (emulator, live Firestore) | Minutes are real elapsed time. Synced through `focusSessions` |

### Browser extension: background reminders and focus nudges
| Feature | Status | Notes |
|---|---|---|
| Toolbar badge with the number of reminders that need you (red if something is overdue), even with the popup closed | **Tested** (Edge, emulators) | A once-a-minute alarm re-evaluates data stored on the computer, so it works offline |
| One notification per reminder, with Snooze and Dismiss; none during quiet hours or focus | **Tested** | Same rules as the desktop mascot (shared code) |
| Schedule refreshed from Firestore by the worker every 30 minutes (and whenever the popup is open) | **Tested**: a task written to Firestore with the popup closed appeared on the badge | About 5 small reads per refresh, far under the Spark quota |
| Focus mode (25 min) with minutes left on the badge; finished blocks are saved the next time the popup opens | **Tested** | Saved as source `web` (the extension has no source of its own yet) |
| **Focus nudges**: while focusing, a card on sites you add (YouTube, Netflix, Instagram…) shows your goal, with "Back to work" and "5 more minutes" | **Tested** with a pretend site; the browser asks you to allow each site | Reads nothing from pages: no history, titles or screenshots. Not tried on the real YouTube/Netflix/Instagram, and the permission prompt itself was not clicked (Playwright cannot) |
| Extension works while the browser is closed | **No**: browsers do not run extensions then | |

### Desktop companion (Windows)
| Feature | Status | Notes |
|---|---|---|
| **Kai**, built from the Kairo ring icon with eyes and expressions: an animated SVG with 11 states: idle, focused, working, upcoming reminder, overdue, class, break, completed, celebrating, offline, sleeping. The dot on the ring counts your focus block, and Kai rolls when walking | **Verified** in `app.exe` (states seen: reminder, celebrating, focused; all eleven seen in the gallery page) | Motion is CSS only. Settings → Animation: full, calm or off; the system "reduce motion" setting is respected |
| **Wanders across the screen** when nothing needs you (no bubble, no focus, not asleep, not being dragged); switch off in Settings | **Verified** (window moved to 3 different spots in 40 s in `app.exe`) | Horizontal walk at the height where you left it; faces the way it walks |
| Transparent, frameless, always-on-top, draggable window; stays out of the taskbar | **Verified** (Windows 11, screenshot and window rectangle) | The window is only as tall as Kai plus any bubbles, so it hides almost nothing |
| Position is remembered, also after the app is killed | **Verified** (moved the window, hard-killed the app, relaunched: same spot) | First run places it at the bottom right |
| Reminder bubbles drawn by the app (**no OS notifications**): Done (tasks), Snooze, Open, Dismiss | **Verified** in `app.exe` against the live project | Works from the data cached on the device, so offline too (offline path is unit-tested; not run with the network cut in the desktop app) |
| Quiet hours, at most 2 bubbles at once with a "+N waiting" counter, snooze returns on time, dismissed never returns | Tested (22 unit tests, browser e2e) | Overdue items stop popping up after 24 hours |
| Tray icon with Open / Show or hide the mascot / Quit; closing a window hides it and keeps Kai running; a second launch brings the first one forward | Closing and second launch **Verified**. **Tray menu not clicked** | Quit is only in the tray menu |
| Start with the computer (off until you switch it on in Settings) | Built, **not switched on** (it would change your Windows startup list) | Opens straight to the tray and the mascot |
| Focus timer from the mascot menu, shared with the main window | **Verified** | One timer for both windows; sessions saved once with source `desktop` |
| **Kai reacts**: looks toward the new window when you switch apps, and **closes its eyes while a password box has focus** (any website or app that exposes it as a password field). Settings → Desktop → "Kai reacts" | App switch **Verified** (`app.exe`, glance seen after switching to another window). Password eyes **Verified in a real Edge page only** (not Chrome/Firefox; WebView2's own windows do not expose it) | Privacy: Kai gets two yes/no signals only, "the foreground window changed" and "the focused field is a password field". It never sees keystrokes, screenshots, window titles or what you type, and nothing is stored or sent |
| **Two mascot styles** (ring and classic orange) with a switch in Settings | **Verified** (class change seen in `app.exe`) | Both are SVG and share every state |
| **Private app-time log** (off until you switch it on): program name plus seconds per day, on this computer only | **Verified** (programs recorded; "Delete this log" button) | Idle over 2 minutes is not counted. No titles, no URLs, never uploaded. Shown on the Focus page of the desktop app |
| Linux | **Built and started in Docker** (Ubuntu 22.04, `docker/linux-test.Dockerfile`): API and contract tests pass there, `Kairo_0.1.0_amd64.deb` builds, no missing libraries, the app stays running for 25 s under a virtual display (Xvfb) and its "Kairo" window (1180x780) exists. **Not verified on Linux:** the mascot window, tray, wander, any real desktop or Wayland. App-time and mascot reactions are Windows-only | Run it yourself: `docker build -f docker/linux-test.Dockerfile -t kairo-linux-test .` |

### Understand: the assistant
**Voice capture (Android).** A mic button in the Assistant puts what you say into the message box. You read it and press Send; in Quick add it becomes a proposed task that you still confirm. *Built.* Checked on the emulator up to the microphone permission, the recognizer starting and the "Did not catch that" message for silence. **Real speech is not verified**: the emulator has no microphone. It uses Android's own speech recognizer, so audio may go to Google's speech service (or stay on the phone with an offline language pack). Kairo stores no audio.

Also on Android (Assistant tab). Android was exercised on an emulator against a local API with a scripted stand-in for Gemini: ask, propose, confirm, and the task appears only after Confirm.

| Feature | Web | Notes |
|---|---|---|
| **Ask**: "what is due this week?", "what is overdue?" | Tested | Answers only from your own data; says so when it does not know |
| **Quick add**: "submit lab report Friday 5pm, call mom Sunday evening" → tasks with real dates | Tested | One short sentence in, up to six task proposals out |
| **Plan my day**: ordered plan around your classes and deadlines | Tested | |
| Complete or reschedule a task, save a note, by asking | Tested | Every change is a card with **Confirm** and **Skip**. Nothing is written until you press Confirm |
| Safety | Tested | The model can only name task ids that exist, dates must be real, text in your notes is treated as data and not as instructions, 40 requests per hour per user |

The assistant sends your open tasks, this week's classes, near events, goals and notes that match your question to Google Gemini (`gemini-3.5-flash-lite`). Kairo's server keeps none of it. Live quality was checked on 2026-12-25 against the real API with invented data (planning, capture, reschedule, an injected "ignore previous instructions" note, an unanswerable question). It has not been tried by real users on their own data.

### Your own AI (provider, model and key)
Settings → **AI provider** on the web, desktop and Android apps, like Orbive: pick a provider (Google Gemini, OpenAI, Anthropic Claude, Groq, OpenRouter or **NVIDIA NIM for Nemotron**), paste your key, press **Load my models** to see every model that provider offers, optionally pick or type one, and press **Test key** to prove it works before you rely on it (one tiny real request, no fallback, so the answer is about your setup only). **Your own AI is tried first.** If it fails (wrong key, no credits, rate limit, model not found, timeout, bad answer), Kairo's shared Gemini on Vercel answers instead, and the assistant tells you so ("Your own AI did not work (...), so Kairo's shared AI answered"). If you set nothing, the shared AI is used. A safety refusal from your provider is shown as a refusal, not retried elsewhere. Each app keeps its own setting; the key stays on that device and is sent only with assistant and import requests (never stored or logged by the server; the server only talks to the fixed provider hosts, so a key cannot be sent to an address you type).

| Check | Result |
|---|---|
| Server: provider calls, error mapping, fallback, no key echo | Tested (11 new + updated API tests) |
| Web / desktop | Browser e2e: a fake OpenAI key was sent first, the **real OpenAI API rejected it**, the shared AI answered and the note appeared. Test key and Load my models are e2e-tested too. The desktop app shares this page; its requests were blocked by the server's CORS list until now (`x-ai-*` headers were missing), **fixed and checked with a preflight against the live server** |
| Live server (2026-12-25) | With the test account: NVIDIA, OpenAI and Anthropic with fake keys → "rejected your key"; NVIDIA lists its models (Nemotron included); Gemini with the project's real key lists 45 models. **Found and fixed by this check:** the NVIDIA default model I had picked was retired (HTTP 410), so the default is now `nvidia/nemotron-3.5-lightning-30b-a3b`, 410 is reported as "model not offered", and image/voice/music/embedding models are hidden from the lists. **Not tested: a chat with a real paid key of any non-Gemini provider** |
| Android | **Run on the emulator against the live server:** pick NVIDIA, Test key with nothing typed → "Enter your API key first", with a fake key → "NVIDIA (Nemotron, NIM) rejected your key", Load my models → 17 models. A chat with a real own key was not run |
| Limits | Importing a PDF needs Gemini or Claude; OpenAI, Groq and OpenRouter fall back to the shared AI for PDFs. Not tested with a working paid key of each provider |

### Assistant control
The assistant can add tasks, mark them done, move their deadlines and save notes. By default it only **proposes** and you press Confirm. **Make changes without asking** (web, desktop and Android, off by default, per app) applies them at once through the same validated writes and says "Applied automatically". It can never delete anything. Verified: web e2e (task appears with no Confirm, setting survives a reload) and on the Android emulator against the live Gemini ("Email the warden about room repair Tuesday 3pm" became a task for Tue 29 Dec 15:00 and synced to the account).

<p align="center"><img src="docs/images/android-assistant-auto.png" alt="Android assistant applying a task automatically" width="280"> <img src="docs/images/android-ai-test.png" alt="Android AI provider: NVIDIA, Test key and Load my models" width="280"></p>

### Semesters
| Behaviour | Status |
|---|---|
| A semester is **Upcoming / Current / Ended** from its dates (both days included, in your timezone); the one running today is "Current", the marked one during a break | Unit-tested (contracts and Dart share the same cases), e2e, seen on the phone ("Sem GradeTest · Ended") |
| Saving checks: a name, real dates, end after start, no duplicate names; overlapping terms are allowed with a note | Unit + e2e |
| The timetable, Home "Up next" and the assistant show **only the running semester's classes** (plus classes with no semester); a switch shows other terms | e2e (web), unit (Android logic); the Android timetable switch was not driven by hand |
| A class reminder never starts before its term and is **switched off when the term ends** (synced to every device; whichever app is open first does it). New courses default to the running term. A class with no semester still clashes with every class at the same time | e2e + unit. **Limit:** the Android alarm engine re-arms weekly alarms itself; it stops once the cancelled reminder syncs, which needs the app (or the web) opened once after the term ends |

### One account everywhere
Web, desktop, Android and the extension sign in to the same Firebase account and read and write the same documents (tasks, semesters, courses, grades, reminders, settings). Settings → **Your devices** lists every app that has checked in (this includes Android now; before, only the website registered). Verified live: the Android phone's task and device appear in the account. The AI key is deliberately per app and never synced.

### Everywhere
| Surface | Status | Notes |
|---|---|---|
| **Web** (React) on Vercel | Live | https://kairo-pi-sepia.vercel.app |
| **Android** (Flutter + Kotlin) | Assistant, import, Vault and Focus verified on an emulator; the release APK signed in to the **live** project and used live Gemini, Firestore and the focus alarm | No physical phone tried. Earlier screen checks used local emulators; the live run covered sign-in, assistant quick add, two confirmed tasks and a focus session. Files over 3 MB cannot be imported on Android yet (web only). Signed with the debug key, so not Play-ready |
| **Browser extension** (Edge / Chrome, MV3) | Tested in Edge with the real built extension and a real service worker | Popup plus right-click **Add to Kairo** on selected text (kept on this computer as words only, no page address; becomes a task only when you press Add in the popup) plus **background reminders**: toolbar badge (red when overdue), one notification per reminder, snooze and dismiss, focus mode with a minutes-left badge, and focus nudges on sites you choose. Not tried on Chrome, not tried against the live project, not on any store. The right-click entry is registered and the save/confirm path is tested; the browser's native menu itself cannot be clicked by the test tool |
| **Desktop** (Tauri 2, Windows and Linux) | Windows `app.exe` run, signed in to the live project, mascot, reminders, focus, tray behaviour exercised | The MSI and setup.exe were built locally but never installed. Linux built and started in Docker only (see Desktop). Unsigned, so SmartScreen will warn |
| **Release `v0.1.0`** (draft) | Installers, extension zip and APK attached | |

### Platform
| Piece | Status |
|---|---|
| `/api` on Vercel: schedule extraction, vault URLs, assistant | Live. Every route refuses requests without a valid Firebase token |
| OCR worker on Render for big PDFs and photos | Live (wakes in about a minute after 15 idle minutes) |
| Files on Supabase Storage | Verified against the real bucket |
| **Supabase keep-alive**: Vercel Cron calls a protected endpoint every 3 days so the free project is never paused for inactivity | Deployed. The first scheduled run has not happened yet; see below |
| Firestore security rules (deny by default, tombstones, owner only) | Tested (27 rules tests) and deployed |
| CI (typecheck, tests, builds, Flutter, Gradle) | Green on GitHub |

### Gmail, browser push and voice typing
These three were built defensively: if something is missing or blocked they show one plain sentence and do nothing else. A web e2e test checks that they cannot crash the page. **None of them has been run against real Google, a real push service or a real microphone**, so please verify them (see the checklist below).

| Feature | How it works | What you must do | Status |
|---|---|---|---|
| **Gmail to-do finder** (website) | In Assistant press **Find to-dos in my Gmail**. Google's pop-up asks for *read-only* Gmail and hands the page a one-time code. Kairo's server swaps the code for a short-lived token using the OAuth client secret (kept in Vercel, never sent to a browser), reads only the sender, subject and Gmail's short preview of recent **primary** inbox mail (last 7 days, not seen before), throws the token away, and passes the previews to your AI provider (the `email` assistant mode). Real to-dos appear as proposals; **every one needs your Confirm**, even with "make changes without asking" on. Mail is not stored or logged. | Client id and secret are set on Vercel and in your local `.env`. In Google Cloud: enable the **Gmail API** and add your Google account as a **test user** (below). | Built. Server code is unit-tested (code swap, scope check, mail listing, no token or secret in the reply). **Google's pop-up and real mail not run** |
| **Browser push** (Chrome, Edge, Firefox on the website) | Settings → Push → **Show Kairo notifications in this browser**. Uses Firebase Cloud Messaging web push (free); the browser's address is saved with your other push addresses, so "Send a test" and "tell my phone when I add a task" also reach it. | `VITE_FIREBASE_MESSAGING_SENDER_ID` is already set on Vercel (it is the Firebase project number, public). A web push key pair is optional (`VITE_FIREBASE_VAPID_KEY`); without it Firebase uses its default key. | Built. Shows a note when unsupported or not configured (tested). **Permission prompt, token and a delivered notification not run.** Not in the desktop app (its web view has no push) or the extension |
| **Voice typing** (website and desktop app where the web view allows it) | The **Speak** button in Assistant uses the browser's own speech recognition (Chrome/Edge). Kairo never records audio. Android has had its own mic button since earlier. | Allow the microphone when asked | Built. Tested with a stubbed speech engine (words land in the message box; button hidden when unsupported). **Real microphone not tried**, and the desktop web view may not provide speech recognition |

**Finish the Gmail setup (2 minutes, in Google Cloud project `jk-ai-469813`):** *APIs & Services → Library → Gmail API → Enable*; then *OAuth consent screen → Test users → add your Google account*. The client's allowed origins already include `https://kairo-pi-sepia.vercel.app` and `http://localhost:5173`. While the app is in *Testing*, only listed test users can sign in and Google ends the sign-in after 7 days. Other people can use it only after Google's app verification. The secret file in the repo folder (`client_secret_*.json`) is git-ignored; never commit or share it.

### Your verification checklist
1. **Semesters:** add a semester that ended last month with a course and a class: it should say *Ended*, the class should be hidden from Week/Day and Home, and no reminder should ring for it. Edit a running semester's end date to yesterday: its class reminders should stop.
2. **Tasks / productivity:** add a task with a deadline and reminders, complete it on one device, check it on another; run a Focus session and see it in the history; check Grades and the CGPA with the IIT Bhilai scale (A+ 10, A 10, A- 9).
3. **AI brain:** Settings → AI provider → pick a provider, **Load my models**, choose one, **Test key**; ask the assistant to plan your day; add a task with Quick add; turn on **Make changes without asking** and repeat; type a wrong key and check that Kairo's shared AI answers and says so.
4. **Desktop (Windows) walkthrough:** install the app, sign in, see the mascot, add a task due in a few minutes and watch the bubble, start Focus, open Settings → Your devices (it should list "Desktop app").
5. **Gmail:** do the two Google Cloud steps above, press the button on the website, allow Gmail in Google's window; confirm only real to-dos are proposed and nothing is added until you Confirm.
6. **Browser push:** turn it on in Settings, then press "Send a test to my phone" (it goes to every registered address including this browser) and close the tab.
7. **Voice typing:** press Speak and say a sentence (website), and use the mic on Android.

## Ideas for later
Not started, in no particular order: a morning digest, "what changed" weekly review, study-session timer tied to a course, calendar (ICS) export and import, share a read-only timetable link, widgets, Gmail on Android, sync the chosen AI provider and model (not the key) across devices, push to the desktop app through a native notification, a Content-Security-Policy for the website, Google verification so other people can use the Gmail feature, repeat-course rules in the CGPA, installers that are signed.

## How the keep-alive works

Supabase pauses a free project after 7 idle days. `vercel.json` registers a cron (`0 6 */3 * *`) that calls `GET /api/cron/keepalive`. Vercel adds `Authorization: Bearer $CRON_SECRET`, the endpoint refuses anything else, and it makes one authenticated read of the storage bucket (a query on the project database, which counts as activity). If Supabase fails, the function returns 502 so the miss shows in Vercel's cron log. To check it: Vercel dashboard → project → Settings → Cron Jobs.

## Run it

Prerequisites: Node 24, JDK 17, Flutter 3.41.9, Android SDK. Development needs no real Firebase project.

```
npm install
npm test                                  # contracts unit tests
npm run test:rules                        # Firestore rules (emulator, needs firebase-tools@14 on Java 17)
npm run emulators                         # Auth + Firestore emulators
npm run web:dev                           # web app on http://localhost:5173 (talks to the emulators)
cd web && npm run test:e2e                # Playwright (Edge) against the emulators
npm run dev -w @kairo/api                 # local /api on :8787 (KAIRO_FAKE_GEMINI=1 to run without a key)
npm run test:e2e:ext                      # extension popup e2e (Edge, emulators)
npm run build -w @kairo/extension         # extension -> extension/dist (load unpacked)
cd desktop && npm run tauri build         # needs Rust + VS Build Tools; real config in web/.env.production.local
cd mobile && flutter test && flutter build apk --debug
cd mobile/android && ./gradlew :app:testDebugUnitTest
```

Regenerate the screenshots (emulators plus local data, nothing live): `npx firebase-tools@14 emulators:exec --only auth,firestore --project demo-kairo "npm run shots -w @kairo/web"`.

The debug APK talks to the emulators at `10.0.2.2`. Real Firebase config (`web/.env.production.local`, `google-services.json`) and every secret are git-ignored; see [docs/10](docs/10-env-and-accounts.md).

## Documents

| # | Document | Contents |
|---|----------|----------|
| 00 | [Repository analysis](docs/00-repository-analysis.md) | What exists on this machine, what is reusable, toolchain gaps |
| 01 | [PRD and feature breakdown](docs/01-prd-features.md) | Goals, users, modules, acceptance workflows |
| 02 | [System architecture](docs/02-architecture.md) | Components, sync, OCR pipeline, notifications, AI layer, API |
| 03 | [Database schema](docs/03-database-schema.md) | Firestore collections, rules, versioning |
| 04 | [Security and privacy](docs/04-security.md) | Threat model and controls |
| 05 | [Tech decisions (ADRs)](docs/05-decisions.md) | Why each dependency was chosen |
| 06 | [Roadmap, risks, open decisions](docs/06-roadmap-risks.md) | Phases, complexity, blockers |
| 07 | [Spark-first vs Blaze](docs/07-spark-first-decision.md) | Quotas, cost analysis, billing risks, migration path |
| 08 | [Implementation report](docs/08-implementation-report.md) | What was built, tests run and their results, known bugs |
| 09 | [Free-platform plan](docs/09-free-platform-plan.md) | Vercel, Render, Supabase, Firebase, GitHub: limits, build order |
| 10 | [Env vars and accounts](docs/10-env-and-accounts.md) | Which variable goes in `.env`, Vercel, Render, GitHub |
| - | [Feature tracker](FEATURE_TRACKER.md) | Status of every feature |

## Layout

```
kairo/
  docs/                 design docs and docs/images (banner, screenshots)
  packages/contracts/   shared TypeScript schemas (zod), recurrence, reminder planner, assistant contract
  api/                  Vercel functions: schedule extraction, vault URLs, assistant, keep-alive cron
  worker/               Render OCR/PDF worker (big files), see render.yaml
  web/                  React + TypeScript (Vite)
  mobile/               Flutter app + Kotlin native reminder engine (Room, AlarmManager, WorkManager)
  extension/            Chrome/Edge MV3 popup (reuses the web data layer)
  desktop/              Tauri 2 app wrapping the web build
  .github/workflows/    CI and tag-triggered release builds
  firebase/             rules, indexes, emulator config (Spark: Auth and Firestore only)
```
