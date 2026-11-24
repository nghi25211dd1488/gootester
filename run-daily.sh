#!/usr/bin/env bash
set -euo pipefail

# run-daily.sh — Chạy phiên test hằng ngày cho App Android
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
chmod +x "${SCRIPT_DIR}/manage_instances.py" "${SCRIPT_DIR}/daily_test_runner.py"

python3 "${SCRIPT_DIR}/daily_test_runner.py" "$@"
