# Feature tracker

Statuses: Not Started · In Progress · Implemented (code exists, compiles) · Tested (automated tests pass) · Verified (exercised end to end on the real target) · Blocked

"Verified (emulator)" means it was run on a Google Play Android 16 emulator (API 36.1) against the local Firebase emulators. **No physical Android device has been used yet**, so OEM battery managers, real Doze and vendor notification behaviour are unverified.

Last updated: 2026-12-25. Test evidence lives in `docs/08-implementation-report.md`.

## Foundation

| Feature | Status | Notes |
|---|---|---|
| Monorepo (contracts, web, firebase, mobile) | Implemented | `mobile/` is the Flutter app |
| Shared contracts (zod schemas, recurrence, reminder planner, class-fire) | Tested | 16 unit tests |
| Cross-platform golden fixtures (TS → Kotlin, Dart) | Tested | 420 recurrence steps + 240 class-fire cases match in Kotlin and Dart |
| Firestore rules (deny-by-default, validators, tombstones) | Tested | 16 emulator tests |
| Firestore indexes | Implemented | Single-field only so far; no composite index needed yet |
| Firebase emulators (Auth, Firestore) | Tested | Needs `firebase-tools@14` (Java 17); v15 wants Java 21, which is not installed |
| Hosting config + security headers | Implemented | Not deployed: no real Firebase project exists yet |
| Real Firebase project (Spark) | Blocked | Needs the user to create it and supply web/Android config (`.env`, `google-services.json`). Nothing paid |
| Spark guard script | Tested | Fails if functions/storage/extensions appear in `firebase.json` |
| Cloudflare Worker + D1 | Not Started | Deliberately deferred: no core feature needs it. First user is Gemini/Gmail/push |
| `ApiClient`/`BlobStore`/`PushSender` seams | Implemented | Interfaces only, no consumers yet |
| CI | Not Started | |
| Firestore read/write budget guard | Not Started | Mitigated by windowed reminder listener and capped activity feed |

## Core milestone

| Feature | Web | Android | Notes |
|---|---|---|---|
| Register / sign in / sign out | Tested (e2e) | Verified (emulator): sign-in | Android register screen, password reset not exercised |
| Dashboard | Tested (e2e) | Verified (emulator) | Today, up next, reminders, pending, stats, quick add, activity |
| Tasks: create, complete | Tested (e2e) | Verified (emulator) | |
| Tasks: edit, delete, filters, search, sort | Tested (e2e) | Implemented | Android UI compiled, not exercised on device |
| Tasks: recurring | Tested (e2e) | Implemented | Next-occurrence logic is golden-tested in all three languages; Android UI path not exercised |
| Academics: semesters, courses, timetable, events, overlap guard | Tested (e2e) | Implemented | Android UI compiled, not exercised on device |
| Goals: create, edit, link tasks, derived progress | Tested (e2e) | Implemented | Android UI compiled, not exercised on device |
| Settings: profile, theme, timezone, notification prefs | Tested (e2e) | Verified (emulator): timezone seeding, default reminders, save | Quiet hours UI not exercised |
| Account deletion | Tested (e2e) | Implemented | Android path not exercised |
| Sync Android ↔ web | n/a | Verified (emulator) | Task created on web appears on Android and the reverse; completion made from a notification shows on web |
| Offline create, sync on reconnect | Tested (e2e) | Not exercised | |
| Light/dark theme | Tested | Implemented | Dark mode not visually checked on Android |

## Native reminder engine (Android)

| Behaviour | Status | Evidence |
|---|---|---|
| Reminder delivered with app process dead (exact alarm) | Verified (emulator) | 21 ms and 686 ms after due time, app in RESTRICTED standby bucket |
| Reminder delivered with app process dead (no exact-alarm permission) | Verified (emulator) | Fires, but up to 3.5 min late. Expected platform behaviour; Settings warns about it |
| Notification actions: Complete | Verified (emulator) | App dead; task completed in Firestore, reminder cancelled, alarm removed, dashboard shows it |
| Notification actions: Snooze | Verified (emulator) | App dead; re-fired 0.7 s after the snooze time |
| Notification actions: Tomorrow (reschedule) | Verified (emulator) | New alarm armed for +24 h, Firestore reminder updated |
| Boot recovery | Verified (emulator) | Real reboot; both alarms re-armed without opening the app, including the exact snoozed time |
| Delivery after reboot | Verified (emulator) | Delivered and recorded. See the standby-bucket caveat in the report |
| App restart / process kill | Verified (emulator) | State persists; alarms survive `am kill` |
| Delivery record in Firestore (`deliveries`) | Verified (emulator) | `delivered`, `snoozed`, `completed` observed |
| Duplicate prevention | Tested (partial) | One alarm per reminder observed after boot, snooze and relaunch. Two-device case not tested |
| Tap-to-open and acknowledge | Implemented | Not exercised |
| Quiet hours (silent channel) | Tested (unit) | Wrap-around logic unit-tested; not heard/seen on device |
| Weekly class reminders (auto-advance) | Tested (unit) | 240 golden cases; no real class-time delivery run |
| Cancel from another device while this one is closed | Implemented | Web side tested (reminders cancelled in the same batch); Android reacting while closed not exercised |
| Doze, OEM battery managers, physical device | Not Started | Needs a physical phone |
| FCM push to wake a closed device | Not Started | Not needed for the milestone; Spark-first design uses the reconcile worker instead |

## Later modules (not started, no UI)

| Module | Status | Notes |
|---|---|---|
| Timetable extraction (client OCR + Worker → Gemini) | Not Started | Needs sample files |
| Knowledge Vault | Not Started | |
| Android usage stats, browser extension, focus mode | Not Started | |
| Gmail integration (Worker OAuth, tokens in D1) | Not Started | 7-day token expiry in test mode |
| AI assistant (Worker, free-tier Gemini) | Not Started | |
| Linux companion | Blocked | Rust not installed, no Ubuntu environment |
| Blob storage (local + R2) | Blocked | R2 card requirement unverified. Not subscribing without approval |

## Docs

| Doc | Status |
|---|---|
| PRD, architecture, schema, security, roadmap | Implemented |
| Spark-first decision, quotas, costs (07) | Implemented (quotas checked 2026-12-25; re-verify in consoles) |
| Implementation report (08) | Implemented |
