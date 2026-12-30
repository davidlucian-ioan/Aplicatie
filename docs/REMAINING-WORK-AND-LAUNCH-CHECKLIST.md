# Collector — Remaining Work and Launch Checklist

Last reviewed: 2026-12-19  
Tracking branch: `feature/openai-provider-integration`  
Pull request: [#55](https://github.com/davidlucian-ioan/Aplicatie/pull/55)  
Reviewed HEAD: `b8d79279911041e0b80a7219cc7845d70693693e`

> This is a delivery checklist, not a claim that the items below are already implemented or validated. Update each item only after inspecting the implementation and recording test evidence. Keep work on the feature branch; do not merge, deploy, publish, or run real billing without explicit approval.

## 1. Verified baseline

At the reviewed HEAD, the following PR-triggered workflows completed successfully:

- Cloud API + container — run [#50514230910](https://github.com/davidlucian-ioan/Aplicatie/actions/runs/50514230910): PASS.
- Quality Suite — run [#50514230929](https://github.com/davidlucian-ioan/Aplicatie/actions/runs/50514230929): Node/Core, invariants, Replay benchmark, Chromium, Firefox and WebKit passed; nightly Stryker mutation baseline was skipped by workflow policy.
- Mobile Build — run [#50514230913](https://github.com/davidlucian-ioan/Aplicatie/actions/runs/50514230913): Android debug APK, Android API 35 emulator install/launch smoke, iOS Simulator build and iOS simulator install/launch smoke all passed.

CI success validates the automated checks represented by those workflows. It does **not** prove production service configuration, physical-device behavior, store transactions, security certification, or launch readiness.

## 2. Remaining implementation and engineering work

### P0 — Release blockers / reliability

- [x] **Reproducible mobile builds:** closed for the current toolchain. `collector-v11/package.json` pins the direct native/toolchain dependencies; `package-lock.json` contains the transitive graph and integrity hashes; `mobile:install-toolchain` uses `npm ci`; `mobile:verify-toolchain` checks manifest/lockfile/installed versions and integrity. Android and iOS CI run the verifier before build. Revalidate this invariant whenever dependencies change; pinning hosted Java/Gradle/Xcode runner images remains an operational release consideration.
- [ ] **SQLite at-rest protection:** protected snapshot/restore, native secure-key storage and recovery safeguards are integrated and covered by automated tests. Encryption feature flags remain OFF. Physical Android/iOS acceptance is still required for existing DB v7 migration, wrong/missing keys, interrupted restore, storage pressure and Core replay before activation.
- [ ] **Recovery and data integrity:** exercise interrupted writes, app termination, schema upgrades, corrupt/partial local state, and recovery paths; add regression tests.
- [ ] **Deletion guarantees:** verify account deletion and local data deletion across Core journal, attachments, cached AI context, cloud records, and provider identity; document what cannot be deleted by Collector (e.g. store subscription records).
- [ ] **Secrets and dependency audit:** confirm no provider/service-role secrets are bundled in mobile or web artifacts; review dependency vulnerabilities, permissions, logging, and sensitive-data redaction.
- [ ] **Operational visibility:** add/verify crash reporting, API health monitoring, AI spend/budget alerts, and actionable error telemetry without logging audio or unnecessary personal content.

### P1 — Product completeness

- [ ] **Voice/TTS playback:** define supported languages, playback controls, interruption behavior, accessibility, and offline behavior; implement only after product scope is agreed.
- [ ] **Offline retry/recovery queue:** durable queue for eligible AI requests, idempotency, retry/backoff, cancellation, expiry, and clear user-visible states. Never silently duplicate billable requests.
- [ ] **Task Manager extensions:** assess and implement the agreed scope for recurrence, assignment, richer history, and task/reminder editing; preserve stable task identity and event-journal semantics.
- [ ] **Authoritative subscription tiers and metering:** product decision is confirmed: trial, then Small (€5/month), Medium (€15/month), Large (€30/month); all tiers include AI. Server-side tier mapping, product allowlists, `plan_tier` persistence and atomic per-tier quota selection are implemented on the branch with migration `003_subscription_tiers.sql`. Still open: configure exact store product IDs, measure and approve per-tier cost allowances, surface tier details consistently in the client, and test trial/upgrade/downgrade/restore/refund lifecycle. Migrations 001–005 are now applied and verified on the connected Supabase project `jmipgihhyqtzxtwgwxqe`; this is not yet a separate staging/production split. Do not invent numerical quotas or activate products before measured usage and store metadata are validated.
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
- [x] Apply and verify billing/AI migrations 001–005, RLS state, table grants, and privileged RPC permissions on Supabase project `jmipgihhyqtzxtwgwxqe`.
- [ ] Verify Auth provider settings (Anonymous sign-ins + Manual Linking; Email/Password is enabled by default), email confirmation/redirect URLs, password/account recovery, and account deletion with a real test account.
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
2. Make mobile builds fully reproducible with a committed native dependency lockfile and pinned toolchain.
3. Implement the already-approved trial + Small/Medium/Large model: RevenueCat product mapping, server-authoritative tier/capability state, and measured-cost quotas; keep numeric limits unset until validated.
4. Finish SQLite encryption migration design/implementation, recovery, deletion, and security regression coverage without enabling encryption before physical-device acceptance.
5. Implement the agreed offline recovery and voice/task product scope; prioritize grounded Recall with source navigation and task/reminder lifecycle integration.
6. Configure Supabase and RevenueCat staging; run integration and billing sandbox tests.
7. Run the full physical-device acceptance matrix.
8. Complete privacy/legal/store materials and signed release builds.
9. Obtain explicit release approval before production deployment, PR merge, or store submission.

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


## 9. Revalidation — 2026-12-19

- Verified PR #55 head: `b8d79279911041e0b80a7219cc7845d70693693e`.
- Cloud API run `50514230910`: PASS (authenticated API tests + container build).
- Quality Suite run `50514230929`: PASS (Core/AI, generated invariants, phase-2 regressions, Replay benchmark, Chromium, Firefox, WebKit). Nightly Stryker mutation steps were skipped by workflow policy, not failed.
- Mobile Build run `50514230913`: PASS. Android debug APK and native acceptance APK built; API 35 emulator install/launch smoke passed. iOS simulator build and install/launch smoke passed.
- All job steps completed without failures. This validates CI emulator/simulator acceptance only; it does not replace physical-device testing.
- PR remains open/draft/unmerged. No production deployment, live billing, physical-device acceptance, or SQLite encryption activation is claimed.

## 10. Still requiring external access or physical devices

The remaining unchecked items below are not safe to mark complete from repository CI alone: real Android/iPhone acceptance (audio/background, notifications/Doze/Focus, SQLite key lifecycle and recovery), Supabase staging configuration and security tests, OpenAI live Recall/interpret/transcribe acceptance with an authorized budget, RevenueCat Apple/Google sandbox lifecycle, signed AAB/IPA release candidates, privacy/legal review, and production monitoring/backup/rollback. Sync/cloud backup and complete TTS remain product gaps unless separately scoped and implemented.

## 11. Revalidation — 2026-12-19, commit b8d7927

- Current PR head: `b8d79279911041e0b80a7219cc7845d70693693e`.
- Cloud API run [#50514230910](https://github.com/davidlucian-ioan/Aplicatie/actions/runs/50514230910): **PASS**; authenticated API tests and deployable container build passed.
- Quality Suite run [#50514230929](https://github.com/davidlucian-ioan/Aplicatie/actions/runs/50514230929): **PASS**; Core/AI tests, generated invariants, phase-2 regressions, Replay benchmark, Chromium, Firefox and WebKit passed. Nightly Stryker mutation steps were skipped by workflow policy.
- Mobile Build run [#50514230913](https://github.com/davidlucian-ioan/Aplicatie/actions/runs/50514230913): **PASS**; Android debug APK and native acceptance APK built, Android API 35 emulator install/launch smoke passed, and iOS Simulator build/install/launch smoke passed.
- Every job completed successfully; no failed steps were reported.
- PR #55 remains open/draft/unmerged. These are CI emulator/simulator results, not physical-device acceptance or production service/billing validation.

## 12. Audit disposition — 2026-12-19

- Rechecked the three named project documents against the current PR head. The older `collector-v11/CONTINUARE-PROIECT.md` contains historical checkpoints and must not be used as the current status source without this dated checklist and the live PR/CI state.
- Confirmed remaining release gates are external or require hardware/account access: physical Android/iPhone acceptance, Supabase staging and security validation, authorized live OpenAI acceptance, RevenueCat store sandbox lifecycle, signed AAB/IPA, legal/privacy review, and production monitoring/backup/rollback.
- Confirmed product gaps still requiring explicit scope: multi-device sync/cloud backup, complete TTS, and full localization coverage beyond the current Romanian/English baseline.
- No source-code change was made in this pass because the reviewed documents did not establish a safe, isolated code defect that could be implemented and validated without external credentials, devices, or a product decision. Do not mark the external gates complete from CI alone.

## 13. Supabase client integration — 2026-12-19

- Supabase project `jmipgihhyqtzxtwgwxqe` is active in `eu-west-2`; public project URL and publishable client key are now the defaults in `collector-v11/collector-config.js` and `build-mobile.js`. The publishable key is intentionally client-visible; no service-role or secret key is included.
- Mobile bundle test now asserts the default Supabase URL/key are present while the API base URL remains empty and SQLite encryption remains disabled.
- Billing/AI migrations 001–003 plus grants/index corrections 004–005 are applied. RLS is enabled; client roles have no direct access to billing tables; service-role RPC access was checked.
- Supabase Auth provider toggles and email redirect configuration have not been verified through a real sign-up/confirmation/recovery flow. Enable Anonymous sign-ins and Manual Linking in the Supabase Dashboard before device testing; Email/Password is enabled by default. Keep email confirmation enabled.
- `COLLECTOR_API_BASE_URL` remains unset. Cloud API has not been deployed; server-only secrets (service-role key, OpenAI key, RevenueCat webhook secret) are not in Git and must be configured in the chosen HTTPS host secret manager.
- Current branch checkpoint before CI revalidation: `e443ed18b71b20373b6bfff88f8762b16a34061b`. PR #55 remains draft/open/unmerged. Do not mark live Auth, Cloud API, OpenAI, RevenueCat, or device acceptance complete until tested against the real services.


## 14. Auth account-linking correction — 2026-12-19

- Updated the mobile account recovery flow to follow Supabase's documented sequence: request email identity linking first, wait for the user to confirm the email, then set the password on a subsequent submission. The password is not sent during the email-link request.
- Added regression coverage asserting the first Auth update contains only the email and the second update contains only the password after confirmation.
- UI now tells the user to confirm the email and re-enter the same email/password to finish linking.
- Supabase Dashboard still requires `Allow anonymous sign-ins` and `Allow manual linking`; the Auth connector available here cannot read or change those hosted Auth provider toggles. Keep email confirmation enabled.


## 15. Code-integrity revalidation — 2026-12-20

- Rechecked the latest branch code and PR #55 remains open/draft/unmerged. No production deployment, merge, or live store transaction was performed.
- Cloud endpoint configuration now fails closed: the browser config and mobile build keep `COLLECTOR_API_BASE_URL` empty unless an explicit HTTPS host is supplied. The previously documented Render URL was not verified as a live deployment and has been removed from the default configuration and deployment claims.
- The voice-session flow now falls back to the deterministic local parser only for non-audio commands that it can parse unambiguously when the AI provider is unavailable. Audio captures remain on the checkpointed AI path and never use this fallback. The fallback status is localized in English and Romanian.
- Android Gradle CI now rewrites Maven Central repositories at repository declaration time to avoid the previous late-hook behavior and repeated HTTP 429 responses.
- Supabase integrity recheck: migrations 001–005 are present; all five Collector billing/AI tables have RLS enabled; `anon` and `authenticated` have no direct table privileges; only the required service-role reads and RPC execution are granted. All reviewed SECURITY DEFINER functions use `search_path=public, pg_temp`; privileged billing RPC execution is denied to client roles. Supabase security/performance/health checks returned no warning-level findings.
- Native dependency reproducibility was rechecked: the committed npm lockfile is v3 with 177 package entries and contains the pinned Capacitor, RevenueCat and Supabase dependencies. The older checklist notes describing an absent transitive lockfile are superseded by this state.
- At the latest CI checkpoint (`4fefae9df2418be31450fdc23ac1f229e9877023`), Cloud API tests and container build passed. Quality Suite and Android/iOS builds were still running; do not treat them as passed until their workflow conclusions are complete.
- Remaining release blockers: no verified Cloud API host/secrets, Supabase Auth toggles and email/deep-link flow not validated on device, Google Play package/product access not validated by RevenueCat, store sandbox lifecycle not exercised, and no physical-device acceptance.
- SQLite at-rest encryption remains disabled in Capacitor configuration and the feature gate. Do not activate it until migration/recovery is tested on real Android and iOS devices with existing databases.


## 16. Legal / Google Play privacy readiness — 2026-12-30

- [x] GitHub Pages is enabled from `feature/openai-provider-integration` / root; deployment succeeded earlier for the legal pages.
- [x] Public legal pages contain the full Romanian working drafts (not only a placeholder): Privacy Policy and Terms.
- [x] External account-deletion request page created with a support-email pathway, identity-verification guidance, local-data/subscription distinctions, and GDPR response-time information.
- [x] In-app Audit & Data area now links to Privacy Policy, Terms, and external account-deletion request page.
- [x] Privacy draft reconciled with audited code: local photos, local audio, explicit upload confirmation for audio/photos, default audio deletion only after verified Core persistence unless user retains it, OpenAI API `store:false` caveat, OpenAI abuse-monitoring retention, Supabase region and subprocessor caveats, Marketplace currently inactive.
- [x] Internal draft ROPA added at `docs/PRIVACY-ROPA-COLLECTOR-DRAFT-RO.md`.
- [ ] Do not enter the Privacy Policy URL in Play Console as final until legal bases, provider contracts/DPA, retention periods, and final-build Data Safety are approved.
- [ ] Do not declare account deletion production-ready: the client points to `/api/account`, but `apiBaseUrl` is empty in the audited repository config and the Supabase project currently reports `INACTIVE`. A public email request path is available; backend deletion still needs HTTPS deployment and end-to-end testing.
- [ ] Confirm legal/fiscal operating status, DPO requirement assessment, retention schedule, Supabase/OpenAI/RevenueCat contracts and subprocessors, and under-18 contract rules.
- [ ] Verify the actual release build and the Play Console Data Safety answers. Branch changes are not merged to `main`, and the Android store release is not signed or approved.

The public pages intentionally retain a visible DRAFT notice. This is not a launch approval.
