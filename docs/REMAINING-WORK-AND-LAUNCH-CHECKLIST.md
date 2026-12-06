# Collector — Remaining Work and Launch Checklist

Last reviewed: 2026-12-06  
Tracking branch: `feature/openai-provider-integration`  
Pull request: [#55](https://github.com/davidlucian-ioan/Aplicatie/pull/55)  
Reviewed HEAD: `21bd50b1c0bc8c693abdfa7223e0a94a6f712da5`

> This is a delivery checklist, not a claim that the items below are already implemented or validated. Update each item only after inspecting the implementation and recording test evidence. Keep work on the feature branch; do not merge, deploy, publish, or run real billing without explicit approval.

## 1. Verified baseline

At the reviewed HEAD, the following PR-triggered workflows completed successfully:

- Cloud API — run [#1188](https://github.com/davidlucian-ioan/Aplicatie/actions/runs/46679378008)
- Quality Suite — run [#2839](https://github.com/davidlucian-ioan/Aplicatie/actions/runs/46679377967)
- Mobile Build — run [#1938](https://github.com/davidlucian-ioan/Aplicatie/actions/runs/46679377960)

CI success validates the automated checks represented by those workflows. It does **not** prove production service configuration, physical-device behavior, store transactions, security certification, or launch readiness.

## 2. Remaining implementation and engineering work

### P0 — Release blockers / reliability

- [ ] **Reproducible mobile builds:** verify and document lockfile consistency, Node/package-manager versions, Capacitor/native toolchain versions, and clean Android/iOS build reproduction.
- [ ] **SQLite at-rest protection:** assess current storage threat model and platform support; design secure key generation/storage and a versioned, recoverable migration to encrypted storage (e.g. SQLCipher if compatible). Do not enable encryption by simply flipping a setting.
- [ ] **Recovery and data integrity:** exercise interrupted writes, app termination, schema upgrades, corrupt/partial local state, and recovery paths; add regression tests.
- [ ] **Deletion guarantees:** verify account deletion and local data deletion across Core journal, attachments, cached AI context, cloud records, and provider identity; document what cannot be deleted by Collector (e.g. store subscription records).
- [ ] **Secrets and dependency audit:** confirm no provider/service-role secrets are bundled in mobile or web artifacts; review dependency vulnerabilities, permissions, logging, and sensitive-data redaction.
- [ ] **Operational visibility:** add/verify crash reporting, API health monitoring, AI spend/budget alerts, and actionable error telemetry without logging audio or unnecessary personal content.

### P1 — Product completeness

- [ ] **Voice/TTS playback:** define supported languages, playback controls, interruption behavior, accessibility, and offline behavior; implement only after product scope is agreed.
- [ ] **Offline retry/recovery queue:** durable queue for eligible AI requests, idempotency, retry/backoff, cancellation, expiry, and clear user-visible states. Never silently duplicate billable requests.
- [ ] **Task Manager extensions:** assess and implement the agreed scope for recurrence, assignment, richer history, and task/reminder editing; preserve stable task identity and event-journal semantics.
- [ ] **Subscription model decision:** current code/PR describes a Pro entitlement and monthly AI metering. Decide whether launch uses one Pro tier or multiple tiers before implementing Small/Medium/Large plans. Do not treat proposed prices or tiers as approved.
- [ ] **Entitlement lifecycle UX:** verify upgrade/downgrade, renewal, grace period, billing issue, expiration, cancellation, restore, and account switching; align UI states with server-authoritative entitlement state.
- [ ] **Sync and backup decision:** define whether launch is local-first only or includes multi-device cloud sync. If sync is required, specify backup, encryption, conflict resolution, retention, and restore semantics before implementation.

### P2 — Privacy, compliance, and store readiness

- [ ] Complete Privacy Policy, Terms, retention/deletion disclosures, AI-provider disclosures, and GDPR data-subject request process.
- [ ] Complete Apple App Privacy and Google Play Data Safety declarations from actual data flows.
- [ ] Prepare store listing, screenshots, support contact, account deletion URL/in-app flow, age/content declarations, and subscription disclosures.
- [ ] Verify accessibility, localization, permission prompts, onboarding, empty/error/loading states, and account recovery.

## 3. External service configuration (requires project/account access)

### Supabase / Cloud API

- [ ] Create/configure a dedicated staging project and production project.
- [ ] Apply and verify migrations, RLS policies, RPC permissions, Auth providers, email confirmation, password/account recovery, and account deletion.
- [ ] Configure HTTPS hosting, environment-specific server secrets, health checks, logs, backups, and monitoring.
- [ ] Confirm OpenAI credentials remain server-side; validate model selection, budget limits, rate limits, timeout behavior, and spend alerts.
- [ ] Run staging security checks against unauthorized access, cross-account data access, replay/idempotency, and deletion.

### RevenueCat / store billing

- [ ] Configure Android and iOS apps, product identifiers, the exact `pro` entitlement, offerings, public SDK keys, and authenticated webhook.
- [ ] Verify product/entitlement allowlists and server-side entitlement verification.
- [ ] Keep restore/transfer behavior aligned with the documented account-identity policy until transfer handling is implemented and tested.
- [ ] Run sandbox scenarios: purchase, restore after reinstall, renewal, cancellation, refund, expiration, billing issue/grace period, account recovery, and switching devices/accounts.
- [ ] Verify that deleting a Collector account clearly explains that store subscriptions must be cancelled through Apple/Google.

## 4. Physical-device acceptance (Android and iPhone)

- [ ] Fresh install, sign-up/sign-in, email confirmation, recovery, reinstall, and account deletion.
- [ ] Upgrade from the previous schema/app version; verify data preservation and rollback/recovery behavior.
- [ ] Record short and long audio; test interruptions, app backgrounding/termination, incoming calls, Bluetooth/headset routing, and permission denial.
- [ ] Verify transcription/interpretation, structured proposal preview/confirmation, Recall references, and failure handling on real networks.
- [ ] Verify notifications/reminders after reboot, Android Doze/battery restrictions, and iOS Focus/notification permission states.
- [ ] Verify photo/attachment handling, storage pressure, backup/restore, and deletion.
- [ ] Verify offline/poor-network behavior, queued requests, retries, and prevention of duplicate AI charges.
- [ ] Complete RevenueCat sandbox purchase and restore flows on both platforms.

## 5. Suggested execution order

1. Re-read actual PR HEAD and CI; preserve branch-only workflow.
2. Finish reproducible builds, SQLite encryption design/migration, recovery, deletion, and security regression coverage.
3. Implement the agreed offline recovery and voice/task product scope.
4. Decide subscription tiers and sync/backup scope; implement only after those decisions.
5. Configure Supabase and RevenueCat staging; run integration and billing sandbox tests.
6. Run the full physical-device acceptance matrix.
7. Complete privacy/legal/store materials and signed release builds.
8. Obtain explicit release approval before production deployment, PR merge, or store submission.

## 6. Explicit approval gates

The following must not be performed autonomously:

- Production deployment or production secret configuration.
- Real billing transactions or changes to live store products.
- PR merge, release tagging, public store submission, or production data migration.
- Destructive data operations or irreversible encryption/key migrations.
- Product decisions that affect pricing, subscription tiers, retention, or sync guarantees.

## 7. Definition of launch-ready

Collector is not launch-ready until all release-blocking engineering checks are complete, staging service configuration is verified, both platforms pass physical-device acceptance, sandbox billing lifecycle tests pass, privacy/store disclosures are complete, and signed release candidates are reviewed and explicitly approved.

## 8. Product architecture invariant

Collector is not a permanent audio recorder. Audio is temporary input for AI interpretation. Durable memory is structured data (entities, relationships, events) in the Collector data model. Preserve the flow:

`capture audio → AI transcription/interpretation → structured proposal → user preview/confirmation → deterministic Core write`

Do not send full audio archives or the entire event journal to the AI provider by default. Keep context minimized and allowlisted.
