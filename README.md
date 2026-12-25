# Kairo

*Kairos (καιρός): the right moment.* A personal operating system for academics, tasks, knowledge, focus and goals, shared across Android, web, a browser extension and a Linux desktop companion.

**Spark-first:** no Firebase billing. Cloudflare Worker replaces Cloud Functions; blobs sit behind a `BlobStore` adapter.

Kairo is independent of Orbive: its own Firebase project, package id, data and codebase.

**Philosophy:** Capture → Organize → Understand → Schedule → Execute → Track → Improve.

## Status

Phase 0 (architecture) is written, and the **core milestone is built**: accounts, dashboard, tasks with deadlines and recurrence, a native Android reminder engine, academics (semesters, courses, timetable, events), goals and settings, on Android (Flutter + Kotlin) and the web (React). Sync runs through Firestore on the Spark plan; nothing paid is enabled.

What is and is not verified is in [FEATURE_TRACKER.md](FEATURE_TRACKER.md) and [docs/08-implementation-report.md](docs/08-implementation-report.md). Not built yet: AI, OCR, vault, Gmail, extension, focus/usage tracking, Linux companion, voice.

### Run it

Prerequisites: Node 20+, JDK 17, Flutter, Android SDK. Nothing needs a real Firebase project for development.

```
npm install
npm test                                  # contracts unit tests
npm run test:rules                        # Firestore rules (emulator, needs firebase-tools@14 on Java 17)
npm run emulators                         # Auth + Firestore emulators
npm run web:dev                           # web app on http://localhost:5173 (talks to the emulators)
cd web && npm run test:e2e                # Playwright (Edge) against the emulators
cd mobile && flutter test && flutter build apk --debug
cd mobile/android && ./gradlew :app:testDebugUnitTest
```

The debug APK talks to the emulators at `10.0.2.2`. Cleartext HTTP is allowed in debug builds only. Real Firebase config (`web/.env`, `google-services.json`) is not committed and is not needed until a real project exists.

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
| - | [Feature tracker](FEATURE_TRACKER.md) | Status of every feature |

## Layout

```
kairo/
  docs/
  packages/contracts/   shared TypeScript schemas (zod) + generated JSON Schema
  backend/              (not created yet) Cloudflare Worker + D1, when the first feature needs it
  web/                  React + TypeScript (Vite)
  mobile/               Flutter app + Kotlin native reminder engine (Room, AlarmManager, WorkManager)
  extension/            (later) Chrome/Edge MV3
  desktop/              (later) Tauri
  firebase/             rules, indexes, emulator config (Spark: Auth, Firestore, Hosting, FCM only)
```
