# Kairo

*Kairos (καιρός): the right moment.* A personal operating system for academics, tasks, knowledge, focus and goals, shared across Android, web, a browser extension and a Windows/Linux desktop app.

**Free-tier only:** no Firebase billing (Spark), no paid services. Hosting/backends on Vercel, Render and Supabase free tiers are planned (docs/09).

Kairo is independent of Orbive: its own Firebase project, package id, data and codebase.

**Philosophy:** Capture → Organize → Understand → Schedule → Execute → Track → Improve.

## Status

Phase 0 (architecture) is written, and the **core milestone is built**: accounts, dashboard, tasks with deadlines and recurrence, a native Android reminder engine, academics (semesters, courses, timetable, events), goals and settings, on Android (Flutter + Kotlin) and the web (React). Sync runs through Firestore on the Spark plan; nothing paid is enabled.

What is and is not verified is in [FEATURE_TRACKER.md](FEATURE_TRACKER.md) and [docs/08-implementation-report.md](docs/08-implementation-report.md). Live: web app + API on Vercel, OCR worker on Render, files on Supabase Storage (all free tiers). Release `v0.1.0` (draft) holds Windows/Linux installers, the extension zip and an Android APK. Also built: the Knowledge Vault (web), a Manifest V3 browser extension (popup, tested in Edge) and a Tauri desktop app wrapping the web build (Windows `app.exe` runs; installers come from the release workflow, untested). Firestore rules are deployed to the real Firebase project; real sign-in is not yet tested.

Not built yet: AI, OCR, vault, Gmail, focus/usage tracking, desktop/extension background reminders, voice. Hosting, OCR worker and file storage are planned on free tiers in [docs/09](docs/09-free-platform-plan.md).

### Run it

Prerequisites: Node 20+, JDK 17, Flutter, Android SDK. Nothing needs a real Firebase project for development.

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

The debug APK talks to the emulators at `10.0.2.2`. Cleartext HTTP is allowed in debug builds only. Real Firebase config (`web/.env.production.local`, `google-services.json`) is git-ignored and never committed; development does not need it.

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
| 08 | [Implementation report](docs/08-implementation-report.md) | What was built, tests run and their results, known bugs, not built |
| 09 | [Free-platform plan](docs/09-free-platform-plan.md) | Vercel, Render, Supabase, Firebase, GitHub: limits, one-login design, build order |
| 10 | [Env vars and accounts](docs/10-env-and-accounts.md) | Which variable goes in `.env`, Vercel, Render, GitHub |
| - | [Feature tracker](FEATURE_TRACKER.md) | Status of every feature |

## Layout

```
kairo/
  docs/
  packages/contracts/   shared TypeScript schemas (zod) + generated JSON Schema
  api/                  Vercel serverless functions (/api): token verification, schedule extraction
  worker/               Render OCR/PDF worker (big files), see render.yaml
  web/                  React + TypeScript (Vite)
  mobile/               Flutter app + Kotlin native reminder engine (Room, AlarmManager, WorkManager)
  extension/            Chrome/Edge MV3 popup (reuses web data layer)
  desktop/              Tauri 2 app wrapping the web build
  .github/workflows/    CI and tag-triggered release builds
  firebase/             rules, indexes, emulator config (Spark: Auth, Firestore, Hosting, FCM only)
```
