# 09. Free-platform plan (Vercel, Render, Supabase, Firebase, GitHub)

Date: 2026-12-25. Constraint from the owner: **everything stays on free tiers; no paid service, no card-gated service without explicit approval.** Limits below were looked up on this date; they change often, so re-check before depending on a number.

## 1. Verdicts on the proposed stack

| Piece | Verdict | Why |
|---|---|---|
| Firebase Auth + Firestore + FCM (Spark) | Keep | Free, already built and tested |
| **Firebase Storage** | **Not free any more** | Since Oct 2024 a new default bucket needs the Blaze plan, and existing Spark buckets were cut off on 2026-02-03. Do not use. [Firebase FAQ](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024) |
| **Supabase Storage** (replaces it) | Use | Free plan: 1 GB files, 500 MB database, 5 GB egress. Free projects **pause after 7 days without activity** and must be unpaused by hand, so a keep-alive is needed. [Supabase pricing](https://supabase.com/pricing) |
| Vercel (web hosting + short API routes) | Use | Hobby plan, function limit 300 s. **Hobby is non-commercial only**; ads, affiliate links or donations count as commercial. Fine for personal use. [Vercel Hobby](https://vercel.com/docs/plans/hobby) |
| Render (heavy OCR/AI jobs) | Use, with limits | Free web services **sleep after 15 min** and take about a minute to wake; 750 instance-hours per month; the filesystem is wiped on every restart; **free Postgres expires after 30 days** (do not use it). [Render free](https://render.com/docs/free) |
| Gemini API (free tier) | Use, expect 429s | Limits are not published in the docs, only in AI Studio, and were cut sharply in late 2025. Free-tier prompts may be used by Google to improve products, so no sensitive documents. [Rate limits](https://ai.google.dev/gemini-api/docs/rate-limits) |
| Cloudflare R2 | Skip | Needs a payment method on file; not enrolling without approval |
| GitHub Actions (Windows + Linux builds) | Use | Public repos: free. Private repos: 2,000 min/month on the Free plan, Windows minutes count double. GitHub may be moving to a dollar-based allowance; check Settings → Billing. [GitHub docs](https://docs.github.com/en/billing/concepts/product-billing/github-actions) |

## 2. One login across everything

**Firebase Auth is the single identity provider.** Every client signs in with it (Android, web, extension, desktop). Backends never see passwords; they receive a Firebase **ID token** and verify it.

- **Vercel/Render API:** verify the token against Google's public keys (`securetoken.google.com`, JWKS). No service-account key needed, so no secret to leak. Reject anything without `aud == projectId` and a valid signature.
- **Supabase:** Supabase can accept Firebase ID tokens as a third-party auth provider, so Row Level Security can use the Firebase `uid`. Needs checking against the live docs and the free-plan limits before relying on it. Fallback: the backend uploads files to Supabase with its own key and hands out short-lived signed URLs.
- Firestore stays the source of truth for tasks, schedule, goals and reminders. Supabase holds **only** files and search data.

```
Android / Web / Extension / Desktop
        │  Firebase ID token
        ├──► Firestore (Spark)            tasks, schedule, goals, reminders (offline-first)
        ├──► Vercel  /api/*               short calls: token check, signed uploads, Gemini proxy
        │        └──► Render worker       OCR / PDF / long AI jobs (sleeps; client retries)
        └──► Supabase Storage             uploaded files (private bucket, signed URLs)
```

## 3. What each platform runs

- **Vercel:** the React web app, plus `/api` routes: `GET /health`, `POST /ai/chat`, `POST /schedule/extract` (starts a job), `POST /files/sign` (signed upload URL). Gemini key lives in Vercel env vars, never in clients.
- **Render:** one small Node service for jobs that exceed a request: PDF text extraction, image OCR fallback, timetable extraction. Because it sleeps, clients call `/health` first, show "waking up", and retry. Job state is written to Firestore (`jobs/{id}`), not to Render's disk.
- **Supabase:** a private `vault` bucket. A weekly GitHub Actions job pings it so the project never pauses.
- **OCR strategy (cheapest first):** on-device first (ML Kit on Android, Tesseract.js in the browser) so most images never leave the device; Gemini vision for hard cases like timetables; Render only for PDFs and batches.
- **"Get my schedule into the app":** upload a timetable photo or PDF → OCR/Gemini returns structured rows → the user **reviews and confirms** each row → rows are written as normal `timetableEntries`/`academicEvents`, so reminders work unchanged. Nothing is saved without confirmation.

## 4. Clients

| Client | Tech | Build and ship |
|---|---|---|
| Android | Flutter + Kotlin (done) | APK via GitHub Actions; Play Store later is a separate decision |
| Web | React (done) | Vercel, auto-deploy from `main` |
| Browser extension | Manifest V3 (Edge/Chrome), TypeScript, shares `packages/contracts` | Zip artifact from Actions; load unpacked. Web Store has a one-time fee, not paid without approval |
| Windows `.exe`/`.msi` | **Tauri** wrapping the web app (Rust installed here) | Built locally and in Actions (`windows-latest`) |
| Linux `.AppImage`/`.deb` | Same Tauri project | **Built only in Actions** (`ubuntu-22.04`); cannot be built on this Windows machine |
| Releases | GitHub Releases | Tag `v*` triggers builds and attaches installers |

Desktop reminders: Tauri notification plugin plus a background scheduler while the app runs. A closed desktop app cannot fire reminders without a startup service, which comes later. Installers are unsigned, so Windows SmartScreen will warn; signing costs money.

## 5. Risks to accept

1. Render cold starts (about a minute) make OCR feel slow on first use.
2. Gemini free quota can disappear or shrink without notice; every AI feature must degrade gracefully.
3. Supabase pauses after 7 idle days; mitigated by the weekly ping, but not guaranteed.
4. Vercel Hobby forbids commercial use. If Kairo is ever sold or monetised, hosting must move.
5. Firebase Auth/Firestore remain the single point of failure for login and sync.

## 6. Build order

1. Real Firebase project: deploy rules and indexes, switch web and Android to real config (**blocked on owner's Firebase setup**).
2. Push to GitHub; add Actions: web tests, rules tests, Android debug APK, Spark guard.
3. Deploy web to Vercel.
4. Browser extension (quick add, today list, popup sign-in).
5. Tauri desktop app; Windows build here, Linux build in Actions; release workflow.
6. Vercel API + Firebase token verification; Gemini proxy.
7. Supabase bucket, signed uploads, keep-alive.
8. Render OCR worker and schedule-import review screen.
