# Environment variables and accounts: what goes where

Rule: **public identifiers may be in client builds; secrets only on the server (Vercel/Render env) and in your local root `.env`.** `.env`, `*.local` and `google-services.json` are git-ignored. Never paste a secret into chat, an issue or a commit.

## Variables Kairo actually reads

| Variable | Secret? | Set in | Used by |
|---|---|---|---|
| `FIREBASE_PROJECT_ID` | No | root `.env`, Vercel, Render | `/api` and worker token verification |
| `VITE_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_APP_ID` | No (public ids) | root `.env`, Vercel, `web/.env.production.local`; GitHub **Variables** `FIREBASE_API_KEY/AUTH_DOMAIN/PROJECT_ID/APP_ID` for release builds | web, extension, desktop |
| `GEMINI_API_KEY` | **Yes** | root `.env`, Vercel (sensitive), Render | schedule import |
| `GEMINI_MODEL` | No | root `.env`, Vercel, Render (`gemini-3.5-flash-lite`) | model name |
| `SUPABASE_URL`, `SUPABASE_BUCKET` | No | root `.env`, Vercel | vault file storage |
| `SUPABASE_SECRET_KEY` | **Yes** (full storage access; the new `sb_secret_...` key, replacing the legacy service-role key. The legacy name `SUPABASE_SERVICE_ROLE_KEY` is still accepted) | root `.env`, Vercel (sensitive) | vault file storage |
| `CRON_SECRET` | Vercel only (sensitive, 16+ chars; already set) | Vercel | protects `/api/cron/keepalive`, which Vercel Cron calls every 3 days to keep the free Supabase project from pausing. Without it the endpoint refuses everyone |
| `VITE_OCR_WORKER_URL` | No | Vercel, `web/.env.production.local` | web: files over 3 MB go to the Render worker |
| `VITE_API_BASE` | No | `web/.env.production.local` for the **extension and desktop** builds (the Vercel URL). Empty for the web app (same origin) | extension, desktop |
| `VITE_WEB_URL` | No | `web/.env.production.local` | extension "Open app" |
| `VITE_ENABLE_GOOGLE` | No | Vercel | Google sign-in button (off until the provider is enabled in Firebase) |
| `VAULT_QUOTA_BYTES` | No | Vercel (optional) | per-user vault cap, default 50 MB |
| `FIREBASE_AUTH_EMULATOR_HOST` | No | **Local only.** Ignored when `VERCEL_ENV=production` | local `/api` |

Removed because nothing reads them: `DATABASE_URL`, `DIRECT_URL` and the Supabase DB password (Firestore is the database; Supabase is used for file storage only), `OCR_WORKER_URL`, `OCR_WORKER_SHARED_SECRET` (the worker authenticates users with their Firebase token), `GOOGLE_OAUTH_*` (Gmail is not built). They are all retrievable from the Supabase/Google dashboards if a feature needs them later.

## Local development

```
npm run emulators            # Auth + Firestore
npm run dev -w @kairo/api    # /api on :8787 (reads ../.env). KAIRO_FAKE_GEMINI=1 and KAIRO_FAKE_SUPABASE=1 run without keys
npm run web:dev              # web on :5173, proxies /api to :8787
```

Live smoke scripts (use the real keys, cost a little free quota, clean up after themselves): `api/_dev/live.ts` (Gemini text), `api/_dev/live-img.ts <png>` (Gemini image), `api/_dev/live-vault.ts` (Supabase storage via the real endpoints). Run with `npx tsx _dev/<file>` from `api/`.

## Deployed

- Web + `/api`: Vercel project `kairo` (Node 24, `package.json` engines). Root directory = repo root.
- OCR worker: Render blueprint `render.yaml` (free plan, sleeps after 15 idle minutes, first request ~1 min).
- Firestore rules/indexes: `npx firebase-tools@14 deploy --only firestore:rules,firestore:indexes --project kairo-assistant-74987`.
- Storage: Supabase private bucket `kairo-files` (12 MB cap, type allowlist). Free tier pauses after 7 idle days.

## Known limits

- Vercel Hobby: 4.5 MB request body (hence 3 MB on `/api/schedule/extract`; larger files, up to 12 MB, go to the Render worker). Vault uploads go straight from the browser to Supabase through a signed URL, so they are not limited by Vercel. Non-commercial use only.
- Gemini free tier: limits are not published stably and can change; a 429 is shown as "quota used up".
- A deleted vault file's signed link can keep working from the CDN cache for up to its 2-minute life.

## Your own Gemini key (per app)
Each client can use a personal Gemini key instead of the shared server key (`GEMINI_API_KEY` on Vercel/Render): Settings → "AI key (optional)". The key is saved only in that app's local storage (web/desktop `localStorage` `kairo.geminiKey`, Android `shared_preferences`), is sent in the `x-gemini-key` header on assistant and import requests only, and is never written to Firestore or logs. The desktop app has its own storage, so it keeps its own key. If the key is rejected the API answers `400 bad_key`; if its quota is used up, a specific "your key has no quota left" message.

## Test account on the live project
`kairo.tester@example.com` exists in project `kairo-assistant-74987` for manual testing (its password is not in this repository). Delete it from Settings → Delete account or in the Firebase console when no longer needed.
