# Collector — physical Android/iOS acceptance

Status: **prepared, not executed**. CI simulator/emulator builds are not evidence of physical-device behavior. This gate must be completed on at least one supported Android handset and one physical iPhone before enabling SQLite encryption or declaring a store-ready release.

## Safety constraints

- Keep sqliteEncryptionEnabled, Android encryption, and iOS encryption flags **OFF** throughout this acceptance run.
- Use synthetic accounts and synthetic Collector data only. Do not run destructive migration/recovery tests against a user's only copy of real data.
- Do not merge PR #55, deploy production services, activate live billing, or submit a store build as part of this test.
- Record device model, OS version, app build/commit SHA, plugin versions, free storage, test result, and sanitized logs for every case.
- A failed, ambiguous, or unverified restore is a **STOP** condition. Preserve the encrypted recovery snapshot and original database.

## Entry criteria

- [ ] Install the Android debug APK and iOS app built from the same final PR HEAD.
- [ ] Confirm the app starts, signs in/out, and remains usable with cloud/AI unavailable.
- [ ] Confirm the test database is synthetic and has a verified JSON export outside the device.
- [ ] Confirm the installed app's native plugin versions match the repository's pinned direct versions.
- [ ] Capture baseline database row count, Core replay result, and a checksum/export of the synthetic test dataset.
- [ ] Confirm encryption feature flags are OFF and capture their effective runtime values.

## Device matrix

| ID | Scenario | Procedure | Pass criteria |
|---|---|---|---|
| D01 | SecureStorage availability | Fresh install; create/read/delete a test key through the production Capacitor adapter; restart app and read it again. | Key persists across restart; delete is verified; no plaintext fallback. |
| D02 | App-private Filesystem | Write/read/delete a synthetic file under DATA; terminate and relaunch. | File survives restart, is private to the app, and cleanup is verified. |
| D03 | Existing v7 database | Install an app build with a synthetic v7 plaintext DB, then run the protected migration in the test harness with encryption still disabled at product level. | Snapshot is authenticated; row count and key/value contents match; Core replay succeeds. |
| D04 | Normal protected restore | Corrupt only the synthetic test DB after a verified snapshot; run recovery. | Restore is transactional; all rows match; Core replay and post-restore read-back pass. |
| D05 | Interrupted snapshot creation | Terminate the app during snapshot chunk creation; relaunch and call pending recovery. | Durable writing pointer identifies partial artifacts; partial files and secure key are removed; original DB remains unchanged. |
| D06 | Interrupted restore | Terminate during synthetic restore before transaction commit; relaunch and recover. | SQLite rolls back or authenticated snapshot restores the exact original dataset; no partial Core state. |
| D07 | Wrong/missing key | On a disposable synthetic backup, test a wrong key and then a missing key. | Authentication fails closed; no plaintext fallback; source DB and backup remain preserved. |
| D08 | Storage pressure | Inject Filesystem write failure at chunk, manifest, and delete stages; additionally test low free-space behavior on device. | Migration blocks before DB conversion; writing/cleanup checkpoint remains recoverable; no source rows are removed. |
| D09 | Core validation gate | Attempt cleanup without Core validation, then after a successful Core replay. | First attempt is rejected; second can clean only unchanged legacy values. |
| D10 | Finalization restart | Inject backup deletion failure after the durable finalizing checkpoint; restart and recover. | Recovery completes idempotently; no dangling pointer or backup key remains. |
| D11 | Large dataset | Repeat snapshot/restore with a representative large synthetic dataset and observe memory, duration, and free space. | Keyset pagination stays bounded; no full-table in-memory materialization; row count/checksum and Core replay match. |
| D12 | App lifecycle | Repeat D01–D11 with background/foreground, force-stop, reboot, and OS permission/storage changes where applicable. | No silent data loss, lockup, plaintext fallback, or unrecoverable migration state. |

## Platform-specific checks

### Android
- [ ] Test on a physical Android 13+ handset (record exact version and vendor).
- [ ] Install via adb install -r app-debug.apk; capture adb logcat around SecureStorage, Filesystem, and SQLite operations.
- [ ] Verify app-private DATA files are not accessible to another ordinary app/user.
- [ ] Repeat force-stop, reboot, low-storage, and app-upgrade scenarios.

### iOS
- [ ] Test on a physical iPhone (record exact model and iOS version); simulator results do not count.
- [ ] Install a device-signed development build using Xcode and a valid development provisioning profile.
- [ ] Verify Keychain persistence across app restart and the intended reinstall/update behavior.
- [ ] Verify app Documents/Data filesystem behavior, app termination during writes, device reboot, and low-storage handling.
- [ ] Confirm device logs contain no secrets, key material, audio payloads, or plaintext migration snapshots.

## Evidence to attach to PR #55

For each D01–D12 and each platform:
- Result: PASS / FAIL / BLOCKED.
- Device model + OS version.
- App commit SHA and build identifier.
- Synthetic dataset size, row count, and before/after checksum.
- Core replay result.
- Sanitized logs and relevant screenshots.
- Any failure-injection point and recovery outcome.

## Exit criteria

- [ ] D01–D12 pass on physical Android and physical iPhone.
- [ ] No unresolved recovery, key-lifecycle, filesystem, or data-integrity issue.
- [ ] Core replay and exact row/value verification pass after every restore path.
- [ ] Security review confirms keys remain in native secure storage and snapshot contents remain encrypted at rest.
- [ ] A separate explicit approval is obtained before changing any encryption flag.

Until all exit criteria pass, SQLite encryption remains disabled and this item remains a release blocker.

## Automated native acceptance panel (debug builds)

Before running the full D01–D12 matrix, install the debug build generated with `COLLECTOR_DEVICE_ACCEPTANCE=true` and run the panel in **Audit → Acceptanță dispozitiv (build de test)**. Export its JSON report and attach it to the PR.

The panel runs non-destructive probes against the installed native app:
- Current Collector SQLite adapter: create/read/delete one unique temporary key, with verified absence afterward.
- App-private Filesystem: write/read/delete a temporary file under `DATA`.
- Native SecureStorage: set/read/remove one unique key; no plaintext fallback.
- Local Notifications: request/check permission, schedule a notification in the future, verify it in `getPending`, cancel it and verify its absence.
- Native AAC recorder + AudioStore: record approximately two seconds, persist/read back metadata, verify the audio file, remove it and verify its absence.
- Protected migration on a disposable SQLite database with synthetic rows: create an encrypted paginated snapshot, alter synthetic rows, perform transactional recovery, verify exact rows, delete the snapshot and drop the scratch database.

This automated panel does not change the existing Collector database except for one temporary key that is removed and verified. The destructive migration/recovery probe runs only on a newly created scratch database and drops it on completion. It does not enable SQLite at-rest encryption. The panel does not replace the force-stop, reboot, storage-pressure, upgrade-from-v7, or long-duration lifecycle scenarios below.