<p align="center"><img src="docs/images/banner.svg" alt="Kairo: the right moment, every day" width="100%"></p>

<p align="center">
  <a href="https://kairo-pi-sepia.vercel.app"><img alt="Open the web app" src="https://img.shields.io/badge/Open-web%20app-FF7A45?style=for-the-badge&logo=vercel&logoColor=white"></a>
  <a href="https://github.com/Jaswanth-Kumar-2007/Kairo/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Jaswanth-Kumar-2007/Kairo?style=for-the-badge&color=15161A&label=release"></a>
  <a href="https://github.com/Jaswanth-Kumar-2007/Kairo/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/Jaswanth-Kumar-2007/Kairo/ci.yml?style=for-the-badge&label=CI"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-2ea043?style=for-the-badge"></a>
</p>

<p align="center"><i>Kairos (καιρός): the right moment.</i><br>A personal operating system for academics, tasks, knowledge, focus and goals, shared across the web, Android, Windows, Linux and a browser extension.</p>

**Philosophy:** Capture → Organize → Understand → Schedule → Execute → Track → Improve.
**Free-tier only:** Firebase Spark, Vercel Hobby, Render free and Supabase free. `npm run guard:spark` fails the build if a paid Firebase feature sneaks in. Kairo is independent of Orbive: its own Firebase project, package id, data and code.

| | |
|---|---|
| [Tech stack](#tech-stack) · [Architecture](#architecture) | what it is built with and how the parts connect |
| [Install and test](#install-and-test) | which file to download and how to install it |
| [Features in detail](#features-in-detail) | what each part does |
| [Feature status](#every-feature-and-how-far-it-really-is) | verified, tested or only built |
| [Develop](#develop) | run, test and build from source |
| [Documents](#documents) | design docs, security, decisions |

## Tech stack

<p align="center">
  <img alt="React, TypeScript, Vite, Flutter, Dart, Kotlin, Rust, Tauri, Node.js, Firebase, Supabase, Vercel, Playwright, Docker, GitHub Actions" src="https://skillicons.dev/icons?i=react,ts,vite,flutter,dart,kotlin,rust,tauri,nodejs,firebase,supabase,vercel,playwright,docker,githubactions&perline=8">
</p>

| Layer | Built with | Why |
|---|---|---|
| **Web** | React 18 · TypeScript · Vite · plain CSS (light and dark) · Playwright | One UI reused by the website, the desktop app and the extension popup |
| **Shared logic** | `packages/contracts`: TypeScript + zod (recurrence, reminder planner, semesters, grade scales, assistant contract), golden-tested and ported to Kotlin and Dart | The same rules on every client |
| **Android** | Flutter (Dart) screens · Kotlin engine: Room, AlarmManager exact alarms, WorkManager, foreground focus-guard service, usage stats · FCM push | Reminders must fire with the app closed |
| **Desktop** | Tauri 2 (Rust) around the web build · tray and mascot windows · WebView2 (Windows) and WebKitGTK (Linux) · NSIS, MSI and deb installers | 2 to 5 MB installers |
| **Extension** | Edge, Chrome, Brave and Firefox, Manifest V3 · popup plus background service worker (alarms, notifications, context menu) | Quick capture while browsing |
| **Accounts and data** | Firebase Auth and Firestore on Spark · rules tested on the emulator (27 tests) · offline cache | One account, same data everywhere |
| **Files** | Supabase Storage (private bucket) and Backblaze B2 as a second provider, signed URLs minted by the API | Vault files without a paid Firebase plan. With both set, the faster one goes first and the other is the fallback (`STORAGE_PRIMARY=auto`); B2 needs a CORS rule on the bucket for browser uploads |
| **API** | Vercel serverless functions (TypeScript): assistant, schedule extraction, model list and key test, Gmail finder, vault URLs, push, keep-alive cron | Keys stay on the server |
| **OCR worker** | Node on Render free tier | Large PDFs and images |
| **AI** | Gemini by default, or your own OpenAI, Anthropic, Gemini or NVIDIA key and model (sent per request, never stored); the shared Gemini key is the fallback | Your key first |
| **Push** | Firebase Cloud Messaging for Android and the browser | Reach your other devices |
| **Quality and hosting** | GitHub Actions (tests, typecheck, rules, builds, tagged release) · Docker for the Linux build · Vercel Hobby | Free tiers only |

## Architecture

```mermaid
flowchart LR
  subgraph Clients
    WEB["Website<br/>React + Vite"]
    AND["Android<br/>Flutter + Kotlin engine"]
    DESK["Desktop<br/>Tauri 2 (Windows, Linux)"]
    EXT["Extension<br/>Edge, Chrome, Brave, Firefox (MV3)"]
  end
  subgraph Shared["Shared logic"]
    CON["packages/contracts<br/>zod schemas, recurrence,<br/>reminders, semesters, grades"]
  end
  subgraph Free["Free-tier backend"]
    FA["Firebase Auth"]
    FS[("Firestore<br/>tasks, semesters, goals,<br/>grades, devices")]
    FCM["Firebase Cloud Messaging"]
    API["Vercel /api<br/>serverless functions"]
    WK["Render worker<br/>OCR + large PDFs"]
    SB[("Supabase Storage<br/>private vault bucket")]
  end
  subgraph AI["AI providers"]
    GEM["Shared Gemini key<br/>(fallback)"]
    OWN["Your own key:<br/>OpenAI, Anthropic,<br/>Gemini, NVIDIA"]
  end
  GM["Gmail (read-only, one time)"]

  WEB & DESK & EXT -- "same web data layer" --> FA
  AND --> FA
  WEB & AND & DESK & EXT -- "realtime + offline cache" --> FS
  CON -. "same rules" .-> WEB & AND & EXT
  WEB & AND & DESK & EXT -- "assistant, import, vault URLs" --> API
  API -- "verify ID token" --> FA
  API --> WK
  API -- "signed URLs" --> SB
  API -- "your key first" --> OWN
  API -- "fallback" --> GEM
  API -- "code exchange, metadata only" --> GM
  API -- "send push" --> FCM
  FCM --> AND
  FCM --> WEB
```

Reading it: every client signs in with Firebase Auth and reads and writes its own Firestore data directly (the rules allow only the owner). Anything that needs a secret, a heavy job or another provider goes through the Vercel API, which checks the caller's ID token first. Files never touch Firestore: the API hands out short-lived signed links to a private Supabase bucket. On Android, reminders are planned on the phone from the shared rules, so they fire with no server.

## Quick start

Run the whole product on your own computer in about five minutes. No Firebase account, API key or payment is needed: development uses the Firebase emulators and a fake AI.

**Prerequisites**

| Tool | Version | Why | Install |
|---|---|---|---|
| Git | any | clone the repository | `winget install Git.Git` · `brew install git` · `sudo apt install git` |
| Node.js | **24** | web, API, tests | `winget install OpenJS.NodeJS` · `brew install node@24` · [nodejs.org](https://nodejs.org) |
| Java (JDK) | **17** | the Firebase emulators | `winget install EclipseAdoptium.Temurin.17.JDK` · `brew install openjdk@17` · `sudo apt install openjdk-17-jre` |

Only for the other apps: Flutter 3.41 and the Android SDK (phone app), Rust and the Visual Studio Build Tools (desktop app). See [Develop](#develop).

**Run it** (three terminals, from the repository folder)

```bash
git clone https://github.com/Jaswanth-Kumar-2007/Kairo.git
cd Kairo
npm install

# terminal 1: local Firebase (Auth + Firestore)
npm run emulators

# terminal 2: the API on http://localhost:8787, with a fake AI so no key is needed
KAIRO_FAKE_GEMINI=1 KAIRO_FAKE_SUPABASE=1 npm run dev -w @kairo/api     # Windows PowerShell: $env:KAIRO_FAKE_GEMINI=1; $env:KAIRO_FAKE_SUPABASE=1; npm run dev -w @kairo/api

# terminal 3: the website on http://localhost:5173
npm run web:dev
```

Open http://localhost:5173, choose **New here? Create an account**, and use any email and password (the emulator keeps them on your machine). Check that everything is healthy with `curl http://localhost:8787/api/health`, and run the tests with `npm test`.

To try the finished product instead, open the live site and sign in with the [test account](#test-account).

## Usage

The rules that keep every app consistent (grades, dates, recurrence, reminders, backups, the calendar) live in one TypeScript package, `packages/contracts`, and you can call them directly. This file, [examples/usage.ts](examples/usage.ts), runs as it is:

```ts
// npx tsx examples/usage.ts      (after npm install)
import { gpa, parseBackup, startOfDay, addDays } from '@kairo/contracts';

// 1. Credit-weighted GPA on a 10-point scale
const result = gpa([
  { credits: 4, points: 8, scaleMax: 10 },
  { credits: 3, points: 9, scaleMax: 10 },
]);
console.log(`GPA ${result.gpa} over ${result.credits} credits`);       // GPA 8.43 over 7 credits

// 2. Time-zone-safe dates: the start of tomorrow in India, wherever your computer is
const tomorrow = addDays(startOfDay(Date.now(), 'Asia/Kolkata'), 1, 'Asia/Kolkata');
console.log('Tomorrow starts at', new Date(tomorrow).toISOString());

// 3. A file that is not a Kairo backup is refused with a reason
const check = parseBackup('{"hello": 1}');
console.log(check.ok ? 'valid backup' : `refused: ${check.fatal}`);    // refused: This is not a Kairo backup file.
```

Using the app is covered in the **Info** page inside it (a guide for every page) and in [Features in detail](#features-in-detail).

## Configuration

Local development needs **no** configuration: `web/.env.development` already points the website at the emulators. For a real deployment, copy `.env.example` to `.env` (git-ignored) and set these. The full table, with where each value goes (Vercel, Render, GitHub), is in [docs/10](docs/10-env-and-accounts.md).

| Variable | Secret? | Needed for | Notes |
|---|---|---|---|
| `FIREBASE_PROJECT_ID` | no | API and worker verify sign-in tokens | your Firebase project id |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` | no (public web identifiers) | website, desktop, extension builds | from Firebase → Project settings → Web app |
| `VITE_USE_EMULATORS` | no | local development | `true` in `web/.env.development`; leave unset in production |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | **yes** / no | built-in AI backup | optional if every user adds their own key in Settings |
| `SUPABASE_URL`, `SUPABASE_BUCKET`, `SUPABASE_SECRET_KEY` | url/bucket no, key **yes** | Vault file uploads | private bucket, signed links |
| `VITE_API_BASE` | no | desktop and extension builds | the deployed API address; empty for the website |
| `VITE_OCR_WORKER_URL` | no | files over 3 MB | the Render worker address (optional) |
| `CRON_SECRET` | **yes** | keep-alive job | 16+ characters, set on Vercel |
| `KAIRO_FAKE_GEMINI`, `KAIRO_FAKE_SUPABASE` | no | local API without keys | set to `1` |
| `VAULT_QUOTA_BYTES` | no | per-user file limit | optional, default 50 MB |

Secrets (`GEMINI_API_KEY`, `SUPABASE_SECRET_KEY`, `CRON_SECRET`, service-account and OAuth client files) never go in the repository, and the AI keys users type in the apps stay on their own device. Settings inside the app: time zone, theme, reminder defaults and quiet hours, your AI providers, and (desktop) the mascot and start-with-computer switches.

## Contributing

Bug reports, fixes and ideas are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first: it covers setup, the checks to run before a pull request, and the project's rules (free tiers only, no secrets, tests for every change).

## Install and test

Get the files from the [latest release](https://github.com/Jaswanth-Kumar-2007/Kairo/releases/latest) (built by GitHub Actions when a `v*` tag is pushed). Every app signs in to the **same account**: create one on the first screen. Follow the steps in this order.

| # | I want to... | Download | Size |
|---|---|---|---|
| 1 | Try it with nothing to install | [kairo-pi-sepia.vercel.app](https://kairo-pi-sepia.vercel.app) | - |
| 2 | Use it on my Android phone | `Kairo-Android.apk` | ~59 MB |
| 3 | Use it on Windows | `Kairo_4.4.0_x64-setup.exe` (or the `.msi` for managed installs) | ~2.4 MB |
| 4 | Use it on Ubuntu or Debian | `Kairo_4.4.0_amd64.deb` (or the `.AppImage`) | ~5 MB |
| 5 | Add tasks while browsing in Edge, Chrome, Brave or Firefox | `kairo-extension.zip` | ~0.3 MB |

> Builds are unsigned previews. Windows SmartScreen says *Windows protected your PC*: click **More info → Run anyway**. Android Play Protect may say the app is unrecognised (it uses a debug key): choose **Install anyway**.

### Test account

To try Kairo without signing up, use this shared demo account on any app (website, Android, Windows, Linux, extension):

| | |
|---|---|
| Email | `kairo.tester@example.com` |
| Password | `Kairo-test-c831f426e5` |

It is public, so anyone can read and change what is in it: do not store anything personal there. Create your own account on the sign-in screen for real use.

### 1. Website
Open **https://kairo-pi-sepia.vercel.app** in Chrome, Edge or Firefox and sign in. Anything you create here appears in every other app.

### 2. Android phone (`Kairo-Android.apk`)
The only client that rings reminders when it is closed (system alarms). It also has the focus guard, screen time, voice input and push.
1. Copy the APK to the phone (USB, a cloud drive, or `adb install -r Kairo-Android.apk`).
2. Open it and allow installs from that app once.
3. Open **Kairo**: the ring-and-dot animation plays, then sign-in.
4. Allow, and why: **Notifications** (reminders, push), **Alarms & reminders** (exact times), **Microphone** (voice typing). Optional: **Usage access** (screen time, focus guard), **Do not disturb access** (silence during Focus), battery **Unrestricted**, and *Autostart* on vivo, Xiaomi and Oppo phones.
5. To update, install the newer APK over the old one; your data lives in your account.

### 3. Windows (`Kairo_4.4.0_x64-setup.exe`)
The desktop app with the mascot companion (reminder bubbles, focus timer, tray icon), the full planner, grades and assistant, and the private app-time log. Windows 10 or 11, 64-bit (WebView2 is installed automatically if missing).
1. Double-click the file, then **More info → Run anyway** if SmartScreen appears.
2. Choose *Install for the current user* (no administrator needed) and finish.
3. Start **Kairo** from the Start menu and sign in.
4. Remove it in *Settings → Apps → Installed apps → Kairo*.

Silent install of the `.msi`: `msiexec /i Kairo_4.4.0_x64_en-US.msi /qn`

### 4. Linux (`Kairo_4.4.0_amd64.deb`)
Ubuntu 22.04 and 24.04 (and other Debian-based systems with WebKitGTK 4.1). Built on 22.04 in Docker; the same `.deb` was installed on a clean 22.04 and a clean 24.04 and started under a virtual X display (no missing libraries, main window opens). Not used on a real Linux desktop. On Wayland the app runs through XWayland when it is available (Wayland itself does not let an app place a window or keep it on top, so the mascot cannot work there), and it selects WebKitGTK's safe renderer so the window is not blank on some graphics drivers. The mascot is kept on top and on every workspace. Program-time tracking on Wayland is not claimed.
```bash
sudo apt install ./Kairo_4.4.0_amd64.deb     # pulls WebKitGTK and other libraries
kairo                                          # or open Kairo from the applications menu
sudo apt remove kairo                          # uninstall
```
Or make it executable and run the AppImage: `chmod +x Kairo_4.4.0_amd64.AppImage && ./Kairo_4.4.0_amd64.AppImage`.

### 5. Browser extension (`kairo-extension.zip`)
A toolbar popup with today's tasks, quick add, focus mode, a reminder badge, nudges on sites you choose, and a right-click **Add to Kairo** for selected text. Works while the browser is running.
1. Unzip into a folder you will keep.
2. Edge: `edge://extensions`; Chrome: `chrome://extensions`; Brave: `brave://extensions`. Turn on **Developer mode**, click **Load unpacked**, pick the folder.
   Firefox (128 or newer): open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and pick `manifest.json` inside the unzipped folder. A permanent Firefox install needs Mozilla's signature, which this project does not have yet, so Firefox loads it until the browser is closed.
3. Pin **Kairo** from the puzzle icon and sign in. After an update, press *Reload* on that page.

### Google Play bundle

Use the Firebase configuration for the Android app and the existing Play upload key for this application ID. In `mobile/android/key.properties`, set `storeFile` (absolute or relative to `mobile/android`), `storePassword`, `keyAlias`, and `keyPassword`. Keep the key and properties untracked. Set `KAIRO_PLAY_STORE_BUILD=true` for the build and run `flutter build appbundle --release` from `mobile`. The regular GitHub APK build keeps its current signing configuration.

### Build the installers yourself
```bash
npm ci
npm run build -w @kairo/extension                 # extension/dist  (zip it)
cd desktop && npx tauri build                      # Windows .exe/.msi (or Linux .deb/.AppImage on Linux)
cd mobile && flutter build apk --release           # Android APK
docker build --secret id=webenv,src=web/.env.production.local \
  -f docker/linux-test.Dockerfile -t kairo-linux-test .   # Linux .deb in Docker, then smoke-tested
```
To publish a release: `git tag v4.4.0 && git push origin v4.4.0`. The *Release* workflow builds everything and publishes the release page. Optional secret `GOOGLE_SERVICES_JSON` adds push to the CI-built APK.

**The logo** is a black disc with an orange ring and a white dot that circles it. It is the app icon on every platform and the favicon, and it animates on the sign-in screen (left panel on web and desktop), the loading screen and Android's opening screen. It stands still if the device asks for reduced motion.

<p align="center"><img src="docs/images/android-splash.png" alt="Android opening animation" width="200"> &nbsp; <img src="docs/images/android-login.png" alt="Android sign-in" width="200"></p>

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

![All 21 mascot states in both styles, plus the idle expressions: sunglasses, thought bubble, sparkles and blush](docs/images/mascot-states.png)

![Focus page in the desktop app](docs/images/desktop-focus.png)

## Features in detail

**Capture.** Add a task in one line from the dashboard, from the browser extension, from a right-click on selected text, by voice (web dictation, Android microphone), by photo or PDF import, or by asking the assistant. Tasks have a due date and time, priority, category, tags, estimate, repeat rule (daily, weekly, monthly, custom), and links to a course or goal. Completing a repeating task creates the next one.

**Knowledge Vault.** Three kinds of entry, all with tags and a course link, searchable and filterable (All, Notes, Links, Files):
- **Notes** open on a **full page** (web) or full screen (Android) with a formatting bar: bold, italic, code, three heading sizes, bulleted and numbered lists, to-do checklists, quotes and links, plus an Edit / Split / Preview switch on the web and a Preview button on Android. Notes are stored as Markdown, so they look the same on every app. Ctrl+S saves.
- **Links** save any web page or **YouTube video** (YouTube links are tagged `youtube` and labelled *Video*); tap to open. The browser extension adds the page you are on with one click.
- **Files** (PNG, JPEG, WebP, PDF, text) are kept in a private bucket and opened through short-lived signed links, with a **live percentage bar while uploading**. Deleting your account removes the files too.

**Academics.** Create semesters with start and end dates (overlaps are refused), add courses and a weekly timetable, exams and events. The planner shows the active semester; past semesters are labelled *Ended* and stop generating class reminders. Import a timetable from a photo, PDF or pasted text, review the rows, and save them all at once. Weekly class reminders are planned for you and re-tidied when the semester changes.

**Reminders.** On Android they are exact system alarms that survive a restart and keep working when the app is closed. The extension shows notifications while the browser runs; the desktop mascot shows reminder bubbles; the browser can receive push after you allow it in Settings.

**Goals.** Goals with progress, linked tasks and courses, and a dashboard summary.

**Grades.** Per-course grades with credits, semester GPA and CGPA, on the IIT Bhilai scale (A+ 10, A 10, A- 9, B 8, B- 7, C 6, C- 5, D 4, F 0).

**Focus.** A timer with sessions, a desktop mascot companion that reacts to focus and reminders, and on Android a focus guard that nudges or blocks apps you list while a session runs, plus screen time and an app-time log. Kairo never records keystrokes, screenshots, passwords or window titles.

**Assistant (the central AI brain).** Ask in plain language; it sees your tasks, semesters and goals and proposes changes (new tasks, reminders, edits). By default every proposal waits for your Confirm; the *make changes without asking* switch applies them at once. Modes include chat, schedule import and email. Choose your own provider and model in Settings, press *Test key* to check the key and *Load my models* to list what it can use; if your key fails the shared Gemini key takes over.

**Gmail to-do finder.** Sign in with Google in a popup, Kairo reads the sender, subject and a short snippet of recent inbox mail once, discards the token, and the assistant proposes tasks you confirm. Needs the Gmail API enabled and your account added as a test user (see the Gmail section below).

**One account everywhere.** The same data on the website, Android, desktop and extension. *Settings → Your devices* lists every app signed in to the account, with a green dot and **Online** for the ones that are open right now (each open app checks in every minute) and the last-seen time for the rest.

**Sign-in.** Every password box has a **Show / Hide** button (web, desktop, extension and Android). The **desktop app always opens on the sign-in / create-account screen**; tick *Keep me signed in on this computer* to skip it next time.

**Recent activity** is no longer on the home screen. It lives in *Settings → Recent activity* with a **Clear activity** button.

**Loading and uploads.** Spinners show while signing in or saving, and file uploads show a progress bar with the percentage.

**Mascot.** Besides its moods (focused, upcoming, overdue, break, celebrating, sleeping…), Kai now plays a random flourish every few seconds when nothing needs you: hop, spin, wiggle, stretch, wink, wave and look around, and it hearts back when you click it. *Settings → Animation* turns them to calm (fewer) or off.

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
| Knowledge Vault: rich notes (full-page editor), links and YouTube videos, files with upload percentage, tags, course link, search | Tested (web e2e: note editor, link, filters, progress bar code) | Built, installed on a phone; notes and link screens not yet exercised by hand | Files in a private Supabase bucket via signed URLs, 12 MB per file, 50 MB per user |
| Offline create, sync on reconnect | Tested | Planned | Firestore offline cache |

### Academics
| Feature | Web | Android | Notes |
|---|---|---|---|
| Semesters, courses, weekly timetable, exams and events, overlap guard | Tested | Built | |
| **Schedule import**: photo, PDF or pasted text → review → one atomic save | Tested (fake Gemini) and tried on real Gemini | Verified (emulator, pasted text, local API with fake Gemini) | 5/5 rows on pasted text, 8/8 on a drawn grid. Not yet tried on messy, handwritten or scanned timetables. Big files go to the Render worker |
| **Calendar** (website only): month, week and day views; a class repeats on its weekday for every week of its semester and stops after it; exams, quizzes, assignments, events, holidays, task deadlines and goal dates; filters; a "plan for the day" list | Tested (unit and Playwright) | not planned | Set the semester dates and add the weekly classes in Planner; the Calendar fills itself |
| **Home summary box**: today's tasks, goals with pace (ahead, on track, behind, with the numbers), yesterday, and a 3-4 line summary; built on your device, nothing is sent to an AI | Tested (unit and Playwright) | not yet | Distraction = focus blocks stopped early; nothing else is recorded |
| **Several AI providers** (Settings → AI providers): the first that works answers, the next is tried if it fails; mail only goes to providers you allow for private data | Tested (API and Playwright) | single key | Keys stay on each device |
| **Info** page: a guide for every page, About, star the repository | Tested | not yet | |
| **This week** (dashboard): tasks done, focus time per course, deadlines, and recommendations that each show the numbers behind them | Tested (unit); card Built | not yet | No score. Rules only: exam soon with little focus, overdue tasks, deadlines with no focus |
| **Export and restore** (Settings → Your data): one JSON file; restore checks every entry, skips bad ones with the reason, and only adds what is missing | Tested (unit and Playwright) | not yet | Vault files and reminders are not inside the file |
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
| **Screen time** (Android): which apps you used today | n/a | **Verified (emulator)**: Chrome listed with its minutes | Read on demand from Android's usage stats, uploaded only if you switch "Share with my other Kairo apps" on (4.0.0): app names and seconds, nothing else |
| Focus history and summary (today, 7 days, share of sessions finished) | Tested (browser e2e) | Verified (emulator, live Firestore) | Minutes are real elapsed time. Synced through `focusSessions` |

### Browser extension: background reminders and focus nudges
| Feature | Status | Notes |
|---|---|---|
| Toolbar badge with the number of reminders that need you (red if something is overdue), even with the popup closed | **Tested** (Edge, emulators) | A once-a-minute alarm re-evaluates data stored on the computer, so it works offline |
| One notification per reminder, with Snooze and Dismiss; none during quiet hours or focus | **Tested** | Same rules as the desktop mascot (shared code) |
| Schedule refreshed from Firestore by the worker every 30 minutes (and whenever the popup is open) | **Tested**: a task written to Firestore with the popup closed appeared on the badge | About 5 small reads per refresh, far under the Spark quota |
| Focus mode (25 min) with minutes left on the badge; finished blocks are saved the next time the popup opens | **Tested** | Saved as source `web` (the extension has no source of its own yet) |
| **Focus nudges**: while focusing, a card on sites you add (YouTube, Netflix, Instagram…) shows your goal, with "Back to work" and "5 more minutes" | **Tested** with a pretend site; the browser asks you to allow each site | Reads nothing from pages: no history, titles or screenshots. Not tried on the real YouTube/Netflix/Instagram, and the permission prompt itself was not clicked (Playwright cannot) |
| **Bookmarks**: *Save* the current tab (a website or a YouTube video) to the Vault as a link, and the five latest saved links are listed in the popup | **Built**, type-checked; not yet clicked in a real browser | Uses the new `activeTab` permission (no extra warning) |
| Extension works while the browser is closed | **No**: browsers do not run extensions then | |

### Desktop companion (Windows)
| Feature | Status | Notes |
|---|---|---|
| **Kai**, built from the Kairo ring icon with eyes and expressions: an animated SVG with 21 states plus idle expressions (sunglasses, a thought bubble, sparkles, a blush). Click Kai while it sleeps and it wakes up and stays awake for ten minutes; it makes a surprised face while you carry it, and clicking it a few times gets hearts (many times, dizziness). Four follow the program in front (laughing at a video, chilling to music, reading, working on the laptop; the Windows app reads only the program name, never titles or pages). Two follow the site open in your browser through the extension: **angry** ("focus on your goal") when a focus session is running and you open a social or video site you chose, and a **reading nudge** when you scroll social media outside focus. The extension sends the desktop app only a site *kind* and a focus flag over a local-only connection (127.0.0.1), never an address or title: idle, focused, working, upcoming reminder, overdue, class, break, completed, celebrating, offline, sleeping. The dot on the ring counts your focus block, and Kai rolls when walking | **Verified** in `app.exe` (states seen: reminder, celebrating, focused; all eleven seen in the gallery page) | Motion is CSS only. Settings → Animation: full, calm or off; the system "reduce motion" setting is respected |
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
| **Private app-time log** (off until you switch it on): program name plus seconds per day, on this computer; since 4.0.0 uploaded only if you also switch on sharing on the Focus page | **Verified** (programs recorded; "Delete this log" button) | Idle over 2 minutes is not counted. No titles, no URLs, never uploaded. Shown on the Focus page of the desktop app |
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
| **Release `v4.4.0`** | Windows `.exe` and `.msi`, Linux `.deb`, `.AppImage` and `.rpm`, the Android APK and the extension zip, built and published by the Release workflow when the tag is pushed | The 2.0.0 release was published this way and its files listed |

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
Decided and explained in [document 11](docs/11-audit-and-roadmap.md). Next in line: syllabus coverage (units and topics per course), links between notes, tasks and goals, and proposed study blocks. Not started, in no particular order: a morning digest, calendar (ICS) export and import, share a read-only timetable link, widgets, Gmail on Android, sync the chosen AI provider and model (not the key) across devices, push to the desktop app through a native notification, a Content-Security-Policy for the website, Google verification so other people can use the Gmail feature, repeat-course rules in the CGPA, installers that are signed.

## How the keep-alive works

Supabase pauses a free project after 7 idle days. `vercel.json` registers a cron (`0 6 */3 * *`) that calls `GET /api/cron/keepalive`. Vercel adds `Authorization: Bearer $CRON_SECRET`, the endpoint refuses anything else, and it makes one authenticated read of the storage bucket (a query on the project database, which counts as activity). If Supabase fails, the function returns 502 so the miss shows in Vercel's cron log. To check it: Vercel dashboard → project → Settings → Cron Jobs.

## Develop

Prerequisites: Node 24, JDK 17, Flutter 3.41.9 and the Android SDK (for the phone app), Rust and the Visual Studio Build Tools (for the desktop app). Development needs no real Firebase project: everything runs against the emulators.

```bash
npm install

# run
npm run emulators                         # Firebase Auth + Firestore emulators
npm run web:dev                           # web app on http://localhost:5173
npm run dev -w @kairo/api                 # local /api on :8787 (KAIRO_FAKE_GEMINI=1 runs without a key)

# test
npm test                                  # shared-logic unit tests
npm run test:rules                        # Firestore rules (emulator; firebase-tools@14 on Java 17)
npm run test:e2e -w @kairo/web            # Playwright against the emulators
npm run test:e2e:ext                      # extension popup e2e
cd mobile && flutter test
cd mobile/android && ./gradlew :app:testDebugUnitTest

# build
npm run build -w @kairo/extension         # extension/dist, load unpacked
cd desktop && npx tauri build             # real config from web/.env.production.local
cd mobile && flutter build apk --debug    # talks to the emulators at 10.0.2.2
```

Regenerate the screenshots (emulators and local data only): `npx firebase-tools@14 emulators:exec --only auth,firestore --project demo-kairo "npm run shots -w @kairo/web"`.
Real Firebase config (`web/.env.production.local`, `google-services.json`) and every secret are git-ignored; see [docs/10](docs/10-env-and-accounts.md).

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
| 11 | [Audit, decisions and roadmap](docs/11-audit-and-roadmap.md) | Feature inventory, what was decided against and why, security findings, release readiness |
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

## License

[MIT](LICENSE) © 2026 Jaswanth Kumar
