#!/usr/bin/env bash
set -euo pipefail

APP_PATH="${1:-collector-v11/ios/build/Build/Products/Debug-iphonesimulator/App.app}"
BUNDLE_ID="ro.collector.mobile"
OUTPUT_DIR="collector-v11/test-results"
SCREENSHOT_PATH="${OUTPUT_DIR}/ios-simulator-smoke.png"
LAUNCH_LOG_PATH="${OUTPUT_DIR}/ios-simulator-launch.log"

if [[ ! -d "$APP_PATH" ]]; then
  echo "iOS simulator app not found: $APP_PATH" >&2
  exit 1
fi

mkdir -p "$OUTPUT_DIR"
DEVICE_UDID="$(xcrun simctl list devices available -j | node -e '
let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", chunk => input += chunk);
process.stdin.on("end", () => {
  const data = JSON.parse(input);
  const devices = Object.values(data.devices || {}).flat()
    .filter(device => device.isAvailable && /^iPhone/.test(device.name));
  if (!devices.length) {
    process.stderr.write("No available iPhone simulator was found.\\n");
    process.exit(1);
  }
  process.stdout.write(devices[0].udid);
});
')"

if [[ -z "$DEVICE_UDID" ]]; then
  echo "Could not select an iPhone simulator." >&2
  exit 1
fi

xcrun simctl boot "$DEVICE_UDID" >/dev/null 2>&1 || true
xcrun simctl bootstatus "$DEVICE_UDID" -b
xcrun simctl install "$DEVICE_UDID" "$APP_PATH"
xcrun simctl launch "$DEVICE_UDID" "$BUNDLE_ID" | tee "$LAUNCH_LOG_PATH"
if ! grep -Fq "$BUNDLE_ID" "$LAUNCH_LOG_PATH"; then
  echo "The iOS simulator did not confirm the Collector bundle launch." >&2
  exit 1
fi

sleep 5
xcrun simctl io "$DEVICE_UDID" screenshot "$SCREENSHOT_PATH"
if [[ ! -s "$SCREENSHOT_PATH" ]]; then
  echo "The iOS simulator did not produce a launch screenshot." >&2
  exit 1
fi

echo "iOS simulator smoke test passed (device=$DEVICE_UDID, bundle=$BUNDLE_ID)."
