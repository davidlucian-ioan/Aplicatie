#!/usr/bin/env bash
set -euo pipefail

APK_PATH="${1:-collector-v11/android/app/build/outputs/apk/debug/app-debug.apk}"
PACKAGE_ID="ro.collector.mobile"
OUTPUT_DIR="collector-v11/test-results"
LOG_PATH="${OUTPUT_DIR}/android-emulator-smoke.log"

if [[ ! -f "$APK_PATH" ]]; then
  echo "Android debug APK not found: $APK_PATH" >&2
  exit 1
fi

mkdir -p "$OUTPUT_DIR"
adb wait-for-device
adb install -r "$APK_PATH"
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

sleep 5
PID="$(adb shell pidof "$PACKAGE_ID" 2>/dev/null | tr -d '\r' || true)"
if [[ -z "$PID" ]]; then
  adb logcat -d -t 3000 > "$LOG_PATH" || true
  echo "Collector process exited shortly after launch." >&2
  exit 1
fi

adb logcat -d --pid="$PID" -v brief > "$LOG_PATH"
if grep -Eiq 'FATAL EXCEPTION|Fatal signal [0-9]+|am_crash|JavaScript Error:|Uncaught (ReferenceError|TypeError|SyntaxError)|E/Capacitor/Console|Plugin .* is not implemented' "$LOG_PATH"; then
  echo "Android runtime error detected. See matching lines below and $LOG_PATH." >&2
  grep -Ein 'FATAL EXCEPTION|Fatal signal [0-9]+|am_crash|JavaScript Error:|Uncaught (ReferenceError|TypeError|SyntaxError)|E/Capacitor/Console|Plugin .* is not implemented' "$LOG_PATH" >&2 || true
  exit 1
fi

echo "Android emulator smoke test passed (package=$PACKAGE_ID, pid=$PID); no native crash or WebView JavaScript error detected."
