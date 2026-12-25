# 00. Repository analysis

Analysed: 2026-12-25. Scope: `C:\Projects\Github Projects\KDE`.

## Finding

The parent folder is **not one repository**. It is a workspace holding unrelated projects, and it has no root git repo. Nothing in it implements any part of Kairo. Kairo starts greenfield in `kairo/`.

| Folder | What it is | Relevance |
|---|---|---|
| android-ai-assistant | **Orbive**: Flutter + Kotlin voice phone-agent, Firebase project `orbit-assistant-25a84`, package `com.kjk.orbit`, own git repo | Must not be modified. Stack-compatible (Flutter, Riverpod, go_router, Pigeon, Firebase). Patterns may be *read* for reference only |
| orbive_removed_features | Dart files cut from Orbive | None |
| job-radar, resume-builder | Next.js / Vite + Prisma web apps | None |
| MIT_OCW-Course-Explorer | Python extractor + React site | None |
| exam-proctor, marketing, Phonepe-Clone, lokalize (KDE app clone) | Unrelated | None |

Nothing was claimed as present in Kairo that was not verified. Orbive's internals were only skimmed (README, pubspec), not audited.

## Isolation rules for Kairo

- Separate Firebase project (create new; never reuse `orbit-assistant-25a84`).
- Separate Android application id (proposed `com.kairo.app`) and signing key.
- Orbive's `.env` and release keystore are never read or copied.
- Kairo gets its own git repository inside `kairo/`.

## Toolchain on this machine

| Tool | State | Impact |
|---|---|---|
| Node, npm, git | present | backend, web, extension OK |
| Flutter/Dart, JDK 17 | present | Android OK (Android SDK and a physical device still to verify) |
| Firebase CLI | present | emulators and deploy OK (needs login to a *new* project) |
| Python | present | optional test tooling |
| **Rust/cargo** | **missing** | Needed for Tauri |
| **Tesseract** | **missing** | Not needed if OCR is client-side (see ADR-04) |
| Ubuntu | **not available** (Windows host) | Linux tests need WSL2/VM/real Ubuntu. Tauri Linux builds must run there. Required by the brief; real-Ubuntu testing is a hard blocker for Phase 6 sign-off |

## Reusable from Orbive (ideas, not code imports)

Riverpod + go_router structure, Pigeon for typed Flutter↔Kotlin channels, Firestore rules style, secure-storage use. Copying code is a conscious per-file decision, not a dependency.
