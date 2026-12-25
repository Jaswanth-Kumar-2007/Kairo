# 07. Spark-first vs Blaze: decision, quotas and cost analysis

Status: **Spark-first adopted** (requested by the owner). No billing is activated on any provider without explicit approval.

Quota figures were checked on 2026-12-25 against the official pages listed at the end. Quotas change; **re-verify each in the console before relying on it**, and treat the numbers below as the planning baseline, not a guarantee.

## 1. Comparison

| Concern | Blaze (original) | Spark-first (adopted) |
|---|---|---|
| Recurring cost | Pay-as-you-go; expected ≈ $0 at personal scale, but unbounded if misused | $0 by design; **Spark hard-stops a product when its free quota is hit** (no overage bill) |
| Billing account | Required (card) | Firebase: none. Cloudflare Workers/D1/KV: account, no card for free plan. **R2: see risk B1** |
| Backend logic | Cloud Functions (triggers, callables, scheduler) | Cloudflare Worker (HTTP + cron). **No Firestore triggers** |
| Files | Firebase Storage (Blaze-only for new buckets) | R2 behind `BlobStore` |
| Secrets | Secret Manager | Worker secrets |
| Server-only state | Firestore server-only collections | D1 |
| Integrity enforcement | Functions can re-validate every write | Firestore rules + shared client domain library; Worker validates AI-originated actions |
| Audit trail | Trusted (server-written) | Best-effort for client actions; trusted for Worker actions |
| Vendor surface | One vendor | Two (Google + Cloudflare) |
| Migration effort later | n/a | Add two adapter implementations; no screen/domain rewrite (by design, see §5) |

What Spark-first loses, honestly: reactive server triggers, trusted server-side audit, and one-vendor simplicity. What it keeps: everything the brief requires, with the same user-visible behaviour. The reminder engine was already device-owned, so it is unaffected.

## 2. Free-tier quotas and limits (planning baseline)

### Firebase Spark

| Product | Limit | Kairo impact |
|---|---|---|
| Firestore (Standard) | 1 GiB stored, **20K writes/day, 50K reads/day**, (20K deletes/day per Google's published table) | The binding constraint. Budget below |
| Firestore doc size | 1 MiB hard; ≤ 20K field writes/sec/doc irrelevant at our scale | Pages ≤ 100 KB, notes ≤ 64 KB |
| Hosting | 10 GB stored, **360 MB/day** transfer | Web app bundle ~1-2 MB; fine for personal use. Do not host user files here |
| Authentication | Free; **3,000 daily active users** cap on Spark for most providers; **SMS/phone sign-in is not available on Spark**; OIDC/SAML capped | Use Google sign-in and/or email link. No phone auth |
| FCM | No-cost | Data messages only |
| Cloud Storage | **Not available without Blaze** | Replaced by R2 |
| Cloud Functions | **Not available without Blaze** | Replaced by Worker |
| Emulator suite | Free, local | Used for all development and rules tests |

**Overage behaviour:** exceeding a Spark quota disables that product until the month/day resets. For Firestore, that means **the app stops syncing** (offline persistence keeps working locally, writes queue). This is a *service-continuity* risk, not a *billing* risk; see mitigations.

### Cloudflare (free plans)

| Product | Limit | Kairo impact |
|---|---|---|
| Workers | **100K requests/day**, **10 ms CPU/request**, 50 subrequests/request, 5 cron triggers/account | Network waiting (Gemini, Firestore REST, R2) does not count as CPU. JWT verify + zod + JSON stay well below 10 ms; **no OCR/PDF parsing/WASM on the Worker**. Chunked AI calls ≈ 1 request each |
| D1 | 5M rows read/day, 100K rows written/day | Rate-limit/usage/cache rows only; ample |
| KV (optional) | 100K reads/day, **1K writes/day** | Avoid for counters; use D1 |
| R2 | **10 GB-month storage, 1M Class A (write/list), 10M Class B (read)/month, free egress** (Standard class) | Fits a personal vault (see §3). Class A is the one to watch: multipart/listing. Deletes are free |

### Gemini API (free tier)

Free-tier limits are **per model, per project**, reset daily (Pacific midnight) and **change without notice**; community reports show models gaining and losing free quota. Therefore: no number is hard-coded; the Worker reads configured model ids, surfaces provider 429s to the user, caches aggressively, and the app shows "AI quota reached" with manual retry. Free-tier prompts may be used by Google to improve its products, which is why sensitive documents default to AI-blocked.

## 3. Budgets (worked estimates for one active user)

Firestore writes per day (limit 20,000):

| Activity | Writes/day (heavy day) |
|---|---|
| 40 task creates/edits (each also touches ≤ 3 reminder docs, deterministic ids) | ~200 |
| Notes autosave (debounced to 1 write/10 s while editing; ~1 hour editing) | ~360 |
| Reminder deliveries/acks (device) | ~100 |
| Focus sessions + interruptions | ~50 |
| Usage rollups (1 per app/domain per day, ~60 entries, once daily) | ~60 |
| One 100-page document import (pages + job + meta) | ~120 |
| Email summaries (≈30) | ~30 |
| Sync/device heartbeats | ~20 |
| **Total** | **≈ 1,000-2,500 typical; < 5,000 worst realistic** |

Reads (limit 50,000/day) are dominated by listeners re-attaching after cold start. Mitigation: offline cache on, scoped listeners (today/this-week windows, not whole collections), `Source.cache` first for static data, pagination, no listener on `pages/*`. Estimated 5K-15K/day.

Storage: Firestore 1 GiB holds roughly 200,000+ pages of text at 5 KB, far more than needed. R2 10 GB ≈ 400 syllabus-sized PDFs at 25 MB worst case or thousands at typical 1-3 MB sizes. App-enforced per-user cap: **8 GB** (leaves headroom), 25 MB/file.

**Client write-budget guard:** the app estimates daily writes, warns at 70%, defers non-essential writes (re-indexing, rollups, history) at 85%, and shows a visible banner if Firestore reports `resource-exhausted`.

## 4. Billing risks and mitigations

| # | Risk | Mitigation |
|---|---|---|
| B1 | **R2 may require a payment method on the Cloudflare account even for the free allowance.** I could not confirm this from the docs searched; check at signup. If a card is required, R2 does not satisfy "no billing". R2 has no hard spending cap, so overage would be billed | Cap per-user bytes/ops in the Worker well below free limits; set Cloudflare billing notifications; or choose a no-card alternative (below) |
| B2 | Spark Firestore quota exhausted → sync stops until reset | Write budget guard, rollups, debounced autosave, scoped listeners; reminders keep working offline |
| B3 | Worker free plan 100K requests/day exhausted (error 1027) | Per-user/route rate limits; client batching; AI features degrade, core app unaffected |
| B4 | Worker 10 ms CPU exceeded on large JSON | Request size caps (≤ 256 KB), chunking on client, no heavy parsing server-side |
| B5 | Accidentally enabling Blaze via a console prompt or a CLI feature (e.g. `firebase init storage/functions`) | Documented rule: never run those; CI check that `firebase.json` has no `functions`/`storage` keys; project stays on Spark until you approve |
| B6 | Gemini free-tier quota or terms change | Provider interface; model ids in config; graceful degradation to deterministic features |
| B7 | Free-tier terms changes by Google/Cloudflare | Adapters + export tool keep us portable |

### Blob storage alternatives (if B1 blocks R2)

| Option | Free allowance (verify) | Notes |
|---|---|---|
| Cloudflare R2 | 10 GB, free egress | Preferred technically; B1 uncertainty |
| Supabase Storage | ~1 GB on free project | Separate auth (use signed URLs minted by the Worker); projects pause when idle |
| Backblaze B2 | ~10 GB | S3-compatible; egress limits; account verification requirements to check |
| **Local-first only** | Device storage | Files stay on the device that uploaded them, extracted text and metadata still sync via Firestore; other devices see the text, summary and a "file on <device>" marker. Zero cost, weaker cross-device file access |

`BlobStore` is an interface with `R2BlobStore`, `LocalBlobStore` (always present as cache/offline layer) and later `FirebaseStorageBlobStore`. Starting with `LocalBlobStore` + R2 as an opt-in remote is the lowest-risk path while B1 is unresolved.

## 5. Migration path to Blaze (no rewrite)

1. Clients depend only on `ApiClient`, `BlobStore`, `PushSender`, and deterministic domain code (in `packages/contracts` and per-platform adapters).
2. Add `CloudFunctionsApiClient` (same request/response zod schemas as Worker routes; Functions use `onCall`/`onRequest` wrappers around the **same handler modules**, which are written runtime-agnostic: standard `fetch`, WebCrypto, no Workers-only APIs in `core/`).
3. Add `FirebaseStorageBlobStore`; a one-off script copies R2 objects to Storage keeping the same key layout and updates nothing in Firestore (metadata holds only `blobKey`).
4. Move Firestore triggers into Functions (reminder regeneration/cancellation, audit) and keep client-side logic as a fallback.
5. Move D1 tables to Firestore server-only collections or keep D1.
6. Flip config. **Only after your explicit approval to enable billing.**

## 6. Features that genuinely benefit from Blaze (nothing blocks the core)

| Feature | Spark-first approach | What Blaze would add |
|---|---|---|
| Server OCR for clients that cannot OCR | Not provided; client OCR only | Server Tesseract/Document AI (also needs a heavier runtime, not just Functions) |
| Trusted audit log | D1 for Worker actions; client log best-effort | Server-written audit for all writes |
| Instant cross-device reminder cancel when a device is offline-then-online | Reconcile on open/FCM/15-min WorkManager | Trigger-driven push; marginal gain, since the device-side check on firing already guards it |
| Large-scale semantic search | Deferred (client-side or Worker embeddings w/ small corpus) | Vector search + scheduled embedding backfill |
| Firebase Storage rules unified with Auth | Worker-issued presigned URLs | Native rules-based access |

If any of these becomes necessary I will state why and list alternatives before implementing, and I will not enable billing myself.

## Sources (checked 2026-12-25)

- Firebase pricing plans: https://firebase.google.com/docs/projects/billing/firebase-pricing-plans
- Firebase pricing: https://firebase.google.com/pricing
- Cloud Storage for Firebase billing requirement: https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024
- Firebase Auth limits: https://firebase.google.com/docs/auth/limits
- Cloudflare R2 pricing: https://developers.cloudflare.com/r2/pricing/
- Cloudflare Workers limits: https://developers.cloudflare.com/workers/platform/limits/
- Cloudflare D1 limits: https://developers.cloudflare.com/d1/platform/limits/
- Gemini API rate limits: https://ai.google.dev/gemini-api/docs/rate-limits
