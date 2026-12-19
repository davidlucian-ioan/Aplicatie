#!/usr/bin/env bash
set -euo pipefail

APK_PATH="${1:-collector-v11/android/app/build/outputs/apk/debug/app-debug.apk}"
PACKAGE_ID="ro.collector.mobile"
OUTPUT_DIR="collector-v11/test-results"
LOG_PATH="${OUTPUT_DIR}/android-emulator-smoke.log"
ACCEPTANCE_MARKER="COLLECTOR_DEVICE_ACCEPTANCE_RESULT "

if [[ ! -f "$APK_PATH" ]]; then
  echo "Android debug APK not found: $APK_PATH" >&2
  exit 1
fi

mkdir -p "$OUTPUT_DIR"
adb wait-for-device
adb install -r "$APK_PATH"
# The dedicated CI APK runs the real native acceptance suite on first launch.
# Grant only the two runtime permissions needed by the synthetic mic/notification probes.
adb shell pm grant "$PACKAGE_ID" android.permission.RECORD_AUDIO >/dev/null 2>&1 || true
adb shell pm grant "$PACKAGE_ID" android.permission.POST_NOTIFICATIONS >/dev/null 2>&1 || true
adb logcat -c
adb shell am force-stop "$PACKAGE_ID" >/dev/null 2>&1 || true
adb shell monkey -p "$PACKAGE_ID" -c android.intent.category.LAUNCHER 1

PID=""
for attempt in $(seq 1 30); do
  PID="$(adb shell pidof "$PACKAGE_ID" 2>/dev/null | tr -d '\r' || true)"
  [[ -n "$PID" ]] && break
  sleep 1
done

if [[ -z "$PID" ]]; then
  adb logcat -d -t 3000 > "$LOG_PATH" || true
  echo "Collector did not start a process on the Android emulator." >&2
  exit 1
fi

ACCEPTANCE_FOUND=false
MISSING_PID_ATTEMPTS=0
for attempt in $(seq 1 180); do
  if adb logcat -d -v brief 2>/dev/null | grep -Fq "$ACCEPTANCE_MARKER"; then
    ACCEPTANCE_FOUND=true
    break
  fi

  # ADB can briefly return an empty pidof result while the Activity/WebView is
  # starting or the emulator is reconnecting. Do not treat one empty response
  # as an application exit; require 30 consecutive seconds without a process.
  PID="$(adb shell pidof "$PACKAGE_ID" 2>/dev/null | tr -d '\r' || true)"
  if [[ -z "$PID" ]]; then
    MISSING_PID_ATTEMPTS=$((MISSING_PID_ATTEMPTS + 1))
    if [[ "$MISSING_PID_ATTEMPTS" -ge 30 ]]; then
      echo "Collector process was not visible through ADB for 30 consecutive seconds." >&2
      break
    fi
  else
    MISSING_PID_ATTEMPTS=0
  fi
  sleep 1
done

adb logcat -d -v brief > "$LOG_PATH"
if [[ "$ACCEPTANCE_FOUND" != true ]]; then
  echo "Native device acceptance did not produce its result marker within 180 seconds." >&2
  grep -Ein 'FATAL EXCEPTION|Fatal signal|am_crash|JavaScript Error|Uncaught|Capacitor/Console' "$LOG_PATH" >&2 || true
  exit 1
fi

REPORT_LINE="$(grep -F "$ACCEPTANCE_MARKER" "$LOG_PATH" | tail -n 1)"
REPORT_JSON="${REPORT_LINE#*"$ACCEPTANCE_MARKER"}"
node - "$REPORT_JSON" <<'NODE'
'use strict';
const report = JSON.parse(process.argv[2]);
const required = [
  'Platformă și pluginuri native',
  'SQLite nativ — scriere, citire și ștergere verificată',
  'Filesystem app-private — scriere, citire și ștergere',
  'SecureStorage — ciclu de viață cheie',
  'Notificări native — livrare efectivă, verificare și cleanup',
  'Recorder AAC — captură, persistență, readback și ștergere',
  'SQLite temporar — migrare și recovery tranzacțional cu date sintetice',
];
const failed = report.results?.filter(item => item.status !== 'PASS') || [];
const names = new Set((report.results || []).map(item => item.name));
const missing = required.filter(name => !names.has(name));
if (report.failed !== 0 || report.passed !== required.length || failed.length || missing.length) {
  process.stderr.write('Native device acceptance failed: ' + JSON.stringify({passed:report.passed,failed:report.failed,failedChecks:failed,missing}) + '\n');
  process.exit(1);
}
process.stdout.write('Native device acceptance passed: ' + report.passed + '/' + required.length + ' checks on ' + report.platform + '.\n');
for (const item of report.results) process.stdout.write('PASS ' + item.name + ' (' + item.durationMs + ' ms)\n');
NODE

PID="$(adb shell pidof "$PACKAGE_ID" 2>/dev/null | tr -d '\r' || true)"
if [[ -z "$PID" ]]; then
  echo "Collector process exited after native acceptance." >&2
  exit 1
fi

if grep -Eiq 'FATAL EXCEPTION|Fatal signal [0-9]+|am_crash|JavaScript Error:|Uncaught (ReferenceError|TypeError|SyntaxError)|E/Capacitor/Console|Plugin .* is not implemented' "$LOG_PATH"; then
  echo "Android runtime error detected. See matching lines below and $LOG_PATH." >&2
  grep -Ein 'FATAL EXCEPTION|Fatal signal [0-9]+|am_crash|JavaScript Error:|Uncaught (ReferenceError|TypeError|SyntaxError)|E/Capacitor/Console|Plugin .* is not implemented' "$LOG_PATH" >&2 || true
  exit 1
fi

echo "Android emulator smoke test and native device acceptance passed (package=$PACKAGE_ID, pid=$PID)."
