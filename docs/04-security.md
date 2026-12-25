# 04. Security and privacy architecture

| Concern | Control |
|---|---|
| Authentication | Firebase Auth (Google sign-in + email link); App Check on all backends (Play Integrity on Android, reCAPTCHA Enterprise on web) |
| Data isolation | Everything under `users/{uid}`; rules deny by default; emulator tests cover cross-user reads/writes |
| Secrets | Gemini and OAuth client secrets only as Cloudflare Worker secrets (`wrangler secret put`); never in clients, repo, or logs. `.env*`/`.dev.vars` git-ignored from the first commit. Pre-commit secret scan. The web `firebaseConfig` is public by design and is not a secret; access is controlled by rules and Auth |
| OAuth tokens | Gmail refresh token encrypted at rest, in a server-only collection; disconnect revokes at Google and deletes the token |
| Input | zod validation on every function; magic-byte type detection; size and page caps; filenames sanitised; Storage rules re-check type and size |
| AI safety | Tool allow-list with per-tool risk; backend ownership checks; confirmation for destructive/ambiguous actions; prompt-injection hygiene: document and email text is passed as delimited *data*, and tools triggered while processing untrusted content are limited to read-only drafts. Output is schema-validated |
| AI data minimisation | Only selected, AI-allowed documents/chunks are sent; sensitive folders default to blocked; emails send subject + trimmed body only; per-call log records what categories of data were sent |
| Abuse/cost | Per-user rate limits and daily AI budgets in the Worker; R2 per-user byte/object caps enforced before issuing upload URLs; Spark's hard quota stop and Cloudflare's free plan are the backstops. Rate limits protect the Worker's 100K/day request allowance from a single misbehaving client |
| Audit | Authoritative log in D1 (export, delete, integration changes, AI-access changes, tool executions); client-visible `activity` feed in Firestore. Client-written entries are append-only but not tamper-proof; stated honestly |
| User control | Data export (JSON + original files zip, built client-side), account deletion (client deletes Firestore tree, Worker deletes R2 prefix and D1 rows, then Auth user; resumable), retention settings (focus/usage data, AI conversations), integration disconnect |
| Monitoring limits | No keystrokes, messages or screen content. Android: foreground app time only. Browser: domain + active-tab time; titles not stored. Disclosed in an in-app permissions screen before each grant |
| Transport/storage | TLS everywhere; Firestore/Storage encrypted at rest; local Room/SQLite data protected by app sandbox (Android file-based encryption); tokens in Keystore-backed secure storage |
| Client hardening | Extension: minimal permissions, strict CSP, no remote code; Tauri: allow-listed commands, no remote content in webview; Android: `allowBackup=false` for token stores, R8 on release |

Residual risks are recorded in [06-roadmap-risks.md](06-roadmap-risks.md).
