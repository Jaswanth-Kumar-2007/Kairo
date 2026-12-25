# 11. Product audit, decisions and roadmap (v2.2.0)

This document records what was checked, what was changed, what was decided against, and what is still open. Statuses use the same words as the README: **Verified** (run end to end on its real target), **Tested** (automated tests pass), **Built** (code exists, not exercised enough), **Partial**, **Planned**, **Blocked**. Nothing here is rated by a percentage: there is no defined formula that would make one honest.

## 1. What Kairo is today

A personal operating system for academics and daily execution that runs on five clients (website, Android, Windows and Linux desktop, browser extension) over one Firebase account, on free tiers only. Its distinct parts are the **offline-first native reminder engine on Android**, the **Kai desktop companion**, a **confirm-first AI assistant** with the user's own provider key, and **semester-aware academics** (timetable that repeats inside a semester, grades on the IIT Bhilai scale).

Strongest: shared tested rules (TypeScript contracts ported to Kotlin and Dart with golden tests), Firestore rules with 28 emulator tests, a CI that runs every suite, and a release workflow that publishes all installers.

Weakest: most platform behaviour has been run only on one Windows machine and one Android phone; the Android and extension screens added in 2.1.0 have not been used by hand; the per-user limit on the assistant (80 requests an hour) is kept in each server instance's memory, so it resets when the instance restarts and is not shared between instances; two dependency advisories need a major upgrade.

## 2. What changed in 2.2.0

| Change | Why | Where | Tests |
|---|---|---|---|
| **Calendar** (website only): month, week and day views, filters, plan for the day. Weekly classes repeat on their weekday for every week of the semester and only inside it; also exams, quizzes, assignments, events, holidays, task deadlines, goal target dates and semester start/end | Asked for; one place to see the whole plan | `packages/contracts/src/calendar.ts`, `web/src/pages/Calendar.tsx` | 4 unit tests (four Monday classes on every Monday, edges of the semester, no-semester classes, deleted items), 1 Playwright test |
| **This week** on the dashboard: tasks done by weekday, focus time per course, deadlines, and recommendations that each list the numbers behind them ("Why am I seeing this?") | Weekly review without a made-up score | `packages/contracts/src/review.ts`, `Dashboard.tsx` | 5 unit tests |
| **Export and restore**: one JSON file; restore validates every entry with the app's own schemas, skips bad ones and says why, clears links to items missing from the file, and only adds what is missing (never overwrites or deletes) | A user must not be locked in; restores must not corrupt relationships | `packages/contracts/src/backup.ts`, Settings → Your data | 5 unit tests, 1 Playwright test (export, read back, restore adds 0) |
| **Several AI providers per app**, tried in order; if all fail the built-in backup answers without comment. Mail (Gmail) is only sent to providers the user allowed for private data and never to the backup, enforced on the server too | Keys must work with more than one provider; mail must not leak | `web/src/lib/aiKey.ts`, `api.ts` (`withAiChain`), `api/_lib/ai.ts`, `api/assistant/chat.ts` | API tests (strict and private headers, mail refused without own key), Playwright |
| **Home summary box** (today, goals with pace, yesterday, 3-4 line summary built on the device, no AI) and **goal pace** (ahead / on track / behind / needs tasks, with the numbers) | Goal tracking that explains itself | `packages/contracts/src/brief.ts` | 7 unit tests, Playwright |
| Info page (a guide per page, About, star link), sticky *Save changes* bar (and a fix: Settings always looked unsaved after saving), last-sync time, reconnect on regaining the network, one row per app in *Your devices*, remove old entries, clear history on this device | Asked for; found bugs | `web/src/pages/Info.tsx`, `Settings.tsx`, `store.tsx` | Playwright |
| Saved links and YouTube videos, rich notes, online devices, show password, upload progress (2.1.0) | See README | | Playwright, rules tests |

Not changed: the data model for existing collections, the free-tier stack, Orbive.

## 3. Feature inventory

| Area | Web | Android | Desktop | Extension | Notes |
|---|---|---|---|---|---|
| Accounts, sign in/out, delete account | Tested | Verified (phone) | Verified (window opens on sign-in) | Tested | Account deletion removes files, tombstones then purges data |
| Tasks, recurrence, reminders | Tested | Verified (phone, alarms) | Built (mascot bubbles) | Tested (badge, notifications) | |
| Semesters, courses, timetable, events | Tested | Built | Built | n/a | |
| **Calendar** | Tested | not planned (web only by request) | not shown | n/a | |
| Grades, GPA, CGPA | Tested | Verified (emulator) | Built | n/a | Scale is configurable; failed-course handling is a switch because the institute's repeat rules are unverified |
| Vault: notes, links, files | Tested | Built | Built | Built (save page) | |
| Assistant, own key, confirm-first | Tested | Verified (emulator, live Gemini) | Built | n/a | |
| Gmail to-do finder | Built (not run) | n/a | not offered | n/a | Needs Gmail API enabled and a test user |
| Browser push, voice dictation | Built (not run) | Built (not run) | | | |
| Kai companion | n/a | n/a | Verified (Windows) / Docker-started (Linux) | n/a | |
| Focus guard, screen time | n/a | Verified (emulator) | Built (private app-time log) | n/a | Android only for the guard |
| Export / restore | Tested | not yet | not shown | not yet | Web only |

## 4. Candidate improvements, decided

| Capability | Decision | Reason |
|---|---|---|
| Weekly productivity review | **Done** (dashboard card) | Derived from recorded data, no schema change, explainable |
| Morning digest | **Improve existing** | The dashboard "Today" plus "This week" already covers it; a push digest adds delivery risk. Revisit after daily use |
| Data export and restore | **Done** (web) | Essential for trust. Android and the original vault files are the remaining gap |
| Calendar import/export (.ics) | **Defer** | Useful, but needs recurrence and time-zone mapping tests; export of the timetable is the best first step |
| Syllabus tracking (units, chapters, topics, status) | **Implement next** | Highest-value academic feature. Needs a new collection, rules, tests and both apps, so it was not rushed into this release (design in section 6) |
| Revision planning (spaced review of topics) | **Defer** until syllabus topics exist | It is a view on topic status plus dates, not a separate flashcard system |
| Study-session tracking | **Improve existing** | Focus sessions already record a course; the weekly review now reports them per course. Linking a session to a topic waits for topics |
| Knowledge connections (note ↔ course, task, goal, backlinks) | **Implement next** | Notes already link to a course; adding task and goal links and backlinks needs a small field addition and rules change |
| Smart scheduling (propose study blocks around classes and deadlines) | **Implement next** | Must only propose, never write; builds on the calendar's free-time view |
| Desktop native notifications | **Defer** | The mascot already shows reminders; OS notifications need per-platform permission handling |
| Custom widgets | **Defer** | No workflow depends on them |
| Read-only timetable sharing | **Defer** | Needs a public, revocable, unauthenticated read path: a security design first |
| Gmail on Android | **Defer** | The web flow is not yet exercised; do not copy it before it is |
| AI settings sync | **Reject (keys), defer (provider and model)** | Keys stay on each device by design. Syncing only provider and model is small but low value |
| Social features, email client, marketplace | **Reject** | Outside Kairo's purpose |

## 5. Security and reliability review

Checked in this pass:
- Firestore rules: owner-only on every collection, schema-shaped writes, tombstone-before-purge, 28 emulator tests (including the new `link` kind and its URL pattern).
- API: every route calls `requireUser` (verifies the Firebase ID token). Vault signed download links expire after 120 seconds. Uploads are type- and size-checked on the server and in the rules.
- Spark guard passes (`npm run guard:spark`): no paid Firebase feature in the config.
- XSS: the only `innerHTML` in the web or extension source is a static template in the extension's focus nudge, whose dynamic text is set with `textContent`. Notes render through a Markdown renderer that builds React elements and only links `http(s)` addresses.
- Secrets: keys are never in the repo; the CI release uses public Firebase web identifiers only.

Open findings (not fixed here):
1. **Per-user rate limit is per instance.** `/api/assistant/chat` limits each user to 80 requests an hour (one question can try several of the user's providers), but the counter lives in memory on each serverless instance. It stops runaway loops, not a determined abuser. A shared counter would need a datastore; accepted for now because the shared AI key is only the last-resort backup and every user can add their own keys. *Revisit before a public release.*
2. `npm audit` reports advisories that need major upgrades: **zod < 4.6.6** (memory use on oversized collections; request bodies are already size-limited by the host), **react-router < 7.18.3** (open redirect through `<Link>`/`navigate` with attacker-controlled targets; Kairo only navigates to fixed in-app paths), and **tar** (reached through a build-time dependency, not shipped). Upgrade zod and react-router together with their tests. *Important before a public release.*
3. Android and the extension keep their own copy of export/restore logic: none yet. Restore does not recreate reminders; they come back when tasks or classes are edited.
4. Linux has been built and started under a virtual display only. The Android notification-while-killed path depends on each phone maker's battery rules (documented in Settings).

## 6. Design for the next phase (not built)

**Syllabus coverage.** New collection `topics` per user: `{ id, courseId, parentId|null, title, order, status: not_started|in_progress|completed|needs_revision, confidence 1..5|null, lastStudiedAt, nextReviewAt|null }` plus the base fields. Rules mirror `courseOk` (owner only, courseId must be a string id, depth limited to unit/chapter/topic). Links: tasks, notes and focus sessions get an optional `topicId`. Insights come from counts of topic status per course and `lastStudiedAt`, shown next to the exam countdown. Manual entry first; no generated syllabi.

**Connected knowledge.** Add optional `taskId`/`goalId` to vault notes, and compute backlinks from `[[note title]]` and the saved links already in the Markdown. No graph database.

**Smart scheduling.** A pure function that takes classes, events and tasks (with estimates and deadlines) and proposes free-time blocks; the assistant presents them as proposals that need Confirm, like every other change.

## 7. Roadmap

**Essential before a public release:** a shared (not per-instance) rate limit if the shared AI key is exposed publicly; zod and react-router upgrades; try the 2.1.0 and 2.2.0 screens on a real phone and in a real browser; Windows and Ubuntu walk-through with a real account.
**Important after release:** syllabus tracking, connected knowledge, smart scheduling proposals, Android export, .ics export.
**Optional:** desktop OS notifications, timetable sharing, provider and model sync.
**Rejected:** social, email client, marketplace, AI that acts without Confirm.

## 8. Release readiness

- **Personal daily use:** yes, with the known gaps above. The core loop (tasks, timetable, reminders, focus, grades, vault) is tested and has been used on a phone.
- **Beta:** reasonable once the real-device checks in section 7 are done.
- **Public release:** not yet. The rate limit, the dependency upgrades and broader real-device testing come first.
