# Kairo

*Kairos (καιρός): the right moment.* A personal operating system for academics, tasks, knowledge, focus and goals, shared across Android, web, a browser extension and a Linux desktop companion.

**Spark-first:** no Firebase billing. Cloudflare Worker replaces Cloud Functions; blobs sit behind a `BlobStore` adapter.

Kairo is independent of Orbive: its own Firebase project, package id, data and codebase.

**Philosophy:** Capture → Organize → Understand → Schedule → Execute → Track → Improve.

## Status

Phase 0 (analysis and architecture) is written. **No application code exists yet.** Implementation starts after the open decisions in [docs/06-roadmap-risks.md](docs/06-roadmap-risks.md) are approved.

## Documents

| # | Document | Contents |
|---|----------|----------|
| 00 | [Repository analysis](docs/00-repository-analysis.md) | What exists on this machine, what is reusable, toolchain gaps |
| 01 | [PRD and feature breakdown](docs/01-prd-features.md) | Goals, users, modules, acceptance workflows |
| 02 | [System architecture](docs/02-architecture.md) | Components, sync, OCR pipeline, notifications, AI layer, API |
| 03 | [Database schema](docs/03-database-schema.md) | Firestore collections, rules, versioning |
| 04 | [Security and privacy](docs/04-security.md) | Threat model and controls |
| 05 | [Tech decisions (ADRs)](docs/05-decisions.md) | Why each dependency was chosen |
| 06 | [Roadmap, risks, open decisions](docs/06-roadmap-risks.md) | Phases, complexity, blockers |
| 07 | [Spark-first vs Blaze](docs/07-spark-first-decision.md) | Quotas, cost analysis, billing risks, migration path |
| - | [Feature tracker](FEATURE_TRACKER.md) | Status of every feature |

## Planned layout

```
kairo/
  docs/
  packages/contracts/   shared TypeScript schemas (zod) + generated JSON Schema
  backend/              Cloudflare Worker (TypeScript) + D1; core/ is runtime-agnostic so it can move to Cloud Functions
  web/                  React + TypeScript (Vite)
  extension/            Chrome/Edge MV3 (TypeScript)
  android/              Flutter app + Kotlin native scheduler
  desktop/              Tauri (Rust + web UI)
  firebase/             rules, indexes, emulator config (Spark: Auth, Firestore, Hosting, FCM only)
```
