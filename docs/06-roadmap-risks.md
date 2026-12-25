# 06. Roadmap, risks and open decisions

## Roadmap

Each phase ends with its acceptance workflow demonstrated on real clients and the relevant automated tests green. A phase is not complete because its UI exists.

| Phase | Deliverable | Exit criteria | Est. (solo) |
|---|---|---|---|
| 1 Foundation | Repo, contracts + `ApiClient`/`BlobStore`/`PushSender` interfaces, **Spark** Firebase project (Auth, Firestore, Hosting, FCM only) + emulators, rules + rules tests, Worker skeleton (ID-token verify, rate limit, D1), design tokens, logging, CI incl. a guard that fails if `functions`/`storage` appear in `firebase.json`, sync primitives (ids, tombstones, device registry), write-budget guard | Rules tests pass incl. cross-user denial; Worker rejects bad/foreign tokens; sign-in on web + Android; offline create → sync verified in emulator | 3-4 wks |
| 2 Core | Tasks, dashboard, academics + manual timetable, **native reminder engine** | W3 passes on a real phone: closed-app notification, complete/snooze from notification, reboot recovery, web-complete cancels alarm (via client batch + reconcile, no trigger) | 5-7 wks |
| 3 Vault | Upload to `BlobStore` (local first, R2 opt-in once B1 resolved), client-side extraction pipeline, timetable extraction, library, notes, syllabus plan, PDF export | W1 and W2 pass on real documents; OCR accuracy measured on user's samples; Firestore write/read use measured against Spark budget | 6-8 wks |
| 4 AI + Gmail | Worker AI routes, provider layer, tools, pending-action confirmations, search + citations, planner, Gmail | W4 and W6 pass; quota/backoff tested with simulated 429s | 4-5 wks |
| 5 Productivity | Android usage, MV3 extension, focus mode, YouTube rules | W5 passes in Chrome and Edge | 3-4 wks |
| 6 Linux | Tauri companion | W7 passes on real Ubuntu; RAM/CPU measured | 3-4 wks |
| 7 Hardening | Security review, perf, device matrix, store/deploy config, docs | Full workflow sweep, known-limitations doc final | 2-3 wks |

Total realistic estimate: roughly 6-8 months solo (Spark-first adds about a week in Phase 1 for the Worker, adapters and budget guard, and removes Functions work later). Suggested first vertical slice inside Phase 2 is **task → reminder → native notification → action → sync**, because it carries the highest technical risk and the brief's most critical requirement.

## Risk register

| # | Risk | Likelihood / impact | Mitigation |
|---|---|---|---|
| R1 | OEM battery managers (Vivo/Xiaomi/Oppo) kill alarms | High / High | Exact alarms, boot receiver, health screen with battery/autostart guidance, periodic reconcile; test on the user's real device; document that force-stopped apps cannot receive alarms |
| R2 | OCR quality on photographed/complex timetables | High / Med | Deterministic layout step, confidence + review UI, never auto-save, benchmark gate |
| R3 | Gemini free-tier quota, model changes | High / Med | Config-driven models, caching, chunking, backoff, manual retry, provider interface |
| R4 | Gmail restricted scope verification; 7-day refresh-token expiry in testing mode | High / Med | Single-user testing mode first; reconnect prompt; verification only if distributing |
| R5 | Wayland limits global shortcut, always-on-top, active-window tracking | High / Med | X11 session recommended, tray fallback, documented |
| R6 | MV3 service worker suspension breaks timing | Med / Med | Event-timestamp accounting, `chrome.alarms`, persisted state |
| R7 | **Spark Firestore quota (20K writes, 50K reads/day) exhausted → sync stops (no overage billing)** / no full-text search | Med / High | Write-budget guard, debounced autosave, daily rollups, scoped listeners, cache-first reads; measure in emulator and on device each phase; see 07 §3 |
| R12 | R2 may need a card on file; no hard spend cap | Med / Med | Verify at signup; per-user caps in Worker; local-only `BlobStore` as default; alternatives in 07 §4 |
| R13 | No Firestore triggers → stale reminders if a client skips the batch | Low / Med | Same-batch writes, reconcile cancels reminders of completed tasks, device re-check on firing |
| R14 | Worker free limits (100K req/day, 10 ms CPU) | Low / Med | Rate limits, request caps, no heavy compute on Worker |
| R15 | Audit log not tamper-proof for client actions | Med / Low | D1 audit for Worker actions; documented limitation |
| R16 | Accidental billing enablement | Low / High | Never enable; CI guard; no `firebase init functions/storage` |
| R8 | Sync conflicts and duplicate reminders | Med / High | Deterministic ids, field-level updates, tombstones, idempotent reconcile, property tests |
| R9 | Scope: five clients, one developer | High / High | Strict phase gates; vertical slices; shared contracts and UI package |
| R10 | Prompt injection via documents/emails | Med / High | Data-delimiting, read-only tool restrictions during untrusted processing, confirmations |
| R11 | Rich text + math parity across Flutter and web | Med / Med | Shared ProseMirror JSON format, Phase 3 spike |

## Open decisions (need your approval before Phase 1)

- **D1 Billing: resolved.** Spark-first. Blaze is **not** enabled; I will not enable it or any paid Cloudflare plan without your explicit approval. If a feature truly needs Blaze I will explain why and list alternatives first (07 §6).
- **D1a Blob storage.** Cloudflare R2 may require a payment method even on the free allowance (unverified). Choose: (a) check at signup and use R2 if no charge is possible without exceeding free limits and you accept a card on file; (b) start **local-only blobs** (files stay on the uploading device; text and metadata still sync) and add R2 later; (c) another no-card provider. **Recommendation: start with (b), decide R2 after you check signup.**
- **D2 Name and package.** Kairo / `com.kairo.app`. Confirm, or pick another.
- **D3 Web hosting.** Firebase Hosting (Spark, 360 MB/day transfer is ample for one user). Confirm.
- **D4 Git.** Create `kairo/` as its own git repo (recommended; separate from Orbive).
- **D5 Test devices.** Which physical Android phone (model/OEM, Android version) is the notification test device? Is a real Ubuntu install acceptable for Linux testing (WSL2 cannot validate tray/global shortcuts reliably)?
- **D6 Toolchain.** Install Rust (rustup) and verify the Android SDK when Phase 1 starts.
- **D7 Sample data.** Provide a real timetable screenshot/PDF and syllabus PDF for OCR benchmarking (private, out of the repo).
- **D8 Accounts.** New Google/Firebase project (Spark) and a Cloudflare account. Creating them needs your login; I will not create accounts or enter billing details.
