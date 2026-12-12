# Collector — AI & Audio Pipeline Status v0.4

**Status date:** 26 November 2026  
**Branch:** `feature/openai-provider-integration`  
**Purpose:** implementation checkpoint, not a launch-readiness declaration.

## Implemented in the branch

1. **Audio capture:** browser/native recording, local AudioStore, periodic/interrupted-session recovery and playback controls.
2. **Transcription:** explicit user-triggered upload through the Collector Cloud API to the OpenAI transcription provider. Client has upload timeout and structured error handling. Source audio remains local during processing.
3. **Interpretation:** OpenAI Responses API with strict JSON schema for Core proposals, semantic summary, structured memory and reminder suggestions. Provider calls are server-side; no client OpenAI key.
4. **Structured extraction:** bounded entities/facts/relations, typed values, temporal-value validation, certainty validation and confidence validation.
5. **Entity resolution:** exact names/aliases and explicit IDs only; ambiguous identities are not silently merged. Existing canonical aliases are merged rather than overwritten.
6. **Core boundary:** allowlisted operations, preview, explicit confirmation, serialized mutation, idempotency, persistence before UI publication and independent persisted-journal readback.
7. **Recovery and retention:** deterministic audio capture idempotency; before retranscription, recovery looks for an already committed Core event. After confirmed Core commit and independent readback, temporary transcript draft is cleared and original audio is deleted by default; Work exposes an explicit retain-original-audio preference. Any uncertain state, failed commit, failed draft clearing or failed deletion verification retains the original source. Audio-derived memory notes and reminders do not retain the raw transcript; they carry only summary/extracted facts, source ID and reminder data. Audio commands remove unstructured `event.note` operations before Core preview; a note-only extraction is rejected and keeps the original. A note-only Core event is insufficient to authorize source deletion.
8. **Recall:** local structured retrieval across entities, attributes, relations, event records and canonical reminder tasks. Results are rendered in the Recall UI and can be synthesized by the OpenAI provider only from retrieved evidence; source IDs are validated before citations are shown. Task evidence is prioritized and passed through a server-side allowlist; raw transcripts and the full journal are excluded.

## Safety invariants

- OpenAI never mutates Core or storage directly.
- No Core write happens before preview and explicit user confirmation.
- No audio deletion happens before the committed event and operations are independently read back from persisted Core state.
- Failure or uncertainty preserves the audio source and leaves a recoverable checkpoint.
- Retrying an already committed audio capture is checked before a new transcription request; stable capture identity is independent of transcript wording.
- Durable recall is based on replayable Core entities, attributes, relations, events and task projections, not on the raw recording. Reminder tasks expose bounded typed evidence; source IDs are retained without copying transcript/source context.

## Remaining acceptance work

- Run an authenticated, real-provider Recall acceptance test with task evidence and verified citations; current provider behavior is covered by mocked unit and server-sanitizer tests.
- Add natural-language voice playback/TTS and source navigation.
- Extend the canonical Core Task lifecycle beyond reminder-backed tasks to general user-created tasks, dependencies, assignment, priorities, recurrence and richer source-event navigation.
- Add controlled offline processing/retry and queue UX without silent or destructive background behavior.
- Complete authoritative subscription tiers, trial, quota, usage metering, cost ceilings and store sandbox tests.
- Validate auth/data isolation, export/deletion semantics, privacy disclosures, encryption and monitoring for production.
- Run the quality suite, cloud API and mobile builds against the final PR HEAD; perform physical-device tests for microphone permission, background/foreground interruptions, audio recovery, notifications and battery behavior.

## Release boundary

PR remains unmerged. No production deployment, live billing activation or store release is authorized by this checkpoint.

## Batch 2026-11-26 — command-context isolation and end-to-end regression

- A new local/deterministic command is blocked while another AI interpretation, Core preview or Core commit is pending. It cannot silently replace a reviewable AI proposal.
- Starting a fresh local or AI turn clears any orphaned AI enhancement context. A rejected preview and an interrupted AI turn also discard their stale command metadata.
- The Core confirmation handler now binds audio cleanup metadata to all three identifiers: the staged recording ID, the exact `audio:<recordingId>` source ID and the stable `collector-audio-capture:<recordingId>` idempotency key. A mismatch disables the audio cleanup path and is surfaced in Work.
- Added `test-audio-ai-core-pipeline.js` to exercise the integrated contracts: source-bound transcript persistence, multi-entity/fact/relation preview, explicit confirmation, independent readback, idempotent retry, ambiguity rejection, note-only deletion denial, source-bound deletion verification and failure retention.
- This batch does not turn on background AI processing. Audio and transcript are still temporary and are removed only after a confirmed structured Core commit and independent verification, unless the user selects retention. Any uncertainty preserves the original recording.
- CI is running against the new branch head; this note is not a claim of final launch readiness or device validation.


## Batch 2026-11-26 — deletion cancellation/recovery and CI deduplication

- Fixed a destructive-action ordering issue: when the separate audio-delete action is cancelled, the temporary transcript checkpoint is no longer cleared before cancellation.
- Recovery now clears a transcript checkpoint when audio is already absent (possible lost deletion response), after the Core event has been independently verified.
- Added a regression in `test-audio-processing-lifecycle-integration.js` for confirmation-before-transcript-clear/deletion checkpoint ordering and absent-source recovery cleanup.
- CI workflow triggers were adjusted to avoid duplicate feature-branch push and PR runs: feature PRs run on `pull_request`, main runs on `push`; Quality also supports `workflow_dispatch`. The latest HEAD must validate these workflow changes.
- Last fully verified HEAD before this batch: `88c08475` — Cloud API, Quality Suite and Android/iOS simulator builds all passed. New code/workflow commits after it are pending validation; do not claim green until the latest HEAD completes.


## Batch 2026-11-26 — Recall synthesis and reminder transaction hardening

- Reminder service now validates persisted rows and rejects invalid/duplicate identifiers and unknown states before use.
- Local reminder writes are acknowledged and read back before native scheduling. Completion/cancellation and clear-all verify persistence; failure paths attempt compensation and retain metadata where notification state is uncertain.
- Snooze is serialized as one transaction. An uncertain native schedule/cancel outcome is exposed on the reminder row and blocks an idempotent duplicate until the user resolves the existing reminder.
- Structured Recall evidence now includes namespaced, stable source IDs for entities, relations, events, attributes and event attributes.
- Cloud context sanitizer accepts only bounded Recall evidence kinds and scalar evidence values. Recall provider mode is read-only, grounded only in retrieved evidence, and requires answer source IDs filtered against the provided evidence list.
- Think/Recall now includes explicit AI synthesis action. The UI only displays citations that match the local evidence set and supports navigation to cited Core events.
- This is code-level implementation, not a claim of real-provider, WebKit, physical-device or store acceptance. Recall does not receive raw audio or the full event journal.

### Remaining
- Real OpenAI Recall validation and browser/native E2E coverage.
- Canonical Core task/reminder ledger and Activity/Memory linkage.
- Offline retry queue and controlled recovery UX.
- TTS/voice playback.
- Tiered plans, store sandbox cases, external Supabase/RevenueCat setup, encryption/privacy and physical-device acceptance.


## Batch 26 Nov 2026 — durable reminder Core lifecycle

- Added durable `pending → scheduled` native notification scheduling lifecycle and startup recovery with stable notification IDs.
- Added `uncertain` state when a native schedule/cancel outcome cannot be proven; no false scheduled state is emitted.
- Added Core lifecycle outbox for `scheduled`, `completed`, `cancelled`, `schedule_uncertain`, synced using a stable idempotency key through BrowserCorePort preview/execute with durable readback.
- Outbox is retained on Core/storage failures, shown in Work, and supports manual retry and retry at initialization.
- Core receives only reminder identity/lifecycle/title/due/source ID/summary. The Work transcript or reminder sourceContext is not copied into the permanent journal.
- Recall tests cover reminder lifecycle events as source-linked event evidence.
- Ordinary reminder clear-all requires outbox sync. Explicit full local data erase cancels notifications and intentionally discards the local outbox because the corresponding local Core journal is also being erased.

### CI snapshot at runtime HEAD `a09f47d9`
Cloud API PASS; Node/Core/property/Replay PASS; Chromium and Firefox E2E PASS; iOS Simulator PASS. WebKit E2E and Android debug APK were still running at the last check; verify current Actions before final sign-off.

### Remaining
- Canonical Core task/reminder projection and richer Activity/Memory linkage.
- Full failure-injection coverage for uncertain native cancellation, real-device push/local notification behavior, and actual provider-driven E2E.
- Offline user-facing queue refinements, TTS, pricing/tier entitlements, store sandbox, production service isolation, privacy/security review and signed release.


## Canonical reminder Task lifecycle — 26 November 2026

- Native reminders are projected into Core as first-class `task` entities in the existing event-sourced entity/attribute/relation model; Core has no separate non-replayable reminder cache.
- Each task stores reminder ID, title, due timestamp, source reference, schedule state, status and transition timestamps. Attribute writes are journal events, so replay reconstructs the task projection and its history.
- Supported reminder-task statuses are `open`, `completed`, `snoozed` and `cancelled`. Native scheduling uncertainty is tracked separately as `scheduleState: uncertain`.
- Snooze is distinct from cancellation and records replacement reminder ID, replacement task ID and replacement due timestamp. The replacement reminder has its own canonical task entity.
- Recall exposes typed reminder-task evidence including status, due date and source reference. Raw source context and transcripts are not copied into Core.
- Recovery may first report a terminal lifecycle if native scheduling was compensated before its first Core sync; the canonical task is created in that terminal state rather than leaving an unresolvable outbox item.
- The reminder history UI shows completed, snoozed and cancelled records separately. Snoozed rows display the replacement due time.
- General user-created tasks are now supported alongside reminder-backed tasks. The current Task Manager MVP includes Core creation/status/priority/optional deadlines, Work capture, Think lifecycle controls and user-task dependencies. Assignment, recurrence, richer editing and full task history views remain.


## Batch 26 Nov 2026 — canonical Reminder Task + Recall integration

- Reminder lifecycle is now a canonical Core `task` entity, not a note-only journal entry. Stable identity: `task:reminder:<reminderId>`. Attribute writes remain in the Core event journal and rebuild the task projection on replay.
- Reminder task states: `open`, `completed`, `snoozed`, `cancelled`. Native scheduling outcome is a separate `scheduleState`: `scheduled`, `uncertain` or `settled`; uncertain notifications are not presented as confirmed.
- Snooze has its own lifecycle event and records successor reminder/task identity and the replacement due time. The local reminder history distinguishes completed, snoozed and cancelled outcomes.
- Recall returns a typed `tasks` collection and `kind: task` evidence. Reminder tasks are prioritized ahead of generic entities and are not duplicated in the general entity results.
- The server context sanitizer now allowlists bounded task evidence fields and strips arbitrary fields, transcripts and audio payloads. The Recall UI displays title, status, due timestamp, source and successor; scheduling uncertainty is labelled explicitly.
- Recall remains read-only: OpenAI gets only bounded retrieved evidence, cannot mutate Core, and its answer citations are filtered against exact source IDs from that evidence.
- Regression coverage includes task creation and status transitions, CorePort commit/replay, invalid state transitions, source mismatch, stable ID collisions, snooze lineage, native schedule uncertainty, Node/browser Recall parity, Recall task prioritization, server task-evidence sanitization and UI wiring.
- Explicitly not complete: general task creation/dependencies/assignment/priority/recurrence, TTS, authenticated real-provider Recall acceptance, physical Android/iOS acceptance, production backend/privacy review, subscription/store sandbox and signed release builds.

### Exact CI verification — runtime code HEAD `563ac92649ed0d5441efd76b2fe101f570694d69`

- Collector Quality Suite run `45891930716`: **success** — Core/AI tests, generated invariants, Replay benchmark, Chromium, Firefox and WebKit E2E.
- Collector Cloud API run `45891930813`: **success** — API tests and deployable container build.
- Collector Mobile run `45891930564`: **success** — Android debug APK and iOS Simulator package.
- PR #55 remains open/draft/unmerged. No change to `main`, no production deployment, and no live billing activation.


## General Task Manager MVP — 27 November 2026

- General tasks use canonical Core entities `type=task`, `taskKind=user`, stable ID `task:user:<taskId>`, and journaled attributes. They remain distinct from `taskKind=reminder`; creating a task never schedules a native notification.
- Supported task statuses are `open`, `in_progress`, `completed`, `cancelled`. A task can have priority `low/normal/high/urgent`, an optional date-only due date, or a timed deadline that requires both an explicit `HH:mm` time and valid IANA timezone. No default time is invented for general tasks.
- Work routes explicit AI `intent=task` suggestions through validation, Core preview, explicit confirmation and serialized Core commit. `intent=reminder` remains the only path that schedules an OS notification.
- Think shows active tasks, deadline, priority and blockers. It supports start, hold, completion and cancellation via Core Port preview and confirmation.
- Think can add a dependency between two general user tasks. The Core command rejects self-dependencies, duplicate active edges, cycles, and dependencies pointing to reminder-only task records. Completion is blocked while any prerequisite is not completed.
- Recall includes user and reminder tasks in a typed `tasks` collection and `kind=task` evidence. General task evidence contains bounded status, date/time/timezone, priority and dependency blocker metadata; user/reminder task entities are not duplicated in the generic entity list.
- Server context sanitizer allowlists the known task fields, bounds dependency arrays and strips raw transcripts, audio payloads and arbitrary fields. The OpenAI Recall prompt distinguishes user tasks from reminder-backed tasks.
- Tests include CorePort create/transition/dependency/replay, ID and date validation, cycle/duplicate/self-dependency rejection, task/reminder separation, Recall Node/browser parity, task evidence sanitizer and UI wiring.


## Batch 1 decembrie 2026 — task edit idempotency și replay acceptance

- Task edit nu mai emite eveniment Core dacă utilizatorul salvează fără modificări; mesajul este explicit și istoricul nu este umplut cu update-uri artificiale.
- UI generează o cheie de idempotency unică pentru fiecare intent de editare, în loc să depindă exclusiv de timestamp (care poate avea aceeași rezoluție pentru editări rapide).
- Test Node: task edit confirmat prin Core Port și reconstruire Replay verifică rename, deadline, time, timezone, priority, assignee, recurrence și updatedAt; replay trebuie să aibă zero warnings.
- E2E Chromium: seed local verificat, deschidere Think → edit modal → dialog de confirmare respins (datele rămân neschimbate) → confirmare acceptată → readback și Replay confirmă toate câmpurile.
- Validarea este automatizată; nu înlocuiește testarea fizică Android/iOS sau verificarea manuală a notificărilor.
- CI pentru acest batch este pending până la finalizarea run-urilor declanșate pe noul HEAD.


### CI feedback pentru batch task edit

- Primul run Quality Suite a identificat un fixture de test no-op incomplet: `createTaskCommand` nu setează `assignedTo`, iar testul presupunea că atributul era deja pe task. Testul a fost corectat prin seed explicit al atributului; nu este o regresie de produs.
- Rerun-ul va valida fix-ul și E2E browser nou introdus pe HEAD actualizat.


### Root cause corectat — no-op task edit

- CI a arătat că atributele opționale absente (`undefined`) erau comparate direct cu valorile UI (`null`), deci un task cu termen doar pe dată putea produce un eveniment de editare la salvare fără schimbări.
- Comparațiile sunt normalizate pentru deadline/time/timezone, priority, assignee și recurrence înainte de a decide dacă există modificări. Testul no-op acoperă această formă exactă.


### Ajustări test fixtures după no-op guard

- Testele de timestamp au fost actualizate să facă o modificare reală, ca să izoleze validarea timestamp-ului de no-op policy.
- Testul de clearing începe acum de la un deadline cu oră și fus orar, astfel încât demonstrează eliminarea reală a valorilor existente.
- No-op regression folosește un task canonic cu optionals null explicite și verifică faptul că nu este generată o comandă Core.
- Chromium E2E verifică acum că salvarea fără modificări este respinsă înainte de confirmare și nu închide editorul.


### E2E no-op follow-up

- Browser acceptance seed now uses a task with no deadline, so all editor defaults are deliberately unchanged on first save. The test asserts the form values, intercepts any unexpected confirmation dialog, and expects a no-op warning without closing the editor. It then proceeds to a confirmed real edit.


## Task edit hardening — consolidated CI fix

- Root cause of earlier CI regressions: successive Git tree commits were based on an older tree instead of the exact current HEAD, unintentionally reverting intermediate helper/test changes. This consolidated commit is built on the actual current HEAD tree and preserves all preceding work.
- Optional task fields are normalized for equality (`undefined` and `null`, default priority/recurrence) before no-op detection.
- Regression fixtures are canonical and explicit. Timestamp tests perform an actual edit; clear tests start with existing time/timezone; no-op test uses a complete canonical fixture.
- Chromium acceptance uses a task with no deadline to ensure untouched editor defaults; an unexpected confirmation is trapped, and the expected no-op warning is checked before performing the real edit.


### Final fixture correction

- The optional-deadline clearing test must begin with a real time + timezone to verify the null-clearing operations. The fixture was corrected to provide both; this does not change product code.
