# Environment variables and accounts: what goes where

Rule: **public identifiers may be in client builds; secrets only on the server (Vercel/Render env) and in your local root `.env`.** `.env`, `*.local` and `google-services.json` are git-ignored. Never paste a secret into chat, an issue or a commit.

| Variable | Secret? | Where it must be set | Used by |
|---|---|---|---|
| `VITE_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_APP_ID` | No (public ids) | Vercel env; `web/.env.production.local` for local desktop builds; GitHub **Variables** `FIREBASE_API_KEY/AUTH_DOMAIN/PROJECT_ID/APP_ID` for release builds | web, extension, desktop |
| `FIREBASE_PROJECT_ID` | No | Vercel env (and Render) | `/api` token verification |
| `VITE_WEB_URL` | No | Build env of the extension | extension "Open app" |
| `VITE_API_BASE` | No | Build env of the **extension and desktop** (the deployed Vercel URL, no trailing slash). Leave empty for the web app (same origin) | web client |
| `GEMINI_API_KEY` | **Yes** | Vercel env only | `/api/schedule/extract`, assistant |
| `GEMINI_MODEL` | No | Vercel env (optional) | default `gemini-2.5-flash` |
| `SUPABASE_URL`, `SUPABASE_BUCKET` | No | Vercel + Render env | file storage |
| `SUPABASE_SERVICE_ROLE_KEY` | **Yes** (full DB access) | Vercel + Render env only | file storage |
| `OCR_WORKER_URL`, `OCR_WORKER_SHARED_SECRET` | secret is **Yes** | Vercel + Render env | Render worker |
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

## Known limits

- Vercel Hobby: 4.5 MB request body (hence the 3 MB file limit), non-commercial use only.
- Gemini free tier: limits are not published stably and can change; a 429 is shown to the user as "quota used up".
- The desktop app's CSP `connect-src` must include your Vercel origin before it can call `/api` (edit `desktop/src-tauri/tauri.conf.json`), and the extension needs it in `host_permissions`.
