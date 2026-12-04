#!/usr/bin/env bash
set -euo pipefail

# Turnkey installer for always-on Linux SBC hosts (Orange Pi Zero 3 / Raspberry Pi Zero 2 W / Mini PC)
# Allows physical Android QA devices (such as TINNO P780) to stay online 24/7 even when MacBook is OFF.

if [[ $EUID -ne 0 ]]; then
  echo "Run with sudo: sudo bash deploy/sbc-host/install_sbc_host.sh" >&2
  exit 1
fi

apt-get update
apt-get install -y --no-install-recommends python3 adb android-sdk-platform-tools-common ca-certificates

id -u gootester >/dev/null 2>&1 || useradd --system --create-home --groups plugdev --shell /usr/sbin/nologin gootester

mkdir -p /opt/gootester /etc/gootester /var/lib/gootester/logs /var/lib/gootester/apk_cache
cp -r agent /opt/gootester/
chown -R gootester:plugdev /opt/gootester /var/lib/gootester

if [[ ! -f /etc/gootester/device.env ]]; then
  cat > /etc/gootester/device.env <<'EOF'
GOOTESTER_CLOUD_URL=https://gootester.com
GOOTESTER_ALLOW_LIVE_ENV=1
GOOTESTER_DEVICE_ID=dev_sbc_android_01
GOOTESTER_DEVICE_SECRET=replace_with_generated_device_secret_min_32_chars
GOOTESTER_ADB_SERIAL=replace_with_adb_usb_serial
GOOTESTER_DEVICE_CLASS=usb_sbc_handset
GOOTESTER_STATE_DIR=/var/lib/gootester
GOOTESTER_V12C_ENGINE=1
GOOTESTER_QA_INTENT_SWITCH=1
EOF
  chmod 600 /etc/gootester/device.env
  chown gootester:plugdev /etc/gootester/device.env
  echo "Created /etc/gootester/device.env — edit it with your real device secret and USB serial."
fi

cp deploy/sbc-host/gootester-p780.service /etc/systemd/system/gootester-p780.service
systemctl daemon-reload
systemctl enable gootester-p780.service
echo "Installed systemd service. After editing /etc/gootester/device.env, run:"
echo "  sudo systemctl restart gootester-p780 && sudo journalctl -u gootester-p780 -f"
