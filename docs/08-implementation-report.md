# 08. Implementation report: core milestone

Date: 2026-12-25. Scope: the "first milestone" from the build instruction. Everything below was run on this machine; numbers are copied from real test output.

**Environment limits that shape every claim here**

- Android testing was done on one **emulator** (Pixel 6 profile, Android 16 / API 36.1, Google Play image, x86_64, WHPX acceleration). **No physical phone was used.**
- Firebase testing used the **local emulators** (Auth, Firestore). **No real Firebase project exists**, so nothing was deployed and no production rules or hosting were exercised.
- Nothing paid is enabled: no Blaze, no R2, no Cloudflare account, no Cloud Functions. `npm run guard:spark` enforces the Firebase half.

## 1. What was built

| Area | Web (React + TS) | Android (Flutter + Kotlin) |
|---|---|---|
| Auth: register, sign in, sign out, reset, wrong-password errors | yes | yes (sign in exercised) |
| Dashboard: date, today, upcoming reminders, class and event rows, pending, completion stats, quick add, recent activity | yes | yes |
| Tasks: create, edit, complete, reopen, delete (tombstone), categories, priority, start/deadline, status, search, filters, sort, recurrence | yes | yes |
| Reminders planned per task (offsets before the deadline) and per class/event | yes | yes |
| Native reminder engine (AlarmManager, Room, boot recovery, notification actions, snooze, reschedule, delivery log) | n/a | yes |
| Academics: semesters, courses, weekly/day timetable, overlap guard, events (assignment, exam…), class reminders | yes | yes |
| Goals: categories, target date, status, manual or derived progress, linked tasks | yes | yes |
| Settings: profile, theme, timezone, default reminders, snooze length, quiet hours, account deletion | yes | yes, plus a Reminder health panel |
| Offline: local persistence, queued writes | yes | yes (Firestore cache) |

Deliberately **not built and no placeholder UI**: AI/Gemini, OCR, Vault, notes/PDF, Gmail, browser extension, YouTube blocking, screen time, analytics, Linux companion, voice.

## 2. Files and modules

```
packages/contracts/     zod schemas, time/recurrence/reminder planning, fixtures generator, 16 tests
firebase/               firestore.rules, indexes, 16 rules tests
web/                    Vite + React app, Playwright e2e (13 specs, 1 opt-in)
mobile/lib/core         models, time, recurrence, native channel bridge
mobile/lib/data         AppStore (Firestore listeners and atomic batch writes)
mobile/lib/ui           auth, home, tasks, planner, goals, settings, app shell, theme
mobile/android/.../engine     Recurrence, Fire, Scheduler (AlarmManager), Notifier, ReminderEngine
mobile/android/.../receivers  AlarmReceiver, ActionReceiver, BootReceiver
mobile/android/.../work       SyncWorker (outbox to Firestore), ReconcileWorker (every 30 min)
mobile/android/.../data       Room: reminders + outbox tables, Prefs
scripts/guard-spark.mjs fails the build if functions/storage/extensions appear
```

Design points that matter:

- Times are epoch milliseconds set by the client. Reminder ids are deterministic (`t_<taskId>_<offsetMin>`, `e_<eventId>_<offset>`, `c_<entryId>`), so re-planning is idempotent and cannot create duplicates.
- Every edit is one atomic Firestore batch: the task, its reminder changes, and an activity row. Completing a task cancels its reminders in the same batch (there are no Cloud Functions to do it later).
- The same recurrence and class-fire logic exists in TypeScript, Kotlin and Dart. TypeScript is the reference. Golden fixtures generated from it are checked in Kotlin and Dart.
- Firestore is initialised natively in `Application.onCreate` so the alarm receivers and Flutter share one Auth session and one cache. Dart never calls `useXEmulator`.

## 3. Firestore collections (all under `users/{uid}/`)

`tasks`, `semesters`, `courses`, `timetableEntries`, `academicEvents`, `goals`, `reminders`, `deliveries` (id `{reminderId}_{deviceId}`), `preferences/main`, `activity` (append-only, newest 40 read), `devices`.

Synced documents carry `schemaVersion, createdAt, updatedAt, rev, deletedAt, lastWriterDeviceId`. Updates are field-level with `rev` incremented. Deletes are tombstones; a hard delete is only allowed on an already tombstoned document. Listeners filter `deletedAt == null`, and the reminders listener is windowed to the last 7 days to protect the Spark read quota.

## 4. Security rules

`firebase/firestore.rules`: deny by default; every path is owner-scoped (`request.auth.uid == uid`); per-collection validators (`hasOnly`/`hasAll`, enum membership, string and list length caps, type checks); `id` and `createdAt` immutable; hard delete only when `deletedAt != null`; activity is create+delete only; deliveries must match `reminderId_deviceId`; `preferences/main` can be deleted by its owner (needed for account deletion). Tested in section 5. **Not tested against a real project.**

## 5. Tests run, with results

| Suite | Command | Result |
|---|---|---|
| Contracts unit tests | `npm run test -w @kairo/contracts` | **16 / 16 pass** |
| Spark guard | `npm run guard:spark` | OK |
| Firestore rules (emulator) | `npm run test:rules` | **16 / 16 pass** (includes the new preferences-delete test) |
| Web typecheck | `tsc --noEmit` | clean |
| Web unit tests | `npm test -w web` | **3 / 3 pass** |
| Web production build | `vite build` | OK (about 1.1 MB JS, 300 KB gzip) |
| Web end-to-end (Edge, emulators) | `npm run test:e2e` | **12 / 12 pass**, 1 skipped (opt-in Android check) |
| Kotlin unit tests | `./gradlew :app:testDebugUnitTest` | pass: 420 recurrence steps + 240 class-fire cases match TypeScript, quiet-hours wrap |
| Dart tests | `flutter test` | **4 / 4 pass** (golden vectors in 4 timezones, legacy timezone alias regression) |
| Dart static analysis | `flutter analyze` | no errors or warnings, 3 info-level lints |
| Debug APK | `flutter build apk --debug` | OK |

The web e2e covers: register, wrong password, task with deadline creating reminder docs, second-device sync, complete on one device then cancel reminders on both, full edit/filter/search/recurrence (exactly one next occurrence), validation, delete as tombstone, semester + course + timetable + overlap guard + event, goals with derived progress, offline create then sync, theme + timezone change re-planning class reminders, account deletion.

### Android emulator run (manual, scripted through adb)

| # | Scenario | Result |
|---|---|---|
| 1 | Cold start, sign in against the emulators | Works. First cold start takes about 10 s |
| 2 | Create task with a deadline from the dashboard | Task and reminder documents written; alarm visible in `dumpsys alarm` |
| 3 | **App closed (process dead), inexact alarm** | Delivered, but **211 s late** (permission for exact alarms not granted) |
| 4 | Notification content and actions | Title, "Due now", actions Complete / Snooze 10m / Tomorrow present |
| 5 | **Complete from notification, app dead** | Notification dismissed; task `completed` with `completedAt`; reminder `cancelled`; alarm removed; dashboard shows it; web shows it |
| 6 | **Snooze from notification, app dead** | Dismissed; alarm re-armed at tap + 10 min; delivery state `snoozed` |
| 7 | Process kill (`am kill`) | Alarm survives; state intact on relaunch |
| 8 | **Reboot (real, uptime reset)** | Both alarms re-armed with no user action, including the exact snooze time (10:49:05.483) |
| 9 | Delivery after reboot | Delivered once the app left the emulator's `NEVER` standby bucket (see 6.2) |
| 10 | **Exact alarms granted, app in RESTRICTED bucket, app dead** | Delivered **21 ms** and **686 ms** after the due time |
| 11 | **Tomorrow action** | Dismissed; reminder moved to +24 h; exact alarm armed for it |
| 12 | Settings: timezone, default reminders, save, Reminder health panel | Works; health panel reports notification, exact-alarm and battery state truthfully |
| 13 | Android ↔ web sync, both directions | Web created a task, Android showed it; Android-created tasks and the notification completion appear on web |

## 6. Bugs found while testing, and what happened

### Fixed

1. **Android used UTC instead of the device timezone.** The device reports the legacy alias `Asia/Calcutta`; the Dart timezone database did not know it, so validation failed and the app silently fell back to UTC. Symptoms: greeting "Still up" at 10 am, time picker defaulting to 4:42 AM, and reminders would have been planned five and a half hours off. Fixed by loading the full tz database; regression test added.
2. **Unselected filter chips had invisible labels** (white on white) on the Settings and task screens. Theme fixed.
3. **Debug build could not reach the emulators**: Android blocks cleartext HTTP to `10.0.2.2`. Allowed in the debug manifest only.
4. **`npm test` in `web/` failed** because vitest collected the Playwright specs. Scoped to `src/`.
5. Earlier in the session: unlabeled form fields (a11y), listener errors leaving the skeleton forever, account deletion blocked by a rules gap, Kotlin metadata mismatch with Firebase BoM 35 (worked around with `-Xskip-metadata-version-check`).

### Open, found and not fixed

1. **Without exact-alarm permission, reminders can be minutes late.** Android 14+ denies `SCHEDULE_EXACT_ALARM` by default for new installs. The engine falls back to inexact alarms and Settings says so with an "Allow" button, but a new user could easily miss it. Recommend a one-time prompt after the first task with a deadline.
2. **Standby bucket after reboot (emulator only so far).** After the emulator rebooted, Android listed the app as bucket `NEVER` with no usage history, and held the inexact alarm for about 4.5 minutes until I moved it to `ACTIVE`. The emulator probably lost usage stats on reboot; a phone normally keeps them. I have **not** tested exact alarms in the `NEVER` bucket, and have not seen this on a real device. Needs a physical-device check.
3. "Tomorrow" moves the reminder to 24 h after the tap, not to the original clock time tomorrow. Probably not what people expect.
4. The notification small icon is the default Flutter launcher icon, and there is no app icon of our own.
5. Android UI for planner, goals, task editing, filters, recurrence and account deletion compiled and passed analysis but was **not exercised on the emulator**. The shared logic underneath is tested, the screens are not.
6. Notification tap-to-open and acknowledge, quiet hours on a real notification, a weekly class reminder actually firing, and two Android devices at once were not tested.
7. `AppStore` (the Dart data layer) has no unit tests; it is covered only by the manual run above.
8. Three info-level analyzer lints remain. The web bundle is 1.1 MB and is not code-split.

### Environment issues (not Kairo bugs)

- The emulator's own system server crashed once (negative wake-lock duration after a clock jump) and the Play Store updated Google Play services mid-test and killed the app once. I disabled the Play Store and automatic time on the test emulator and gave it 3 GB RAM.
- Gboard's stylus tutorial intercepted scripted taps once.

## 7. Not implemented, or blocked

- Real Firebase project, Hosting deploy, real-device config: needs you to create the project (free Spark). Not done, nothing billed.
- Cloudflare Worker + D1: not created. No core feature needs it; the first users will be Gemini, Gmail and push.
- FCM push to wake a closed device: not built. Cross-device cancellation relies on the editing client's batch, listeners, the 30-minute reconcile worker and a fire-time freshness check (2.5 s timeout).
- CI, release signing, Play Store packaging, a physical-device test pass, Doze and OEM battery-manager testing.
- Firebase emulators need `firebase-tools@14` because v15 requires Java 21 and only JDK 17 is installed. The Adoptium API was unreachable, so I did not install JDK 21.
- Linux companion: no Rust, no Ubuntu. R2: card requirement unverified; not subscribed.

## 8. Decisions needed from you

1. Create a free Firebase (Spark) project and share its web config and `google-services.json` locally (never in git), so the app can run against a real backend.
2. Do you have a physical Android phone I can target? It is the only way to verify the reminder engine properly.
3. Exact alarms: keep asking users for `SCHEDULE_EXACT_ALARM`, or use `USE_EXACT_ALARM` (granted automatically, but Play restricts it to alarm and calendar apps).
4. OK to install JDK 21 so I can drop the `firebase-tools@14` workaround?
