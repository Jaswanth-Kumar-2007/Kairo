# Environment variables and accounts: what goes where

Rule: **public identifiers may be in client builds; secrets only on the server (Vercel/Render env) and in your local root `.env`.** `.env`, `*.local` and `google-services.json` are git-ignored. Never paste a secret into chat, an issue or a commit.

| Variable | Secret? | Where it must be set | Used by |
|---|---|---|---|
| `VITE_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_APP_ID` | No (public ids) | Vercel env; `web/.env.production.local` for local desktop builds; GitHub **Variables** `FIREBASE_API_KEY/AUTH_DOMAIN/PROJECT_ID/APP_ID` for release builds | web, extension, desktop |
| `FIREBASE_PROJECT_ID` | No | Vercel env (and Render) | `/api` token verification |
| `VITE_WEB_URL` | No | Build env of the extension | extension "Open app" |
| `VITE_API_BASE` | No | Build env of the **extension and desktop** (the deployed Vercel URL, no trailing slash). Leave empty for the web app (same origin) | web client |
| `GEMINI_API_KEY` | **Yes** | Vercel env only | `/api/schedule/extract`, assistant |
| `GEMINI_MODEL` | No | Vercel env + Render (set to `gemini-3.5-flash-lite`, the model tested) | model name |
| `SUPABASE_URL`, `SUPABASE_BUCKET` | No | Vercel + Render env | file storage |
| `SUPABASE_SERVICE_ROLE_KEY` | **Yes** (full access; holds the Supabase *secret key*, `sb_secret_...`) | Vercel + Render env only | file storage |
| `VITE_OCR_WORKER_URL` | No | Vercel env + web build env (the `https://<name>.onrender.com` URL) | web client: files over 3 MB go straight to the worker |
| `OCR_WORKER_SHARED_SECRET` | Yes | **Not used yet** (the worker authenticates users with their Firebase token, so no shared secret is needed) | reserved |
| `DATABASE_URL`, `DIRECT_URL` | **Yes** (contain the DB password) | **Not used yet.** Keep only in local `.env`; do not add to Vercel/Render until a feature needs Postgres | Supabase Postgres (Firestore remains the source of truth) |
| `GOOGLE_OAUTH_CLIENT_ID/SECRET` | secret is **Yes** | Vercel env | Gmail (later) |
| `FIREBASE_AUTH_EMULATOR_HOST` | No | **Local only.** Ignored when `VERCEL_ENV=production` | local `/api` |

## Local development

```
npm run emulators            # Auth + Firestore
npm run dev -w @kairo/api    # /api on :8787 (reads ../.env). Add KAIRO_FAKE_GEMINI=1 to run without a key
npm run web:dev              # web on :5173, proxies /api to :8787
```

## Vercel setup (you)

1. Import the GitHub repo, Root Directory = repo root.
2. Add the env variables above (Production + Preview). Without `GEMINI_API_KEY`, `/api/schedule/extract` answers 503 `not_configured` and the UI says so.
3. Check `https://<your-app>.vercel.app/api/health`: it lists which services are configured (booleans only).

## Render setup (you), after the code is on GitHub

1. Render dashboard → New → **Blueprint** → pick the `Kairo` repo. It reads `render.yaml` (free plan, Singapore, health check `/health`).
2. When asked, enter `GEMINI_API_KEY` (the only secret). `FIREBASE_PROJECT_ID` and `GEMINI_MODEL` are pre-filled.
3. After the first deploy, open `https://<name>.onrender.com/health`: it should say `"gemini": true`.
4. Copy that URL into Vercel as `VITE_OCR_WORKER_URL` and redeploy the web app.

The free instance sleeps after 15 idle minutes; the first request then takes about a minute (the UI says so). Nothing is stored on it.

## Known limits

- Vercel Hobby: 4.5 MB request body (hence the 3 MB limit on `/api`; larger files, up to 12 MB, go to the Render worker), non-commercial use only. Node 24 is pinned in `package.json` (Vercel has dropped Node 20).
- Gemini free tier: limits are not published stably and can change; a 429 is shown to the user as "quota used up".
- The desktop app's CSP `connect-src` must include your Vercel origin before it can call `/api` (edit `desktop/src-tauri/tauri.conf.json`), and the extension needs it in `host_permissions`.
