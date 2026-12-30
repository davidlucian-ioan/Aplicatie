# Collector — checklist de pregătire pentru lansare

Ultima verificare CI: 19 decembrie 2026 · HEAD `0c9b8665f33be611edf8ad42c76d04c278cc506b`
Branch de lucru: feature/openai-provider-integration · PR #55 (draft)

Scop: diferențiază codul implementat, CI automat și validarea externă/fizică. Un build verde nu înseamnă aprobarea pentru publicare. Statusurile din checkpoint-urile datate mai vechi sunt istoric și sunt supersedate de verificarea de mai jos.

## Verificare locală — 30 decembrie 2026

Pe branch-ul local `feature/voice-credit-fallback`, `npm run test:all` a trecut: testele Node, proprietățile Core, coverage, benchmark-ul Replay și toate cele 57 teste Chromium. Verificarea a rulat cu permisiuni locale pentru bundler și localhost; rularea în sandbox restrâns eșuase din cauza accesului la directoare și localhost. `git diff --check` nu a găsit erori de whitespace.

- UI tradus integral: română și engleză; alte limbi UI folosesc engleza. Acesta nu este un pachet UI multilingv complet.
- Preferința pentru recunoașterea vocală este independentă de limba UI și acceptă locale BCP-47 recunoscute de sistem; disponibilitatea recunoașterii depinde în continuare de browser/OS. Nu există recunoaștere locală universală garantată sau fallback nativ local implementat pentru ambele platforme.
- Pentru fallback-ul de transcriere cloud, locale-ul vocal este trimis separat de audio, validat pe server și mapat la câmpul acceptat de modelul de transcriere configurat.
- Acestea sunt rezultate locale pe branch, nu o verificare CI GitHub pe HEAD final și nu schimbă gate-urile P0/P1 de mai jos.

## Starea actuală — 19 decembrie 2026

**HEAD verificat:** `0c9b8665f33be611edf8ad42c76d04c278cc506b`.
- Quality Suite run `50473974525`: **PASS**.
- Cloud API run `50473974399`: **PASS**.
- Mobile Build run `50473974387`: încă în execuție la ultima verificare. iOS simulator build + install/launch smoke: **PASS**; Android debug APK build: **PASS**; Android API 35 install/launch smoke: în execuție.
- `package.json` pin-uiește 12 dependențe native/toolchain directe; `package-lock.json` v3 conține 177 de intrări și versiunile/integrity pentru graful tranzitiv. `mobile:install-toolchain` rulează `npm ci --no-audit --no-fund`, apoi verificatorul compară versiunile instalate, manifestul și lockfile-ul. Ambele joburi mobile rulează `npm ci` și `mobile:verify-toolchain`.

Aceste rezultate nu reprezintă testare pe dispozitive fizice, pachete semnate sau validare pentru publicare.

| Domeniu | Stare verificată | Gate pentru lansare |
|---|---|---|
| Core local-first | Implementat; suita existentă rulează în CI | CI complet verde pe HEAD final |
| Work / Think | Ecrane distincte; Work include recorder, alarme și captură text/vocală | Acceptanță manuală și usability pe telefoane |
| Recorder | AAC nativ + Filesystem/SQLite metadata; fallback web cu checkpoint-uri IndexedDB | Teste reale de întrerupere, background, playback și quota |
| Notificări | Local Notifications native, snooze/cancel și rollback logic | Restart, Doze, Focus și permisiuni pe Android/iOS reale |
| Stocare mobilă | SQLite nativ și migrare protejată integrate; criptarea at-rest este dezactivată | Acceptanță fizică Android/iOS pentru migrare, recovery și secure-key lifecycle înainte de activare |
| AI cloud | Endpoint server-side, context allowlisted, Core preview/confirm | Supabase real, HTTPS deploy, secrete, e2e și spend caps |
| Billing | RevenueCat client + webhook/entitlement/meters SQL implementate în PR #55 | Configurare proiect real + sandbox store tests + webhook verificat |
| Sincronizare | Nu este implementată | Nu promite sync/backup multi-device |
| Pachete native | 12 dependențe native/toolchain directe pin-uite; lockfile v3 cu 177 intrări și graf tranzitiv; `npm ci` + verificare în CI Android/iOS | Menține lockfile-ul sincronizat cu `package.json`; verifică pe fiecare HEAD final |
| Distribuție | CI produce APK debug și iOS Simulator app, nu pachete semnate | AAB/IPA/archive semnate, provisioning și store upload |
| Legal / privacy | Drafturi interne pregătite | Completare operator/furnizori/contact/retention + revizuire juridică |
| Store listing | Necompletat | Icon, screenshots, descrieri, age rating, App Privacy/Data Safety |
| Suport / operațiuni | Neconfigurat | URL suport, monitorizare, backup, incident/rollback plan |

## P0 — înainte de orice public beta cu utilizatori externi

- [ ] Identitate comercială: denumire operator, forma juridică, CUI/registru, adresă și contact oficial.
- [ ] Bundle ID final: ro.collector.mobile este provizoriu; decide identificatorul înainte de App Store Connect / Play Console.
- [ ] SQLite encryption at-rest: protected SQLite migration coordinator integrat cu snapshot paginat criptat AES-256-GCM, chei per-backup în native SecureStorage, fișiere app-private, restore tranzacțional și verificare read-back. Feature gate `sqliteEncryptionEnabled` și Capacitor encryption flags rămân OFF. Înainte de activare: CI pe HEAD + acceptanță fizică Android/iOS pentru DB v7 existent, întreruperi, wrong/missing key, storage pressure și Core replay.
- [ ] Backend cloud: proiect Supabase real, Auth flows/confirmare email/reset parolă, migrarea SQL aplicată, RLS/RPC permissions revizuite, proiect de staging separat de producție.
- [ ] Cloud API public: deploy HTTPS, host/secrete, CORS strict, health/monitoring, spend limit OpenAI, alertare și verificare rate limit. Nu folosi serverul local collector-v11/server.js ca backend de producție.
- [ ] OpenAI: model și tarif reale confirmate în configurare, limite lunare testate, comportament la provider outage/rate limit și key management server-only.
- [ ] RevenueCat: produse lunare/anuale, entitlement exact pro, offering curent, store app IDs/keys și webhook secret/product allowlist. Păstrează Restore Behavior = Keep with original App User ID până când transferul este implementat și testat.
- [ ] Sandbox: purchase, restore după reinstall, renewal, cancellation, billing issue/grace period, refund, expiration, account recovery și confirmarea emailului pe Android și iOS.
- [ ] Privacy / terms: completează și publică politica/termenii, stabilește scopuri, temeiuri, regiuni de procesare, retention, subprocessors, mecanisme de drepturi GDPR și contacte. Drafturile din repository nu sunt documente finale.
- [ ] Ștergere cont: verifică pe proiect Supabase real; explică diferența între ștergerea contului cloud, datele locale și abonamentul din store. Ștergerea contului nu anulează abonamentul și nu golește automat SQLite local.
- [ ] Dispozitive reale: migrare v7 pe instalare existentă, restart/upgrade, storage full, înregistrări lungi, suspendare background, apeluri telefonice, Bluetooth/audio routing, playback, permisiuni și notificări.
- [ ] Manual acceptance: rezolvă checklist-ul deschis din issue #4 cu date sintetice, fără a importa/exporta date operaționale personale.

## P1 — înainte de store review

- [ ] Build Android AAB semnat cu keystore și Play App Signing; nu publica APK debug.
- [ ] Build iOS Archive/IPA semnat, certificates/profiles și App Store Connect/TestFlight; build-ul simulator nu este distribuibil.
- [x] Reproductibilitate toolchain: `package.json` și `package-lock.json` v3 blochează dependențele directe și tranzitive; `mobile:install-toolchain` rulează `npm ci`, iar Android/iOS CI execută `mobile:verify-toolchain`. Verificat în repository și în workflow-urile de pe HEAD `0c9b866`; păstrează această verificare la actualizările de dependențe.
- [ ] Verifică bundle-ul final: fără .env, service-role key, OpenAI API key, server local, teste, rapoarte sau documente interne.
- [ ] Verifică bundle-ul final și App Privacy / Google Play Data safety pe baza fluxurilor reale: Supabase Auth, OpenAI text/context, RevenueCat/store metadata, audio local și speech recognition oferit de browser/OS.
- [ ] Publică URL-uri funcționale pentru Privacy Policy, Terms, Support și Account Deletion (unde este cerut).
- [ ] Pregătește icon, splash, screenshots reale, descriere, categorii, age rating, prețuri, perioadă de abonament, auto-renew și instrucțiuni de anulare.
- [ ] Configurează crash/health monitoring, alertare cost AI, backup/restore pentru datele server-side și procedură de rollback.
- [ ] Rulează Quality Suite, Cloud API, Android și iOS fără anulări pe același HEAD final; atașează artefactele și rezultatele.

## P2 — limitări de produs care trebuie comunicate

- [ ] Nu promite sync multi-device, cloud backup sau workspaces până la implementarea și validarea lor.
- [ ] Nu promite captură vocală offline universală: SpeechRecognition diferă între browsere/OS și nu este garantat local.
- [ ] Nu promite înregistrare continuă în background pe Android până la foreground service și teste de durată/Doze; iOS background mode necesită validare pe dispozitive.
- [ ] AI interpretează și propune; Core validează; utilizatorul confirmă. Nicio comandă nu se execută fără confirmare.
- [ ] Definește strategia trial-led: ipoteză inițială 30 zile full trial (campanii 60–90 zile se testează separat), Pro lunar/anual, fallback Basic după expirare, quota și prețuri numai după testarea costurilor/conversiei. Collection Intelligence este core; nu se vinde ca addon separat. Păstrează accesul la date/export după expirare.

## Ordine recomandată pentru lansare

1. Alpha intern local-first, fără cloud/billing public, cu testare hardware și migrare de date.
2. Beta închisă cu backend staging, autentificare recuperabilă și produse sandbox.
3. Store review cu build-uri semnate, documente complete și Data Safety/Privacy labels.
4. Lansare graduală numai după validarea crash rate, cost AI, restore și procedurii de suport.

**Regulă:** PR #55 rămâne draft; nu se face merge, deploy, activare de billing sau publicare în magazine fără aprobarea explicită a utilizatorului.


## SQLite encryption technical gate
See `SQLITE-ENCRYPTION-MIGRATION-PLAN.md` for the staged SQLCipher migration. The plugin supports encryption, but configuration remains disabled until crash-safe migration, secure-key lifecycle, Core replay verification, and physical-device tests are complete. Do not simply enable the flags: that could make existing plaintext user data inaccessible.

## Update 26 nov 2026 — AI transparency + trial

- [x] UI disclose înainte de AI că audio original rămâne local, iar text/context limitat este transmis serverului/providerului; jurnalul complet și audio nu sunt trimise.
- [x] Disclosure prezent în toate cele trei entry points și regression test adăugat.
- [ ] CI complet verde pe HEAD după modificările de disclosure.
- [ ] Trial metadata disclosure (durată, eligibilitate, preț ulterior, auto-renew) bazat pe metadata Store/RevenueCat reală; copy nu trebuie inventat.
- [ ] Post-expiry Basic behavior testat pe native device și sandbox.
- [x] Regresie Cloud API pentru entitlement cu expires_at în trecut (status downgrade + provider blocked) — test authored; CI validation pending.
- [x] Playwright browser regression pentru local Basic CRUD + JSON export (schema v7, journal) — test authored; CI validation pending.
- [ ] Trial disclosure real: RevenueCat/store metadata pentru intro price/period, eligibility și renewal price/auto-renew; API metadata incomplete/eligibility nu poate fi dedusă, deci fără copy până la store sandbox/config validation.

- [x] Playwright regression: malformed JSON and backup missing valid Collector schema are rejected without changing existing local data — test authored; CI validation pending (26 Nov 2026).

- [x] JSON export now labels format and explicitly discloses `audioIncluded: false`; Audit UI warns recordings are not transferred by JSON export/import. Audio export/restore remains a separate launch/product gap (test authored; CI pending).

- [x] Native audio index fail-closed validation (safe managed paths, unique IDs, metadata validity) + regression tests authored; CI pending.
- [x] Audio clear-all validates the complete index before deleting any files; unsafe-path regression authored; assertion updated for shared fail-closed index validation; CI pending.
- [x] SQLite recovery snapshot rejects duplicate/empty keys and preserves malformed backup; regression authored; CI pending.
- [x] Transactional recovery rollback regression: injected restore failure must restore previous KV rows and retain recovery backup; CI pending.
- [x] Native toolchain direct-version verification wired into both Android and iOS CI; test covers missing/mismatched package; CI pending. Full transitive lock remains open.

- [x] Native audio recovery checkpoint validates safe ID/path/format before filesystem access; regression authored, CI pending.
- [x] Separate native audio backup v1 export/import with additive duplicate handling, limits and rollback cleanup; UI added. Automated tests authored, CI and physical-device validation pending. Browser fallback does not currently support audio backup.
- [x] Release-bundle audit script wired into Android/iOS CI after mobile bundle generation; detects private/hidden files and server-secret patterns. CI pending.
- [x] iOS CI explicitly runs direct toolchain pin verification.
- [x] Basic/offline E2E covers local entity, Work draft persistence, Core preview and no AI request/no automatic note commit; CI pending.
- [ ] Native audio backup/restore physical-device validation: long recordings, storage quota, failed filesystem write, playback after import, app restart.
- [ ] Full native transitive toolchain lockfile and clean npm ci reproducibility remain unresolved.

- [x] Audio import validates identifier length and timestamp before creating files; regression coverage pending CI.

- [x] Audio-backup malformed records fail closed; only existing duplicate IDs are skipped; regression authored, CI pending.


## Product correction — AI memory + reminders + tiered subscription (26 Nov 2026)

Authoritative decision document: `PRODUCT-DECISIONS-2026-11-26.md`.

- [ ] Trial full AI experience with transparent store-authoritative trial length/eligibility/renewal details.
- [ ] Paid plans Small €5/month, Medium €15/month, Large €30/month; AI included in all. Implement server-side tier quotas and usage/budget enforcement; no user API key.
- [ ] Replace single-Pro UI/product assumptions with tier/entitlement model while preserving server-authoritative access and purchase restore.
- [ ] AI structured interpretation produces natural sentence summary, source-linked facts, tasks/reminder suggestions and ambiguity state.
- [ ] Reminder intent auto-creation: explicit intention/date/time/context; native schedule success before confirmation; idempotency; default time configurable; ambiguous/negated/uncertain intent never silently scheduled.
- [ ] Reminders include completion, snooze, source recording/transcript link, and Activity/Memory recall.
- [ ] Recording → transcription → AI interpretation → memory/summary → spoken TTS playback validated; original audio/transcript retained and playback interruption/retry tested.
- [ ] Source-grounded memory retrieval with source timestamp and jump-to-record; unsupported facts answered as unknown.
- [ ] E2E tests for explicit/ambiguous/negated reminders, date parsing/timezone/DST, scheduling failure/permission denial, duplicates, task completion and reminder recall.
- [ ] Trial expiry and each tier boundary tests; data/export remains accessible; no live billing changes without explicit approval.

Audit finding: current branch has only the generic Core-operation AI proposal contract and a standalone native reminder service. Reminder AI integration, semantic audio summary/TTS, memory retrieval and 3-tier pricing/quotas are not yet implemented/validated.


## Implementation progress update — 26 November 2026

The following capabilities have received implementation in the current feature branch; these entries do **not** replace their end-to-end release acceptance:

- Structured Recall includes AI synthesis over a bounded allowlist of local retrieved evidence, namespaced source IDs, exact source-ID validation and event-source navigation. Real OpenAI/browser/device validation remains open.
- Native reminders now require verified local persistence before scheduling, use state-aware idempotency, serialize snooze and attempt compensating rollback. Uncertain notification scheduling is explicitly surfaced and duplicate creation is blocked.
- Reminder completion/snooze still update the local reminder service only; they are not yet represented as canonical Core task/event records or exposed through Activity/Memory recall.
- The current recorder → AI → Core path remains user-triggered. Background/unattended processing is not enabled.
- TTS/voice playback, tiered subscriptions, external sandbox tests, encryption/privacy review, physical-device acceptance and signed store builds remain outstanding.

Latest code CI checkpoint before the documentation update: Cloud API PASS, Android debug APK PASS, iOS Simulator PASS; Node/Core, Chromium and Firefox PASS; WebKit E2E still running. Recheck the new HEAD's workflow runs before claiming the complete suite is green.


## Release readiness update — reminder lifecycle batch (26 Nov 2026)

Implementation now includes source-linked reminder lifecycle events in the append-only Core journal, stable idempotency, durable Core outbox, startup/manual retries and crash recovery around native scheduling. Recall can find these events without raw transcript persistence. Explicit full local erase cancels native reminders and clears the associated local outbox as part of the same privacy operation.

Still unchecked:
- [ ] Dedicated canonical Core task/reminder projection (current lifecycle uses structured `event.note` events).
- [ ] Physical Android/iOS testing for notification scheduling, reboot recovery, permission changes and notification cancellation edge cases.
- [ ] WebKit E2E and Android debug APK on final PR HEAD; current runtime HEAD `a09f47d9` had both in progress at the last verification.
- [ ] Real OpenAI provider Recall E2E, TTS, subscriptions/store sandbox, production Supabase isolation, encryption/privacy review, signed release builds.

Do not merge PR #55, deploy, enable live billing or claim store-ready while these gates remain open.


## Update 1 dec 2026 — optimizare locală imagini

- [x] Optimizator local pentru fotografiile asociate entităților: JPEG/WebP adaptive WebP (max. 2560 px, quality candidates 90–78%), PNG recomprimat lossless fără resize.
- [x] GIF animat/SVG și PNG peste 8 MP sunt păstrate intacte; fallback original dacă browserul/encoderul nu poate procesa sau economia este sub 5%.
- [x] Galerie afișează dimensiunea originală → stocată și procentul economisit; procesarea afișează status și previne selecții duplicate.
- [x] Metadata compresiei este validată la persistare și la preflight backup import; metadata inconsistentă respinsă.
- [x] Optimizator, storage photo-memory și chronology sunt incluse în bundle mobile; teste de bundle verifică ordinea scripturilor.
- [ ] Acceptanță pe dispozitive reale: camera, JPEG/HEIC fallback, PNG transparență și peste 8 MP, GIF animat, comparație AI Vision, export/import backup și verificarea clarității.
- [ ] CI verde pe HEAD final; rezultate în curs la momentul update-ului.


## Audit update — 13 decembrie 2026

- [x] SQLite migration cleanup requires explicit Core-validation acknowledgement; regression test confirms the recovery backup cannot be removed before validation.
- [x] Superseded: protected, capacity-appropriate migration snapshots are implemented and integrated with the SQLite migration state machine (see engineering update 13 Dec 2026). Physical-device acceptance remains a hard blocker.
- [ ] Run crash/interruption, storage-pressure, restore, wrong-key, and Core replay tests on physical Android and iOS devices.
- [ ] Generate and commit a complete native dependency lockfile; the current mobile toolchain installer uses `--no-save --no-package-lock`, so transitive native dependencies are not yet reproducible through `npm ci`.
- Encryption feature flag and Capacitor platform encryption flags remain OFF. No migration or production configuration was activated.


## CI checkpoint — 13 decembrie 2026 (HEAD 5a8bb2aa70757b381a5ee17eb748d3d571bf820a)

- [x] Cloud API workflow run 49157888726 — PASS; authenticated API tests and deployable container build passed.
- [x] Mobile Build workflow run 49157888736 — PASS; Android debug APK and iOS Simulator build passed, including native plugin wiring, allowlisted web bundle, and release-bundle audit.
- [x] Quality Suite workflow run 49157888764 — PASS; Core/AI tests, generated invariants, Replay benchmarks, Chromium, Firefox and WebKit E2E passed.
- [x] SQLite migration adapter regression updated to pass the explicit `{coreValidated:true}` acknowledgement before backup cleanup.
- [x] Superseded: protected SQLite migration backup is implemented and integrated; see the 13 Dec 2026 migration-integration and hardening checkpoints. Encryption feature flag and Capacitor platform encryption flags remain OFF.
- [ ] Complete transitive native toolchain lockfile is not implemented. Current package-lock covers only the root development dependencies; the workflow still installs native packages with `--no-save --no-package-lock`.
- [ ] Physical Android/iOS recovery, wrong-key, interruption, storage-pressure and Core replay acceptance remain outstanding.

This checkpoint verifies only the exact HEAD above. It does not authorize merge, deployment, store release, live billing, or enabling SQLite encryption.


## Engineering batch — protected backup primitive (13 decembrie 2026)

- [x] Added `sqlite-protected-backup.js`: AES-256-GCM encrypted chunk files in Capacitor app-private DATA storage; per-backup random 256-bit key stored via injected native secure storage; authenticated manifest committed last.
- [x] Added 8 isolated tests for chunked snapshot round-trip, wrong/missing key, ciphertext tampering, interrupted write, secure-store read-back failure, cleanup, and invalid identifiers.
- [x] Ran the isolated test file in Node.js 22 locally: 8/8 PASS.
- [x] Added the new module to the mobile bundle's allowlisted file list.
- [x] Superseded by the 13 Dec 2026 protected SQLite migration integration: paginated snapshots, secure native keys, app-private encrypted files, transactional restore, Core-validation-gated cleanup and restart recovery are integrated. Keep all encryption flags OFF until physical-device acceptance.
- [ ] No GitHub Actions run was returned for the latest connector-authored commits at this checkpoint; the isolated local tests are not a substitute for full CI.
- [ ] Mobile toolchain remains non-reproducible: native dependencies are installed via `--no-save --no-package-lock`; full transitive lockfile generation and `npm ci` validation remain outstanding.

No production encryption, merge, deployment, store release, purchase, or billable AI action was performed.


## Engineering update — protected backup integrity (13 decembrie 2026)

- [x] Protected SQLite backup validates manifest identity, chunk ordering, per-chunk row counts and total row consistency.
- [x] Duplicate KV keys rejected during snapshot creation and snapshot iteration; authenticated malformed-manifest regression added.
- [x] Two additional isolated tests authored (10 total in test-sqlite-protected-backup.js).
- [ ] Confirm full Quality Suite, Cloud API and Mobile Build on the final branch HEAD; current run IDs were started before this documentation-only update.
- [x] Superseded: protected backup is integrated with paged SQLite snapshot/restore and Core-validation-gated recovery. Physical Android/iOS recovery tests remain mandatory.
- [ ] Keep all SQLite encryption flags disabled until integration and device validation are complete.


## Engineering update — protected SQLite migration integration (13 decembrie 2026)

- [x] Added paginated keyset snapshot of `collector_kv`; no full-table materialization during backup or restore.
- [x] SQLite values take precedence over matching legacy localStorage values; exact legacy values are stored in a separate encrypted snapshot for safe cleanup.
- [x] Added native SecureStorage adapter and app-private Filesystem integration; production native storage adapter refuses plaintext fallback when encryption is requested without the protected coordinator.
- [x] Restore runs in a single SQLite transaction with rollback and streamed read-back verification.
- [x] Cleanup requires Core validation and removes only legacy values unchanged since snapshot; cleanup checkpoint supports restart.
- [x] Older plaintext migration backup is preserved and blocks automatic conversion pending explicit recovery.
- [ ] Full CI rerun on latest HEAD: first integration run exposed five failures; fixes were committed afterward and require green confirmation.
- [ ] Physical Android/iOS tests for actual plugin APIs, existing v7 DB conversion, interrupted restore, wrong/missing keys, storage pressure and Core replay.
- [ ] Encryption flags and `sqliteEncryptionEnabled` remain OFF; no user database conversion has been activated.


## CI checkpoint — 13 decembrie 2026 (HEAD 2b1250b812ebadcf05191905df50c2c149a6ad0f)

- [x] Quality Suite — run 49165530782: PASS; Core/AI, generated invariants, Replay benchmark și E2E Chromium, Firefox, WebKit.
- [x] Cloud API — run 49165530912: PASS; authenticated API tests și container build.
- [x] Mobile Build — run 49165530827: PASS; Android debug APK și iOS Simulator app, cu native plugin wiring și release-bundle audit.
- [x] Localization regression tests incluse în Quality Suite; defectul de sintaxă din catalog a fost remediat înainte de acest HEAD.
- [ ] Toolchain-ul nativ complet nu este încă fixat tranzitiv în lockfile. `mobile:install-toolchain` folosește în continuare `--no-save --no-package-lock`; versiunile directe sunt verificate, dar instalarea completă nu este reproductibilă prin `npm ci`.
- [ ] Acceptanța fizică Android/iOS, inclusiv migrare SQLite v7, recovery/interruption, storage pressure, notificări, audio și playback.
- [ ] Build-uri Android AAB și iOS IPA/Archive semnate; CI produce doar APK debug și iOS Simulator app.

Acest checkpoint validează exclusiv HEAD-ul menționat. Nu autorizează merge, deploy, billing live, activarea criptării SQLite sau publicarea în magazine.


## Checkpoint CI — 14 decembrie 2026

HEAD `67259a82b998d7ef3d5b4d37736140f8ed88d0a1`:
- Quality Suite run `49258142050`: PASS; Core/AI, invariants, Replay și E2E Chromium, Firefox, WebKit.
- Cloud API run `49258142090`: PASS.
- Mobile Build run `49258142083`: PASS; Android debug APK și iOS Simulator app.
- Android Gradle folosește `gradle-maven-mirror.init.gradle`, cu mirror GCS pentru Maven Central și repository-ul original ca fallback; build-ul a trecut.
- Dependențele native nu sunt încă fixate într-un lockfile complet. Acesta rămâne gate deschis; nu se declară reproductibilitate completă până la `npm ci` curat.

Artefactele sunt disponibile în run-ul Mobile Build: Android debug APK și iOS Simulator app. Nu sunt AAB/IPA semnate și nu înlocuiesc acceptanța pe dispozitive fizice.


## Checkpoint CI — 14 decembrie 2026 (HEAD `d1f4fae42561d91b000dc0a4d86b23f20b81c0a5`)

- [x] Quality Suite run `49287552995`: PASS — Core/AI, generated invariants, Replay benchmark, E2E Chromium, Firefox și WebKit.
- [x] Cloud API run `49287552971`: PASS.
- [x] Mobile Build run `49287552946`: PASS — Android debug APK și iOS Simulator app; native plugin wiring și release-bundle audit incluse.
- [x] Audio recorder checkpoint hardening: persist/read-back înainte de captură, protecție pentru sesiuni pending, cleanup verificat și păstrarea sesiunii recuperabile dacă ștergerea fișierului parțial eșuează.
- [x] Regression coverage pentru storage acknowledgements, checkpoint read-back și cancel cleanup failure.
- [x] Corectate tarifele Standard pentru `gpt-6.1-terra` și `gpt-6-luna`, cu teste care previn regresia subestimării costurilor.
- [ ] Lockfile complet pentru toolchain-ul nativ și instalare `npm ci` reproductibilă; scriptul folosește încă `--no-save --no-package-lock` pentru dependențele native tranzitive.
- [ ] Acceptanță fizică Android/iOS pentru audio/background, notificări, SQLite v7 și migrare protejată.
- [ ] AAB/IPA semnate, backend staging real, RevenueCat sandbox, privacy/legal final și observability.

Acest checkpoint validează doar SHA-ul indicat. APK-ul este debug, aplicația iOS este pentru Simulator. Nu autorizează merge, deploy, billing live, activarea criptării SQLite sau publicarea în magazine.


## Corecție de audit — 19 decembrie 2026

Statusul vechi despre toolchain-ul nativ incomplet este supersedat. În HEAD `0c9b8665f33be611edf8ad42c76d04c278cc506b`, `package.json` conține 12 dependențe native/toolchain directe pin-uite, `package-lock.json` v3 are 177 de intrări, iar scriptul `mobile:install-toolchain` folosește `npm ci --no-audit --no-fund`. Verificatorul validează versiunea instalată, `package.json`, intrarea root din lockfile, versiunea pachetului, URL HTTPS și SHA-512 integrity pentru fiecare dependență așteptată. Restanța de lockfile complet nu mai este un blocker activ.

CI pe HEAD-ul menționat: Quality Suite PASS (`50473974525`), Cloud API PASS (`50473974399`), Mobile Build încă în execuție (`50473974387`): iOS simulator smoke PASS; Android debug APK build PASS, Android emulator install/launch smoke în execuție la ultima verificare. Nu declara Mobile Build PASS până la finalizarea smoke testului Android.
