# 02. System architecture

## Overview

**Spark-first (revision 2).** Firebase stays on the no-cost Spark plan; see [07-spark-first-decision.md](07-spark-first-decision.md). Cloud Functions and Firebase Storage are not used. Their roles are filled by a Cloudflare Worker and a blob store behind adapter interfaces.

```
 Android (Flutter+Kotlin)   Web (React)   Extension (MV3)   Desktop (Tauri)
        │ Firestore SDK          │ SDK          │ SDK              │ SDK in webview
        │                        │              │                  │
        ├────────────► Firebase Auth · Firestore (rules enforce uid) · Hosting · FCM
        │
        └─ HTTPS + Firebase ID token ─► Cloudflare Worker "kairo-api" (free plan)
                                         ├─ verifies ID token (JWKS, WebCrypto)
                                         ├─ /ai/*     Gemini orchestration, tool validation, cache
                                         ├─ /blobs/*  presigned R2 URLs, quota + type checks
                                         ├─ /gmail/*  OAuth code flow, sync, classify
                                         ├─ /push/*   optional FCM fan-out (service account: FCM send only)
                                         └─ cron      retention, Gmail poll (≤5 triggers)
                                         Worker state: D1 (rate limits, AI cache, usage, encrypted tokens)
                                         Secrets: Worker secrets (Gemini key, OAuth secret, KEK)
                                         Blobs: R2 bucket (via BlobStore adapter)
                                              │
                                              ▼ Gemini API
```

Clients read and write ordinary user data **directly to Firestore** under security rules (offline + realtime for free). Anything needing a secret, third-party API, or server-side validation of AI output goes through the **Worker**.

**Rules-preserving writes.** When the Worker must read or write a user's Firestore data (e.g. executing a confirmed AI action), it forwards the *user's own ID token* to the Firestore REST API, so security rules apply exactly as for the client. The Worker holds no Firestore admin credentials. The only service account is an optional one scoped to FCM sending.

**Portability.** Every server capability is behind a small interface in `packages/contracts` (`ApiClient`, `BlobStore`, `PushSender`). Migrating to Blaze means adding `CloudFunctionsApiClient` and `FirebaseStorageBlobStore` implementations and flipping config; screens and domain logic do not change. Wire format (request/response schemas) is identical for the Worker and for a future callable function.

**Things Functions did that now live elsewhere**

| Was (Blaze design) | Spark-first replacement | Consequence |
|---|---|---|
| Firestore trigger cancels reminders on task completion | The completing client writes task + reminder updates in **one Firestore batch/transaction**; other devices see it through listeners, FCM data push, or the 15-min WorkManager reconcile | A client that bypasses the app could leave reminders stale; reconcile also cancels reminders whose task is completed, so it self-heals |
| Trigger regenerates reminders when a task changes | Shared `ReminderPlanner` (contracts package, deterministic) runs on the editing client; devices reconcile | Must be idempotent (deterministic reminder ids) |
| FCM fan-out from a trigger | Optional Worker `/push` called by the client after a write; not required for correctness | Push is an accelerator only |
| Scheduled retention/digest jobs | Worker cron (≤5 triggers) or on-open client jobs | Daily digest is computed on first open or by cron if Gmail is connected |
| Account deletion function | Client deletes its Firestore tree (batched), Worker deletes R2 prefix, then Auth user | Resumable job doc so it survives interruption |
| Server-only collections (tokens, AI cache, audit) | D1 on Cloudflare | Audit log of client-side actions is best-effort, not tamper-proof |

Shared contracts: `packages/contracts` holds zod schemas, the single source of truth for entity shapes. TypeScript clients import them; Dart models are generated from the emitted JSON Schema; Rust uses the same JSON Schema for the few structs it needs.

## Synchronisation

- **Transport:** Firestore offline persistence (Android, web IndexedDB, Tauri webview). The extension uses the JS SDK in its service worker with IndexedDB persistence, falling back to Worker routes if the worker is evicted mid-operation.
- **IDs:** client-generated UUIDv7 as document id, so offline creates are idempotent and duplicates cannot occur on retry. Natural-key docs (e.g. `reminder` = `{taskId}_{kind}_{fireAtEpoch}`) are deterministic.
- **Every doc has:** `schemaVersion`, `createdAt`, `updatedAt` (server timestamp), `rev` (int), `deletedAt?` (tombstone), `lastWriterDeviceId`.
- **Conflict policy:**
  - Scalar fields: last-writer-wins per field by writing small field-level updates, not whole-doc overwrites.
  - Status: monotonic precedence `completed/cancelled` beat `in_progress` beat `not_started` unless the user explicitly reopens (reopen writes `reopenedAt`, which wins).
  - Checklists/subtasks: separate docs, so concurrent adds merge.
  - Notes body: LWW whole-body with automatic snapshot of the losing version in `noteRevisions`, so nothing is silently lost.
  - Deletes are tombstones for 30 days so offline clients cannot resurrect them.
- **Active focus session:** single doc `users/{uid}/state/focus`; extension and desktop listen to it.

## Notification architecture (M3)

Design rule: **the device owns time-critical delivery.** Server push only synchronises state and wakes the device to reschedule.

Android native layer (Kotlin, exposed to Flutter through Pigeon):

- **Room DB** `reminder_local` mirrors `users/{uid}/reminders` for that device: `id, taskId, fireAtUtc, tz, state, notificationId, attempts, deliveredAt, ackAt`.
- **Scheduler:** `AlarmManager.setExactAndAllowWhileIdle` when `canScheduleExactAlarms()`; otherwise inexact `setAndAllowWhileIdle` + a visible warning in the UI. `SCHEDULE_EXACT_ALARM` requires user grant on Android 14+. Class and deadline reminders justify exact alarms; we do not use `USE_EXACT_ALARM` (Play policy: calendar/alarm apps only), and we surface the settings deep link.
- **Receivers:** `AlarmReceiver` posts the notification and writes `delivered` only after `NotificationManager` shows it (verified via `getActiveNotifications()` and a post-check); if posting fails or permission is off the state stays `scheduled` and becomes `delivery_failed` with a reason. We never mark delivered on assumption.
- **BootReceiver** (`BOOT_COMPLETED`, `LOCKED_BOOT_COMPLETED` not needed), `MY_PACKAGE_REPLACED`, `TIMEZONE_CHANGED`, `TIME_SET` → reschedule everything pending from Room (works with no network, no app launch).
- **Actions** (Complete, Snooze, Reschedule, Open) are `BroadcastReceiver` intents handled natively: update Room immediately, enqueue a WorkManager job (`NetworkType.CONNECTED`, unique work name per reminder) that writes the result to Firestore. Works with the app killed.
- **Inbound sync:** FCM data message + a WorkManager periodic (15 min) reconcile + app-open listener all call the same idempotent `reconcile()`: diff Firestore reminders vs Room, schedule/cancel/replace. A task completed on web → the web client cancels the reminder docs in the same batch → device cancels its alarm. If the device is offline, the alarm may still fire; on firing, the receiver checks Room, and the next reconcile corrects the state. This residual window is documented, not hidden.
- **Dedup:** `notificationId = stable 31-bit hash(reminderId)`; scheduling the same id replaces the existing `PendingIntent` (`FLAG_UPDATE_CURRENT`), and delivered notifications use the same tag/id.
- **Time zones:** store `fireAtUtc` and `tz`. Class reminders are generated from wall-clock rules (weekday + local time + tz) and re-resolved on `TIMEZONE_CHANGED`. Recurring reminders schedule the *next* occurrence only, then reschedule after firing (avoids alarm floods).
- **Quiet hours:** applied at delivery to non-critical categories; the notification is deferred to quiet-hours end or delivered silently, per preference. Exam/deadline can be marked "break through".
- **Permissions/battery:** `POST_NOTIFICATIONS` (Android 13+), exact alarm settings intent, `isIgnoringBatteryOptimizations` check with an explanatory screen. OEM task killers (Vivo, Xiaomi, etc.) can still suppress alarms on force-stop; documented, and a "reminder health" screen surfaces detectable problems.
- **States:** `scheduled → delivered → acknowledged | snoozed → (scheduled) | completed | cancelled` plus `delivery_failed`. Per-device delivery lives in `users/{uid}/deliveries/{reminderId_deviceId}` so one reminder can be delivered on many devices.

Desktop/extension reminders: Tauri uses native notifications with an in-process timer plus the same reconcile; the extension uses `chrome.alarms` (best-effort, documented).

## Document-processing and OCR pipeline (M4b, M5)

Decision: extraction runs **client-side first**, keeping the free Worker light, free-tier friendly, and avoiding native binaries in Functions. See ADR-04.

```
Upload original → BlobStore/R2 (immutable key `u/{uid}/d/{docId}/v{n}/{sha256}`)
   │ detect type by magic bytes (not extension), size/page caps
   ▼
PDF?  pdf.js text layer per page ─ enough text? ─ yes → pages[]
   │                                   no (scanned)
   ▼                                    ▼
Image / scanned page → OCR: ML Kit (Android) | tesseract.js (web/desktop)
   │  OCR returns words + boxes + confidence
   ▼
Layout step (deterministic): cluster boxes into rows/columns by coordinates,
  detect headings, build table grid, normalise (weekdays, 12/24h times, course codes by regex)
   ▼
Write pages[] to Firestore documents/{id}/pages/{n} (text only, ≤ 100 KB/page, source=text|ocr);
  word boxes + confidence go to R2 as one `layout.json.gz` per version (Firestore stays small)
   ▼
Worker `POST /ai/interpret`: pick task prompt by doc kind, chunk by page/section
  (≈ 3-6k tokens per call), cache in D1 by sha256(chunk+promptVersion+model)
   ▼
Gemini (JSON-mode, response schema) → zod validation → repair retry once
   ▼
Draft stored as `extractions/{id}` status=needs_review, each field carrying
  {value, confidence, source: {page, bbox}}
   ▼
User review UI (edit, low-confidence highlighted) → Confirm → transactional write
  of timetable/syllabus + generate reminders. Never auto-saved.
```

Fallbacks: there is **no server-side OCR** (a free Worker has 10 ms CPU per request, so WASM OCR cannot run there). A client that cannot OCR (extension) hands the file to the web/desktop client. DOCX text is extracted client-side with `mammoth`. Gemini vision is an explicit, user-triggered last resort for unreadable photos (it does send the image to Google, so it needs per-use consent), not part of the default path.

Timetable specifics: a deterministic grid builder runs before the LLM so the model receives rows like `Mon | 09:00-10:00 | CS201 Data Structures | L | Dr X | C-101`. The LLM resolves ambiguity (merged cells, abbreviations, lab blocks spanning slots). Output is validated for overlaps, impossible times and unknown weekdays.

Syllabus specifics: output tree `subject → unit → topic → subtopic` with `sourceRef`. The **original is stored as `syllabi/{id}` (read-only after confirm)**; the user's version is `syllabusPlans/{id}` with `basedOn: {syllabusId, rev}` and per-topic `{selected, order, status, priority, notes, targetDate}`. PDF export is generated client-side (`pdf-lib`/Flutter `pdf`) from the plan, so no server cost.

## AI layer (M9)

- `AiProvider` interface: `generate({model, system, messages, schema?, tools?})`. `GeminiProvider` first; others plug in later.
- **Model routing:** configuration maps task → model name (extraction/classification → small fast model; planning/chat → larger). Model names live in config and are checked at startup via the models list endpoint, because free-tier availability and quotas differ by model and change. Nothing is hard-coded.
- **Cost control:** deterministic-first (date parsing, recurrence, search, stats never call AI); response cache (D1, TTL); chunk cache for documents; per-user daily budget counters in D1 (the client displays them from `GET /ai/usage`; Firestore is not used for counters because every write spends the 20K/day budget); 429/5xx → exponential backoff with jitter, then surface "quota exhausted, retry at ~hh:mm" with a manual Retry button.
- **Tools:** each tool = `{name, zodInputSchema, risk: read|write|destructive, handler}`. The model only emits a tool call; the Worker validates against the zod schema, and for `destructive` or ambiguous (e.g. moving a class, bulk change) returns a **pending action** the client must confirm before execution. Execution happens either in the client (as a normal rules-checked Firestore write) or in the Worker using the user's forwarded ID token; in both cases Firestore rules are the final authority, and the Worker never has unrestricted DB access. Executions are logged to D1 and to `toolExecutions`.
- **Context control:** the user chooses which documents are AI-readable (`aiAccess: allowed|blocked` per doc/folder, default *blocked for Personal/Important Documents*). Retrieval is keyword (Firestore + client-built inverted index, see search) with page citations; embeddings later.
- Keys: Worker secrets (`wrangler secret`), never in the repo or any client bundle. Clients never receive the Gemini key. Free-tier Gemini data may be used by Google to improve products, so the AI-access gating above matters; sensitive documents stay blocked by default.

## Search

v1: per-user lightweight index of tokens in `searchIndex/{docId}` (title, folder path, tags, summary, per-page text prefix stems) queried with `array-contains-any`, ranked client-side; plus local full-text over cached data (SQLite FTS on Android, MiniSearch on web). v2: embeddings stored per chunk with Firestore vector search. Firestore has no native full-text; a hosted search service is deliberately deferred (ADR-06).

## Wellbeing (M7)

- Android: `UsageStatsManager` via `PACKAGE_USAGE_STATS` special access (user grants in Settings). Aggregated per app per day on device and synced as daily rollups; no screen content, keystrokes or notifications are read. App limits implemented as reminders/notifications, not forced blocking (blocking needs Accessibility Service, which Play restricts and Orbive-style permissions we do not want here).
- Extension: `tabs`/`webNavigation` to attribute active-tab time per domain; rules engine with `declarativeNetRequest` dynamic rules for blocking and content scripts for hiding Shorts/recommendations. YouTube is classified by URL: `music.youtube.com` (allowed by default), `/shorts/*`, `/watch`, home/feed; each independently configurable. Browser limitation: only the active tab's URL/title is visible; Incognito needs explicit user enablement; the service worker can be suspended, so time is accumulated from event timestamps, not timers.
- Focus session: doc `state/focus` {taskId|courseId, endsAt, rules}. Extension and desktop apply rules while `endsAt` is in the future, and fail open when offline for > N hours, with the failure visible.
- Desktop active-window tracking (X11 via `xdotool`/`x11rb`; Wayland generally blocks it) is optional, off by default, and documented as unreliable on Wayland.

## Gmail (M8)

Scope `gmail.readonly` only, authorisation-code flow with PKCE on the backend; refresh token encrypted (AES-GCM, key-encryption key as a Worker secret) in a D1 table the clients cannot reach; incremental sync via `history.list`; classification is rules first (sender domain, labels, keywords) then Gemini on **subject + snippet/trimmed body** only. Gmail restricted scope requires Google OAuth verification for public use; for a single personal account, test-mode (100 users, 7-day refresh-token expiry while in "Testing") is workable but the 7-day expiry is a real annoyance, noted in risks.

## API surface (Cloudflare Worker, JSON over HTTPS; versioned `/v1`)

| Route | Purpose |
|---|---|
| `POST /v1/ai/chat` | assistant turn: text and/or pending actions |
| `POST /v1/ai/confirm` | execute a confirmed pending action |
| `POST /v1/ai/parse-task` | NL → task draft (deterministic parser runs first on the client) |
| `POST /v1/ai/interpret` | pages → structured draft (timetable/syllabus/assignment/summary) |
| `POST /v1/ai/plan-day` | conflict-free day plan (conflict check is deterministic; AI only ranks/explains) |
| `GET /v1/ai/usage` | remaining daily budget, model in use |
| `POST /v1/blobs/upload-url`, `/download-url`, `DELETE /v1/blobs/:key` | presigned R2 URLs after type/size/quota checks |
| `POST /v1/gmail/connect`, `GET /v1/gmail/callback`, `POST /v1/gmail/sync`, `POST /v1/gmail/disconnect` | OAuth + sync |
| `POST /v1/push/notify-devices` | optional FCM data push to the user's other devices |
| `POST /v1/account/purge-blobs` | deletes the user's R2 prefix during account deletion |
| cron | retention, Gmail poll (within the 5-trigger limit) |

Every route: Firebase ID-token verification (signature, `aud`, `iss`, expiry), zod-validated input, per-user rate limit (D1 counter), request-size cap, structured logs with no document contents, CORS locked to the Kairo origins. App Check verification is added on the web/Android clients where the free SDKs support it.

Because Firestore is accessed directly by clients, **Firestore rules become the integrity layer** for user data (field types, enums, immutability). Rules cannot express every cross-document invariant (e.g. "syllabus is immutable once confirmed" is expressible; "no overlapping timetable entries" is not), so such invariants are enforced by the shared domain library in each client and re-checked by the Worker for AI-originated actions.

## UI/design

One token set (colour, type, spacing, radius) defined in `packages/contracts/design-tokens.json`, compiled to CSS variables (web, extension, desktop) and a Dart `ThemeData`. Android bottom nav: Home, Planner, Tasks, Vault, Insights, with the AI assistant as a persistent action; Academics, Goals, Email and Settings under a "More" drawer. Light and dark themes. Every screen implements loading/empty/error/offline/permission states from shared patterns.
