# Collector SQLite at-rest encryption — implementation plan

Date: 2026-11-25
Branch: feature/openai-provider-integration / PR #55 draft

## Current verified state
- `collector-v11/storage-adapter.js` opens database `collector` with `encrypted:false`, `mode:no-encryption`.
- `collector-v11/capacitor.config.json` has `androidIsEncryption:false` and `iosIsEncryption:false`.
- The native plugin toolchain currently pins `@capacitor-community/sqlite@8.1.1`.
- SQLite stores the Collector KV snapshot; audio files are stored separately in app-private Filesystem storage. Encrypting the DB does not automatically encrypt audio files.
- CI builds debug Android and iOS simulator, but there has not been physical-device migration testing.

## Plugin capability
The SQLite community plugin documents SQLCipher AES-256 support, encrypted-new-database and conversion of existing non-encrypted databases, with platform encryption flags enabled in Capacitor config. The plugin has secure-secret APIs (`isSecretStored`, `setEncryptionSecret`, `checkEncryptionSecret`) and connection modes `secret` and `encryption`.

Official references:
- https://github.com/capacitor-community/sqlite/blob/master/docs/DatabaseEncryption.md
- https://github.com/capacitor-community/sqlite/blob/master/docs/API.md

## Safe implementation requirements (do not simply toggle flags)
1. **Enable platform capability** for Android/iOS only after the encryption bootstrap is implemented.
2. **Generate a cryptographically random per-install secret** (never hard-code or store in JS/localStorage); store it using the plugin's secure store/Keychain/Keystore integration.
3. **New install:** create DB encrypted using the plugin's `secret` mode and verify `isDatabaseEncrypted` before normal reads/writes.
4. **Existing plaintext DB:** take a verified backup/export or use the plugin's documented encryption conversion path. Conversion must be recoverable; never delete the original until post-conversion integrity and Core replay checks pass.
5. **Existing encrypted DB:** require the secure-store secret; if missing/invalid, fail closed with a recovery message. Never silently create a new empty DB, overwrite, or delete the user's data.
6. **Legacy localStorage v7 migration:** keep the legacy source intact until the encrypted destination has been written and read back, Core validation/replay succeeds, and a migration marker is committed atomically.
7. **Crash recovery:** model migration states explicitly (started, backup verified, encrypted conversion, validation, complete); on restart resume or rollback without losing source data.
8. **Validate** encryption via plugin `isDatabaseEncrypted`, test wrong/missing secret, SQLCipher open/read/write, and backup/restore semantics. Do not expose secret in logs/errors.
9. **Audio privacy:** separately review native audio files and backups. SQLite encryption alone is not equivalent to whole-app data protection.
10. **Device validation:** Android and iOS physical-device tests are mandatory before claiming the migration is release-ready.

## Implementation sequence
- Stage A: capability/API audit and migration state machine tests using mocks; no production encryption toggle.
- Stage B: implement encrypted connection bootstrap and secure key lifecycle behind a guarded feature/config; keep legacy DB intact on any error.
- Stage C: CI build validation and plugin API tests.
- Stage D: manual test plan on Android+iOS with seeded v7 data, interrupted migration, restore, wrong key, app upgrade, and storage pressure.
- Stage E: only after Stage D, enable encryption flags by default for production builds and update privacy policy/checklist.

## Release gate
Encryption is not considered done until Stage D is signed off. Until then, config stays `false`, privacy draft must not claim at-rest encryption, and users must not be prompted to reset or reinstall to recover data.
\n\n## Stage B implementation checkpoint (2026-11-25)\n- Added `sqlite-encryption-bootstrap.js`: 256-bit random secret generated with Web Crypto, secure-store write and verification, new DB encrypted `secret` mode, existing encrypted DB requires stored secret, and plaintext DB fails closed without conversion.\n- `storage-adapter.js` accepts `requireEncryption` and bootstrap injection; when gated on it will not fall back to plaintext.\n- `collector-config.js` has `sqliteEncryptionEnabled:false`; native SQLite encryption flags remain false. Stage B is intentionally dormant until platform config and physical-device testing.\n- Added `test-sqlite-encryption-bootstrap.js` for new DB, secret storage failure, existing encrypted DB, missing key, plaintext refusal, random generator failure, and adapter integration.\n- Existing plaintext conversion is not implemented yet: the current app's journal/export/replay flow is not yet wired into a verified native database backup-and-restore conversion. Original DB remains untouched.\n\n\n### Migration implementation details / limitations\n- The backup includes the `collector_kv` table plus legacy Collector-prefixed localStorage entries (excluding cloud opt-out). SQLite values take precedence on key conflicts. After the app's Core validation succeeds, the migration completion hook removes only legacy keys whose values still match the captured snapshot, then removes the backup marker.\n- The temporary backup is held in the legacy localStorage key `collector_sqlite_encryption_migration_backup_v1`, and is removed only after encrypted database verification and KV read-back. A crash leaves it available for the next guarded startup. It is plaintext while present; the gate remains OFF until physical-device tests prove recovery and cleanup behavior.\n- Migration uses plugin `createConnection(... encrypted:true, mode:'encryption' ...)` for an existing plaintext DB, and `mode:'secret'` for a new DB / existing encrypted DB.\n- No physical Android/iOS test has been run yet. CI is the next validation step.\n

## Audit hardening checkpoint — 13 decembrie 2026

- Migration cleanup now requires an explicit `coreValidated: true` acknowledgement. The application supplies it only after `loadDb()` completes without setting the integrity-blocked state; the storage adapter forwards the acknowledgement to the bootstrap.
- Regression coverage verifies that cleanup without Core validation is rejected and the recovery backup remains intact; cleanup proceeds only after the explicit acknowledgement.
- This is a control-flow safeguard, not proof of end-to-end migration safety. The temporary recovery snapshot is still plaintext in `localStorage`, so encryption must remain disabled until a protected, capacity-appropriate backup/recovery mechanism replaces it and is validated on physical Android and iOS devices.
- The current `sqliteEncryptionEnabled` feature flag and Capacitor Android/iOS encryption flags remain false. No database conversion is enabled by this change.


## Protected backup primitive — 13 decembrie 2026

- Added `sqlite-protected-backup.js`, a dormant native backup primitive using AES-256-GCM (WebCrypto), a random 256-bit per-backup key stored through an injected native secure-storage interface, and private Capacitor Filesystem files.
- Snapshot rows are accepted as an iterable/async iterable and written in bounded 256 KiB plaintext chunks. Each chunk and the manifest are authenticated with unique 96-bit nonces and backup-specific additional authenticated data. The manifest is written last as the commit marker.
- Read-back verifies the complete encrypted snapshot before reporting success. Missing/wrong keys, ciphertext tampering, truncated files, invalid manifests, and incomplete writes fail closed; the source database is never modified by this primitive.
- Added isolated Node tests for chunking, ciphertext-only files, authenticated decryption, wrong/missing keys, interrupted writes, secure-store read-back, and cleanup.
- The module is copied into the mobile bundle but is NOT yet connected to `prepareSQLiteEncryption`; the existing migration still uses plaintext localStorage. Encryption remains disabled and this primitive is not yet a production recovery path.
- Remaining integration work: use paged SQLite reads (never materialize the full KV table), persist and discover a migration backup ID, restore in a single transaction with Core replay validation, handle orphaned chunks, and test the actual Capacitor SecureStorage/Filesystem APIs on physical Android and iOS devices.


## Protected backup validation hardening — 13 decembrie 2026

- Manifest validation now checks canonical creation timestamp parseability, database and backup identity, contiguous chunk filenames, positive per-chunk row counts, safe integer totals, and exact agreement between chunk row totals and the manifest total.
- Snapshot creation rejects duplicate KV keys before a manifest commit can be written. Snapshot iteration also rejects duplicate keys across chunks before exposing them to a restore consumer.
- Added regression coverage for duplicate source keys and an authenticated-but-inconsistent manifest (the test re-encrypts the modified manifest with the valid test key, proving the structural validator—not only AES-GCM authentication—rejects it).
- The protected backup primitive now has 10 isolated tests authored. The new commit's GitHub Quality Suite has passed its Core/AI test, generated invariant, Core phase 2, coverage and replay benchmark steps; browser tests are still running. Cloud API tests passed and its container build is in progress. Mobile build is queued/pending.
- This remains a dormant primitive: no SQLite migration integration, native device verification, or encryption activation has occurred. Keep sqliteEncryptionEnabled and Capacitor encryption flags OFF.


## Protected SQLite migration coordinator — 13 decembrie 2026

- Added `sqlite-protected-migration.js` and connected it to the native storage adapter and encryption bootstrap behind the existing `sqliteEncryptionEnabled` feature gate.
- The coordinator reads SQLite KV rows with keyset pagination (`key > lastKey`, bounded page size), merges legacy Collector-prefixed localStorage rows with SQLite precedence, and writes an authenticated encrypted snapshot. A separate encrypted legacy snapshot records the exact values eligible for cleanup. Only a small migration pointer (IDs, phase, timestamp) is stored in localStorage.
- Recovery streams the encrypted snapshot into SQLite inside one transaction, rolls back on any write error, and verifies the restored database against a second streamed read of the authenticated snapshot. It does not load the complete SQLite table into memory.
- Core-confirmed cleanup revalidates the encrypted snapshot, removes only legacy values that still match their captured value, records a restart-safe cleanup checkpoint, and removes encrypted backup material only after the Core acknowledgement.
- The existing plaintext migration-backup key is detected and causes a fail-closed stop; it is not silently imported, overwritten, or deleted. Such a legacy backup requires a separate explicit recovery path.
- Native secure-storage access is exposed through the existing Capacitor SecureStorage bundle; encrypted files use the app-private Filesystem DATA directory. Both modules are included in the mobile bundle and loaded before storage initialization.
- Production startup passes the protected coordinator whenever encryption is requested. Missing Filesystem/SecureStorage/coordinator APIs block the migration rather than falling back to a plaintext localStorage snapshot. The web platform continues using its existing non-encrypted Web Storage path while the feature flag is OFF.
- Automated regression tests cover pagination, SQLite-over-legacy precedence, encrypted snapshot confidentiality, transactional rollback, interrupted recovery, Core-gated cleanup, preservation of changed legacy values, and refusal to overwrite an older plaintext migration snapshot.
- **Release gate remains closed:** encryption config and `sqliteEncryptionEnabled` remain false. CI on the first integration attempt found five test failures; fixes were committed afterward, but a green rerun on the latest HEAD has not yet been confirmed. Native Android/iOS device validation, crash/storage-pressure tests, and recovery acceptance remain mandatory.
