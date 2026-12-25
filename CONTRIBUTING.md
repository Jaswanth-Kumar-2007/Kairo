# Contributing to Kairo

Thanks for helping. Kairo is a personal operating system for students and builders (tasks, semesters, goals, reminders, focus, grades, a vault and an AI assistant) that runs on a website, Android, Windows, Linux and a browser extension. This page explains how to set up, what to check before you open a pull request, and the rules that keep the project safe and free to run.

## Ground rules

1. **Free tiers only.** Firebase Spark, Vercel, Render and Supabase free plans. Do not add anything that needs Blaze, a paid plan, a card, or a new paid service. `npm run guard:spark` must pass.
2. **No secrets in the repository.** Never commit keys, `.env` files, service-account JSON, OAuth client files or keystores, and never paste them in an issue or pull request. If you find one committed, report it privately to the maintainer and do not copy it.
3. **Privacy first.** Do not add tracking of keystrokes, screenshots, passwords or window titles. Do not send mail, notes or other personal content to any service the user has not chosen. AI keys stay on the user's device.
4. **Never claim what you did not test.** A feature is "Tested" when automated tests pass and "Verified" only when it was run end to end on the real target (a real phone, a real browser, a real desktop). Say which in your pull request and in [FEATURE_TRACKER.md](FEATURE_TRACKER.md).
5. **No destructive or silent changes.** Anything that deletes or overwrites user data must ask first, and imports or restores must validate their input and only add what is missing.

## Set up

Prerequisites: Git, Node.js 24, JDK 17 (for the Firebase emulators). The phone app also needs Flutter 3.41 and the Android SDK; the desktop app needs Rust and, on Windows, the Visual Studio Build Tools. The [Quick start](README.md#quick-start) has install commands.

```bash
git clone https://github.com/Jaswanth-Kumar-2007/Kairo.git
cd Kairo
npm install
npm run emulators                                                     # terminal 1
KAIRO_FAKE_GEMINI=1 KAIRO_FAKE_SUPABASE=1 npm run dev -w @kairo/api   # terminal 2
npm run web:dev                                                       # terminal 3, http://localhost:5173
```

Development never needs a real Firebase project, AI key or storage account.

## Where things live

| Folder | What it is |
|---|---|
| `packages/contracts` | Shared rules and schemas (TypeScript + zod): recurrence, reminders, semesters, grades, calendar, review, backup. Pure functions with unit tests. Android has ports tested against the same fixtures |
| `web` | React + Vite website; also the UI inside the desktop app and the extension popup |
| `api` | Vercel serverless functions (assistant, schedule import, vault URLs, Gmail, push) |
| `worker` | Render worker for large PDFs and images |
| `firebase` | Firestore rules and their emulator tests |
| `mobile` | Flutter screens and the Kotlin reminder engine |
| `desktop` | Tauri 2 shell (Windows, Linux) |
| `extension` | Chrome/Edge Manifest V3 extension |
| `docs` | Architecture, schema, security, decisions, audit and roadmap |

Change shared behaviour **once**, in `packages/contracts`, and let the apps use it. If you change a rule that Android also implements (recurrence, class reminders), update the golden fixtures and the Kotlin and Dart tests too.

## Before you open a pull request

Run what matches your change. For anything that touches shared code or data, run all of it.

```bash
npm test                                  # contracts, API, worker, web unit tests
npx tsc -p web --noEmit                   # typecheck the website
npm run test:rules                        # Firestore rules (needs the emulator and Java 17)
npx -y firebase-tools@14 emulators:exec --only auth,firestore,storage --project demo-kairo \
  "npx playwright test --config web/playwright.config.ts"             # website end-to-end tests
npm run test:e2e:ext                      # extension end-to-end test
npm run guard:spark                       # no paid Firebase features
cd mobile && flutter analyze && flutter test                          # phone app
```

Also:

- Add or update **tests** for what you changed. A bug fix starts with a test that fails.
- If you add a Firestore field or collection, update `firebase/firestore.rules`, add a rules test (allowed and denied), and update [docs/03-database-schema.md](docs/03-database-schema.md). Rules are deployed by the maintainer, not by CI.
- Update the **README** and [FEATURE_TRACKER.md](FEATURE_TRACKER.md) when behaviour users can see changes, with an honest status.
- Keep changes **small and focused**: one concern per pull request, no unrelated reformatting.
- Check `git status` for secret files before you commit.

## Code style

- TypeScript strict mode; no `any` unless a comment says why. Prefer small pure functions in `contracts` over logic inside components.
- Match the surrounding code: plain CSS (no framework), React function components, no new dependency without a reason in the pull request.
- Write user-facing text in plain words, say what happened and what to do next, and keep errors free of internal details.
- Accessibility counts: labels on inputs, keyboard access, visible focus, `role="alert"` for errors.

## Commits and pull requests

- Commit messages: a short imperative summary line, then a few lines saying why.
- Pull request description: what changed, why, how you tested it (commands and results), what you could **not** test, and screenshots for visible changes.
- A maintainer merges after the checks pass. Do not force-push over review comments.

## Reporting bugs and ideas

Open an issue at https://github.com/Jaswanth-Kumar-2007/Kairo/issues with: what you did, what you expected, what happened, the app and version (Info → About), and the platform. For security problems, do not open a public issue; contact the maintainer directly.

By contributing you agree that your work is released under the repository's [MIT licence](LICENSE).
