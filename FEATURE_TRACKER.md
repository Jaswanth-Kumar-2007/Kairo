# Feature tracker

Statuses: Not Started · In Progress · Implemented · Tested · Verified (on real target) · Blocked

| Area | Feature | Status | Notes |
|---|---|---|---|
| Docs | PRD, architecture, schema, security, roadmap | Implemented | Phase 0, awaiting approval (not "Verified") |
| Docs | Spark-first decision, quotas, cost analysis (07) | Implemented | Quotas checked 2026-12-25; re-verify in consoles |
| Docs | Architecture/roadmap/schema revised for Spark + Cloudflare | Implemented | Replaces Blaze design |
| Foundation | Repo, contracts, Spark Firebase project, auth, rules, CI | Not Started | Needs D2, D4, D8 |
| Foundation | Cloudflare Worker (token verify, rate limit, D1) | Not Started | Needs D8 |
| Foundation | `ApiClient`/`BlobStore`/`PushSender` adapters (Blaze-migration seam) | Not Started | |
| Foundation | Firestore write/read budget guard | Not Started | Spark quota protection |
| Storage | Blob storage (local + R2 opt-in) | Blocked | D1a: R2 card requirement unverified |
| M1 | Dashboard | Not Started | |
| M2 | Tasks + NL capture | Not Started | |
| M3 | Native reminder engine | Not Started | Highest risk; needs real device (D5). No Cloud Functions dependency |
| M3 | Cross-device reminder cancel without triggers | Not Started | Client batch + reconcile + optional Worker push |
| M4 | Academics + timetable | Not Started | |
| M4b | Timetable extraction (client OCR + Worker→Gemini) | Not Started | Needs sample files (D7) |
| M5 | Knowledge Vault | Not Started | |
| M6 | Goals | Not Started | |
| M7 | Android usage + extension + focus | Not Started | |
| M8 | Gmail (Worker OAuth, tokens in D1) | Not Started | 7-day token expiry in test mode |
| M9 | AI assistant (Worker, free-tier Gemini) | Not Started | Quota varies per model |
| M10 | Linux companion | Blocked | Rust not installed; no Ubuntu environment (D5, D6) |
| M11 | Sync | Not Started | |
