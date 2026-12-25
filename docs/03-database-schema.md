# 03. Database schema (Firestore)

All user data lives under `users/{uid}/…`. High-volume data is always its own collection, never an array in a parent doc. Common fields on every doc: `schemaVersion, createdAt, updatedAt, rev, deletedAt?, lastWriterDeviceId`.

| Collection (under `users/{uid}`) | Key fields / notes |
|---|---|
| `profile` (doc) | displayName, timezone, locale |
| `preferences/main` | notification prefs, quiet hours, dashboard layout, AI access defaults, retention days |
| `categories/{id}` | name, parentId, color, system flag (the 8 built-ins + custom) |
| `tasks/{id}` | title, description, categoryId, subcategory, priority, status, startAt, dueAt, estimateMin, spentMin, recurrence (RRULE string + tz), progress, tags[], courseId?, goalId?, parentTaskId?, dependsOn[] (≤20), reminderConfig, completedAt |
| `tasks/{id}/links/{linkId}` | {type: note\|document\|course\|goal, targetId}, explicit edges, no unbounded arrays |
| `goals/{id}` | category, title, deadline, parentGoalId?, kind: goal\|milestone\|project, progress (derived), status |
| `goals/{id}/history/{id}` | progress snapshots |
| `semesters/{id}` | name, start, end, current |
| `courses/{id}` | semesterId, code, name, credits, faculty, syllabusId? |
| `timetableEntries/{id}` | courseId?, title, kind: lecture\|tutorial\|lab\|break, weekday, startLocal, endLocal, tz, room, faculty, validFrom, validTo, sourceExtractionId?; `timetableExceptions/{id}` for cancellations/holidays/modifications |
| `assignments/{id}`, `exams/{id}` | courseId, dueAt/examAt, weight, status, venue |
| `attendance/{id}` | timetableEntryId, date, status |
| `notes/{id}` | title, bodyJson (rich-text AST), plainText (for search), folderId, tags[], links, aiAccess; `noteRevisions/{id}` |
| `folders/{id}` | name, parentId, path (materialised), space: vault\|notes |
| `documents/{id}` | name, folderId, mime, size, sha256, storagePath, currentVersion, tags[], description, favourite, kind (syllabus\|timetable\|…), status, aiAccess, summary?; `versions/{n}`; `pages/{n}` {text, source, confidence, boxesRef}; `chunks/{id}` (for retrieval) |
| `extractionJobs/{id}` | documentId, kind, state (queued\|processing\|needs_review\|confirmed\|failed), method (text\|ocr), draft, model, promptVersion, error |
| `syllabi/{id}` | original, immutable after confirm, tree of units/topics (subcollection `topics/{id}` with sourceRef) |
| `syllabusPlans/{id}` + `topics/{id}` | basedOn{syllabusId, rev}, selected, order, status, priority, notes, targetDate |
| `reminders/{id}` | targetType/targetId, fireAtUtc, tz, kind, state, snoozedUntil, dedupeKey (= deterministic id) |
| `deliveries/{reminderId_deviceId}` | state, deliveredAt, ackAt, failureReason |
| `focusSessions/{id}` | target, plannedMin, startedAt, endedAt, interruptions (count + subcollection), deviceId; `state/focus` active pointer |
| `usageApp/{yyyymmdd_package}` | minutes, opens (device-computed rollups) |
| `usageWeb/{yyyymmdd_domain}` | seconds, category |
| `integrations/{provider}` | status, scopes, connectedAt (no secrets here) |
| `emailSummaries/{id}` | messageIdHash, category, summary, deadlines[], actionItems[]; digest docs per day |
| `aiConversations/{id}/messages/{id}` | role, text, toolCalls, tokenCounts |
| `pendingActions/{id}`, `toolExecutions/{id}` | tool, args, risk, status, result; audit trail |
| `devices/{id}` | platform, name, fcmToken, lastSeenAt, appVersion |
| `activity/{id}` | capped client-visible feed of sensitive operations (authoritative audit is in D1) |
| `searchIndex/{docId}` | stems for keyword search |

**Server-only data is not in Firestore (Spark-first).** It lives in Cloudflare D1: `gmail_tokens(uid, enc_refresh_token, scopes, updated_at)`, `ai_cache(hash, response, expires_at)`, `ai_usage(uid, day, requests, tokens)`, `rate_limits(uid, route, window, count)`, `blob_usage(uid, bytes, objects)`, `audit(uid, ts, action, meta)`. If we migrate to Blaze these tables move to Firestore server-only collections or stay in D1, since access is only through the `ApiClient` interface.

**Blobs** (original files, layout JSON, exported PDFs, note attachments) live in R2 behind `BlobStore`; Firestore stores only `blobKey`, `size`, `sha256`, `mime`. Keys are `u/{uid}/d/{docId}/v{n}/{sha256}`, immutable; a new version means a new key.

**Firestore size budget (Spark: 1 GiB total, 20K writes/day, 50K reads/day).**
- Max doc 1 MiB (hard limit); we enforce ≤ 100 KB for `pages/{n}` and ≤ 64 KB for `notes.bodyJson` (larger notes split into `noteBlocks/{id}`).
- Extracted text is capped at 300 pages per document in Firestore; beyond that, only the first 300 pages are searchable and the rest stay in R2 layout JSON (shown to the user as "partially indexed").
- A 200-page PDF costs ~200 writes; a daily write budget guard in the client defers bulk work (re-indexing, usage rollups) when the day's estimated writes pass 70%.
- Usage rollups are written once per day per app/domain from the device (batched), not per event.
- Dropped from the Blaze design: Firestore `usage/{yyyymmdd}` AI counters, `auditLogs` as the authoritative log (audit moves to D1; Firestore keeps only a client-visible activity feed capped at 200 entries).

## Security rules (summary)

- `match /users/{uid}/{document=**}`: read/write only if `request.auth.uid == uid`.
- Per-collection overrides: `integrations` is read-only to clients (written through the Worker with the user's token only for non-secret status fields, see below); `deliveries` of other devices are read-only. Without Functions there is no trusted writer for `toolExecutions`/`activity`, so those are client-writable but append-only (`allow create` only, no update/delete) and not treated as tamper-proof.
- Field validation in rules (types, string lengths, enum membership, `schemaVersion`), immutable fields (`createdAt`, `sha256`), size caps on arrays.
- Blobs: no Firebase Storage rules apply. The Worker issues presigned R2 URLs only for the authenticated uid's key prefix, with allow-listed content types (png, jpeg, webp, pdf, docx, plain text), max 25 MB per file, and a per-user total cap; presigned URLs expire in minutes. Firestore rules are tested with the emulator (`@firebase/rules-unit-testing`) including cross-user denial; the Worker has its own tests for prefix isolation.

## Versioning and migration

- `schemaVersion` per doc; clients tolerate older and unknown fields.
- Additive changes need no migration. Breaking changes: bump version, ship a reader that handles both, run an idempotent batched migration function (resumable via a cursor doc), then retire the old reader a release later.
- Indexes are in `firebase/firestore.indexes.json` under version control.
- Relationships use ids, never copied names. Display-name denormalisation is allowed only with an owner field recording the source id.

## Why Firestore (and its cost)

Offline sync, realtime listeners and rules are exactly the needs here. Trade-offs: no full-text search, no joins (hence materialised paths and link docs), per-read pricing (hence rollups for usage data, pagination and listener scoping). Reassess if usage rollups or search outgrow it (ADR-06).
