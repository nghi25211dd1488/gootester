#!/usr/bin/env bash
set -euo pipefail

# start-ui.sh — Khởi động Giao diện Web UI/UX Điều khiển 12-Tester Studio
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
chmod +x "${SCRIPT_DIR}/web_studio.py"
exec python3 "${SCRIPT_DIR}/web_studio.py"
