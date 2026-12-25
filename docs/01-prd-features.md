# 01. Product requirements and feature breakdown

## Problem

Tasks, deadlines, timetable, PDFs and notes are scattered; reminders are unreliable; there is no view of whether daily work serves long-term goals; time is lost to distractions.

## Users

One primary user (a university student on Android + Ubuntu + Chrome/Edge). Multi-user safe by design (every record is user-scoped), but no multi-tenant admin features.

## Principles

1. Local-first: every client works offline and syncs later.
2. A server push is never the only path for a time-critical reminder.
3. AI proposes, the user confirms. No AI write without a validated tool call; destructive or ambiguous actions need explicit confirmation.
4. Deterministic code before AI (dates, recurrence, conflict detection, search, stats).
5. Originals are never overwritten (documents, syllabi, timetables).
6. Honest limits: monitoring and background behaviour are documented per platform.

## Modules and feature breakdown

Complexity: S ≤ 3 days, M ≈ 1-2 weeks, L ≈ 2-4 weeks, XL > 4 weeks (single developer).

| ID | Module | Key capabilities | Cx |
|---|---|---|---|
| M1 | Dashboard | Customisable widget grid (add/remove/reorder/resize, layout synced), day/week/month views, progressive disclosure | M |
| M2 | Tasks | Full task model, subtasks, dependencies, recurrence, tags, saved views, NL capture (AI, with deterministic date parser first) | L |
| M3 | Reminder engine | Native Android scheduling, boot recovery, actions, six-state lifecycle, quiet hours, permission and battery handling, cross-device cancel | XL |
| M4 | Academics | Profile, courses, timetable (manual + extraction), assignments, exams, attendance, study hours | L |
| M4b | Timetable extraction | OCR → table reconstruction → Gemini → validate → preview with confidence → edit → confirm → save → reminders | L |
| M5 | Knowledge Vault | Folders, upload/preview/version, extraction pipeline, notes editor, search, syllabus→simplified syllabus→PDF | XL |
| M6 | Goals | Goal → milestone → project → task hierarchy, progress roll-up, weekly review | M |
| M7 | Wellbeing | Android UsageStats, extension tracking/blocking (YouTube video/Shorts/Music rules), focus sessions, reports | L |
| M8 | Email | Gmail OAuth (readonly), classification, digest, action items | L |
| M9 | AI assistant | Provider-agnostic layer, tool registry, confirmation flow, quota/cache/usage display | L |
| M10 | Linux companion | Tauri tray, floating orb, quick-add, shortcut, notifications, focus timer, optional active-window tracking | L |
| M11 | Sync | Firestore offline persistence, conflict rules, idempotent writes, device registry | M (foundation) |

## Acceptance workflows (from the brief; "done" only when each runs end to end on real clients)

W1 timetable screenshot → reminders · W2 syllabus → custom syllabus → PDF → progress · W3 Android task → sync → notification closed-app → complete/snooze from notification → all clients update · W4 plan my day without conflicts · W5 focus session with YouTube Music allowed · W6 Gmail digest · W7 Ubuntu companion.

## Non-goals (v1)

Sending/archiving/deleting email; iOS; multi-user collaboration; keystroke or message capture; semantic (vector) search (planned post-v1, schema reserves room).
