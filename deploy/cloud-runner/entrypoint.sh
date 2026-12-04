#!/usr/bin/env bash
set -euo pipefail

SERIAL="${GOOTESTER_ADB_SERIAL:-redroid-1:5555}"
INTERVAL="${GOOTESTER_POLL_INTERVAL:-12}"
LOG_FILE="${GOOTESTER_LOG_FILE:-/var/lib/gootester/logs/cloud-daemon.log}"

mkdir -p "$(dirname "$LOG_FILE")" "${GOOTESTER_STATE_DIR:-/var/lib/gootester}/apk_cache"

echo "[cloud-runner] Starting ADB server and waiting for Android container ${SERIAL}..."
adb start-server

for attempt in $(seq 1 45); do
  adb connect "${SERIAL}" >/dev/null 2>&1 || true
  if adb -s "${SERIAL}" get-state 2>/dev/null | grep -q "^device$"; then
    boot_done="$(adb -s "${SERIAL}" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r\n' || true)"
    if [[ "${boot_done}" == "1" ]]; then
      echo "[cloud-runner] Android container ${SERIAL} booted and ADB ready (attempt ${attempt})."
      break
    fi
  fi
  sleep 2
done

# Configure deterministic headless QA display & power settings inside the container
adb -s "${SERIAL}" shell "
  settings put global stay_on_while_plugged_in 3 || true
  settings put global window_animation_scale 0 || true
  settings put global transition_animation_scale 0 || true
  settings put global animator_duration_scale 0 || true
  svc power stayon true || true
  wm dismiss-keyguard || true
" >/dev/null 2>&1 || true

exec python3 -m agent.cloud_daemon \
  --device-class "${GOOTESTER_DEVICE_CLASS:-cloud_android_container}" \
  --qa-intent-switch \
  --interval "${INTERVAL}" \
  --log-file "${LOG_FILE}"
