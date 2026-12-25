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
| Hosting config + security headers | Implemented | Not deployed. Web hosting is planned on Vercel (`vercel.json`), see doc 09 |
| Real Firebase project (Spark) | In Progress | `kairo-assistant-74987` exists; Firestore rules + indexes deployed. Email/Password auth only. Web/extension/desktop config wired (git-ignored). Android app not registered: `google-services.json` missing. Real sign-in not yet tested |
| Spark guard script | Tested | Fails if functions/storage/extensions appear in `firebase.json` |
| Cloudflare Worker + D1 | Not Started | Deliberately deferred: no core feature needs it. First user is Gemini/Gmail/push |
| `ApiClient`/`BlobStore`/`PushSender` seams | Implemented | Interfaces only, no consumers yet |
| CI (GitHub Actions) | Implemented | `.github/workflows/ci.yml`; pushed but **not yet confirmed passing on GitHub**. Web/extension e2e are not in CI |
| Release workflow (Windows + Linux installers, extension zip) | Implemented | Runs on a `v*` tag; **never run**. Needs repo Variables `FIREBASE_*` |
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

## Extension and desktop

| Feature | Status | Notes |
|---|---|---|
| Browser extension (MV3 popup): sign in, quick add, Today, upcoming reminders, complete, sign out | Tested (e2e) | Edge headless against the emulators, 1/1 pass. Not tried on Chrome, not tried against the real project, not submitted to any store |
| Extension background reminders, badge, context-menu add | Not Started | |
| Desktop app (Tauri 2, wraps the web build), Windows `app.exe` | Implemented | Builds and launches, sign-in page renders. Not rebuilt since the Google button was hidden; sign-in not tried |
| Windows installer (.msi/.exe) | Blocked | Local bundling fails: Tauri's WiX/NSIS download times out. Expected to build in the release workflow, untested |
| Linux build (AppImage/.deb) | Not Started | Only possible in CI (ubuntu); never run |
| Desktop reminders / background service | Not Started | |
| Google sign-in | Not Started | Hidden behind `VITE_ENABLE_GOOGLE`; provider not enabled in Firebase |

## Later modules (not started, no UI)

| Module | Status | Notes |
|---|---|---|
| Schedule import: `/api` layer (Firebase token verification, Gemini extraction, rate limit, CORS) | Tested (unit) | 10 API tests incl. real RS256 signature checks. **Not deployed; never run on Vercel**, and the Gemini call has only been tested against a fake. Needs `GEMINI_API_KEY` |
| Render worker (`worker/`): big files up to 12 MB, PDF text layer first, Gemini file fallback | Tested (unit + run as built) | 6 tests incl. real PDFs; the esbuild bundle was run as a server and probed (401, 404, 413, CORS, health). Clean-clone `npm ci` + build works. **Never deployed to Render; Render's own build and the free-tier wake-up are untested** |
| Vercel build of `/api` | Tested (built with Vercel's own builder offline, output executed) | Found and fixed two real bugs this way (ESM output, `type=module` clash). The Vercel runtime/launcher itself is untested until deployed |
| Android on the real Firebase project | Implemented | Release builds read `google-services.json` (git-ignored); compiles. **Not run on a device against the live project** |
| Schedule import: review-then-confirm screen (web Planner → Import schedule) | Tested (e2e, fake Gemini) | Photo/PDF or pasted text → editable review → one atomic batch (courses + classes + reminders); overlaps with existing classes unticked. Real Gemini (`gemini-3.5-flash-lite`) verified 2026-12-25 on a pasted-text timetable (5/5 rows correct) and a drawn grid image (8/8 correct incl. lunch breaks). **Not yet tried on real, messy or handwritten timetables or on a scanned PDF** |
| Schedule import on Android / extension / desktop | Not Started | Web only |
| Knowledge Vault | Not Started | |
| Knowledge Vault (web): notes and files, tags, course link, search, open, delete | Tested (e2e with a fake storage + real-bucket API check) | Files in Supabase Storage through signed URLs (type/size/quota enforced server-side, path-traversal and cross-user paths refused, Firestore rules also pin the path to the owner's folder). Notes in Firestore. Account deletion removes stored files first. **Not on Android, extension or desktop UI parity beyond the shared web app; not yet clicked through on the live site with a real account** |
| Android usage stats, focus mode | Not Started | |
| Gmail integration (Worker OAuth, tokens in D1) | Not Started | 7-day token expiry in test mode |
| AI assistant (Worker, free-tier Gemini) | Not Started | |
| Blob storage (Supabase Storage) | Verified (real bucket, via the API handlers) | Private bucket `kairo-files`; upload, download, delete, other-user refusal. Free tier pauses after 7 idle days (no keep-alive built yet) |
| Vercel deploy of the web app and `/api` | Not Started | Needs user's Vercel account; see docs/10 |
| Render OCR worker (large PDFs), Supabase storage | Not Started | Need user accounts; see doc 09 |

## Docs

| Doc | Status |
|---|---|
| PRD, architecture, schema, security, roadmap | Implemented |
| Spark-first decision, quotas, costs (07) | Implemented (quotas checked 2026-12-25; re-verify in consoles) |
| Implementation report (08) | Implemented |
| Env and accounts guide (10) | Implemented | Which variable goes where |
| Free-platform plan (09) | Implemented | Limits researched 2026-12-25; re-verify before relying on them |
