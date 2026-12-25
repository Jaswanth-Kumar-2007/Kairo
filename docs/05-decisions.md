# 05. Technology decisions

Each choice notes why it is needed and what was rejected.

**ADR-01 (revised) Firebase on Spark: Auth, Firestore, Hosting, FCM. Functions and Storage are not used.** Firestore gives offline sync, realtime and rules with the least custom infrastructure. *Rejected:* Supabase/Postgres (stronger queries and FTS, but offline sync would have to be hand-built on every client). The original decision to use Blaze (Functions + Storage) is superseded by the owner's Spark-first requirement; full comparison in [07-spark-first-decision.md](07-spark-first-decision.md).

**ADR-11 Cloudflare Worker as the backend (free plan).** Hosts Gemini orchestration, token verification, presigned URLs, Gmail OAuth and optional FCM push. Chosen over alternatives because: 100K requests/day free, no cold-start penalty, secrets support, cron, D1 for server state, no card needed for Workers. *Rejected:* Vercel/Netlify functions (comparable, but D1 + R2 + cron under one account is simpler); a self-hosted server (ops burden, uptime). Constraint: 10 ms CPU per request on free, so the Worker only orchestrates; it never parses documents or runs OCR. Handler logic lives in runtime-agnostic `core/` modules to keep a Cloud Functions port trivial.

**ADR-12 Blob storage behind `BlobStore`.** R2 (10 GB free, free egress) as the remote, device-local store always present. R2's card requirement is unverified (see 07 §4 B1), so the app is built to work with local-only blobs and treat R2 as an opt-in remote.

**ADR-13 Worker uses the user's own ID token for Firestore access.** No admin credentials in the Worker, so Firestore rules stay the single source of authorisation. A FCM-send-only service account is the one optional exception.

**ADR-02 Flutter + Kotlin for Android.** Flutter for UI shared design; Kotlin for the scheduler, receivers, UsageStats. Typed bridge with **Pigeon** (already used in Orbive; avoids stringly-typed MethodChannels). *Rejected for scheduling:* a generic Flutter notification plugin as the core: it cannot own delivery-state tracking, action handling with the app dead, or Room-backed reboot recovery to the standard required. It may still be used for trivial display on other platforms.

**ADR-03 React + TypeScript + Vite (web, extension UI, Tauri UI).** One UI codebase shared by three clients through a shared component package. *Rejected:* Next.js (SSR unneeded for an authenticated app).

**ADR-04 Client-side extraction first.** pdf.js for text layers; ML Kit Text Recognition (on-device, free, no network, Android) and tesseract.js (WASM, web/desktop). Server-side OCR is impossible on a free Worker (10 ms CPU) and was awkward in Cloud Functions anyway; ML Kit is more accurate than Tesseract on phone photos and needs no data upload. Trade-off: weaker on complex tables, hence the deterministic coordinate-based layout step and the review UI. There is no server fallback; a client that cannot OCR delegates to another client. A benchmark on the user's real timetable images gates the final OCR choice (task in Phase 3 plan).

**ADR-05 Gemini behind a provider interface.** Model names are config, validated against the live model list; JSON response schemas; caching and budgets. No assumption of PDF upload support.

**ADR-06 No dedicated search service in v1.** Keyword index + local FTS covers the stated queries at personal scale. Embeddings and Firestore vector search are the planned upgrade. Adding Algolia/Typesense now would be a dependency without proven need.

**ADR-07 Tauri for desktop.** Small footprint (system WebView, Rust core). Needs `webkit2gtk` on Ubuntu; tray via the official plugin; floating orb is a transparent always-on-top window, which behaves differently on Wayland vs X11 (always-on-top and global shortcuts are restricted on Wayland; documented, X11 session recommended or fallbacks via tray). *Rejected:* Electron (150MB+ RAM idle).

**ADR-08 Contracts package with zod.** One schema definition, runtime validation on server, generated JSON Schema for Dart/Rust. Prevents drift across five clients.

**ADR-09 Rich text editor: TipTap (ProseMirror) on web/desktop; Flutter side uses `flutter_quill` or a WebView-hosted TipTap.** Decision deferred to a spike in Phase 3, because math (KaTeX) and a shared document format across clients is the hard part; the stored format is ProseMirror JSON regardless.

**ADR-10 RRULE for recurrence.** Standard, parseable on all platforms (`rrule` for TS, `rrule` for Dart; small Kotlin parser for the native scheduler limited to the supported subset: daily/weekly/monthly + interval + BYDAY).

New dependencies are added per phase with a one-line justification in the PR/commit that introduces them.
