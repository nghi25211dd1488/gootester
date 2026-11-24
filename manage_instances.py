#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
manage_instances.py (v2.0) — Quản lý Dàn 12 Máy Ảo Đa Cấu Hình (Multi-Model Fingerprint),
Hỗ trợ Cài đặt Lần đầu và Lập lịch Tự động Hằng Ngày (`launchd` macOS).
"""
import argparse
import json
import subprocess
import time
from pathlib import Path

from device_profiles import get_profile_for_slot, generate_deterministic_android_id
from vitals_collector import get_app_version_info

MUMUTOOL = "/Applications/MuMuPlayer Pro.app/Contents/MacOS/mumutool"
ADB = "/opt/homebrew/bin/adb"
BASE_DIR = Path(__file__).resolve().parent
CONFIG_PATH = BASE_DIR / "config.json"


def run_cmd(cmd, timeout=30):
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    return p.returncode, p.stdout.strip(), p.stderr.strip()


def adb_cmd(serial, *args, timeout=25):
    return run_cmd([ADB, "-s", serial] + list(args), timeout=timeout)


def mumu_info_all():
    rc, out, _ = run_cmd([MUMUTOOL, "info", "all"])
    if rc != 0 or not out:
        return []
    try:
        data = json.loads(out)
        ret = data.get("return", {})
        if isinstance(ret, dict) and "results" in ret:
            return ret["results"]
        if isinstance(ret, dict) and "index" in ret:
            return [ret]
    except Exception:
        pass
    return []


def wait_for_boot(idx, timeout=75):
    port = None
    start = time.time()
    while time.time() - start < timeout:
        rc, out, _ = run_cmd([MUMUTOOL, "info", str(idx)])
        if rc == 0 and out:
            try:
                p = json.loads(out).get("return", {}).get("adb_port")
                if p and int(p) > 0:
                    port = int(p)
                    break
            except Exception:
                pass
        time.sleep(1)

    if not port:
        return None

    serial = f"127.0.0.1:{port}"
    run_cmd([ADB, "connect", serial])
    while time.time() - start < timeout:
        run_cmd([ADB, "connect", serial])
        rc, boot, _ = run_cmd([ADB, "-s", serial, "shell", "getprop", "sys.boot_completed"])
        if rc == 0 and boot.strip() == "1":
            return serial
        time.sleep(1.5)
    return None


def cmd_create(args):
    existing = mumu_info_all()
    print(f"[+] Hiện có {len(existing)} instance trên MuMuPlayer Pro.")
    for i in range(1, args.count + 1):
        prof = get_profile_for_slot(i)
        setting = json.dumps({
            "vmName": prof["label"],
            "vmRootEnable": True,
            "vmCpuCount": 2,
            "vmMemoryOfMB": 2048,
        })
        print(f"  -> Đang tạo instance `{prof['label']}` ({prof['manufacturer']} {prof['model']})...")
        rc, out, err = run_cmd([MUMUTOOL, "create", "--type", "phone", "--setting", setting])
        if rc == 0:
            print(f"     ✅ Đã tạo `{prof['label']}`")
        else:
            print(f"     ❌ Lỗi tạo `{prof['label']}`: {err or out}")


def cmd_status(_args):
    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    app_pkg = cfg.get("app_package", "com.example.yourapp")
    instances = mumu_info_all()
    if not instances:
        print("[!] Chưa có instance MuMuPlayer nào.")
        return

    print(f"{'Index':<6} {'Tên & Model Thiết bị':<32} {'Trạng thái':<10} {'ADB Port':<9} {'Phiên bản App (' + app_pkg + ')'}")
    print("-" * 92)
    for inst in instances:
        idx = inst.get("index")
        name = inst.get("name", "")
        state = inst.get("state", "")
        port = inst.get("adb_port", "-")
        app_info_str = "(máy đang tắt)"
        if state == "running" and port:
            serial = f"127.0.0.1:{port}"
            run_cmd([ADB, "connect", serial])
            v = get_app_version_info(adb_cmd, serial, app_pkg)
            if v["installed"]:
                app_info_str = f"✅ v{v['version_name']} (code={v['version_code']})"
            else:
                app_info_str = "❌ Chưa cài"
        print(f"{str(idx):<6} {name[:30]:<32} {state:<10} {str(port):<9} {app_info_str}")


def cmd_setup_walkthrough(args):
    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    app_pkg = args.package or cfg.get("app_package", "com.example.yourapp")
    instances = mumu_info_all()
    if not instances:
        print("[!] Không tìm thấy instance nào. Hãy chạy `./manage_instances.py create --count 12` trước.")
        return

    for slot_num, inst in enumerate(instances, 1):
        idx = inst.get("index")
        prof = get_profile_for_slot(slot_num)
        name = inst.get("name", prof["label"])
        print(f"\n============================================================")
        print(f"  Chuẩn bị máy Tester #{slot_num}: {name} (index={idx})")
        print(f"============================================================")
        run_cmd([MUMUTOOL, "open", str(idx)])
        run_cmd([MUMUTOOL, "show"])
        serial = wait_for_boot(idx, timeout=75)
        if not serial:
            print(f"  ❌ Không kết nối được ADB vào {name}, bỏ qua.")
            continue

        # Gán Android ID độc lập cố định cho máy này
        aid = generate_deterministic_android_id(f"tester_slot_{idx}_{prof['model']}")
        adb_cmd(serial, "shell", "settings", "put", "secure", "android_id", aid)
        print(f"  ✅ Đã kết nối {serial} | Android ID độc lập: `{aid}`")
        print(f"  -> Đang mở Google Play Store tới trang ứng dụng `{app_pkg}`...")
        adb_cmd(
            serial, "shell", "am", "start",
            "-a", "android.intent.action.VIEW",
            "-d", f"market://details?id={app_pkg}",
            "com.android.vending"
        )
        input(f"  👉 Sau khi đăng nhập Gmail & bấm Cài đặt `{app_pkg}` trên {name}, nhấn [ENTER] để đóng máy này và chuyển sang máy tiếp theo...")
        run_cmd([MUMUTOOL, "close", str(idx)])
        time.sleep(3)


def cmd_schedule(args):
    """Tạo macOS LaunchAgent (`~/Library/LaunchAgents/com.g1agent.12tester.plist`) để tự chạy hằng ngày."""
    plist_dir = Path.home() / "Library" / "LaunchAgents"
    plist_dir.mkdir(parents=True, exist_ok=True)
    plist_path = plist_dir / "com.g1agent.12tester.plist"
    runner_sh = BASE_DIR / "run-daily.sh"
    log_out = BASE_DIR / "reports" / "launchd_daily.log"
    log_out.parent.mkdir(parents=True, exist_ok=True)

    plist_xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.g1agent.12tester</string>
    <key>ProgramArguments</key>
    <array>
        <string>/bin/bash</string>
        <string>{runner_sh}</string>
    </array>
    <key>StartCalendarInterval</key>
    <dict>
        <key>Hour</key>
        <integer>{args.hour}</integer>
        <key>Minute</key>
        <integer>{args.minute}</integer>
    </dict>
    <key>StandardOutPath</key>
    <string>{log_out}</string>
    <key>StandardErrorPath</key>
    <string>{log_out}</string>
</dict>
</plist>
"""
    plist_path.write_text(plist_xml, encoding="utf-8")
    run_cmd(["launchctl", "unload", str(plist_path)])
    rc, _, err = run_cmd(["launchctl", "load", str(plist_path)])
    if rc == 0:
        print(f"✅ Đã cài đặt lịch chạy tự động hằng ngày lúc {args.hour:02d}:{args.minute:02d} qua macOS launchd!")
        print(f"   File cấu hình: {plist_path}")
        print(f"   File log:      {log_out}")
    else:
        print(f"⚠️ Đã ghi file {plist_path} nhưng `launchctl load` trả về: {err}")


def main():
    ap = argparse.ArgumentParser(description="Quản lý dàn 12 Tester MuMuPlayer v2.0")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_create = sub.add_parser("create", help="Tạo thêm N máy ảo Tester mới với 12 cấu hình Flagship khác nhau")
    p_create.add_argument("--count", type=int, default=12, help="Số lượng máy ảo cần tạo (mặc định: 12)")
    p_create.set_defaults(func=cmd_create)

    p_status = sub.add_parser("status", help="Xem trạng thái tất cả máy ảo và phiên bản app")
    p_status.set_defaults(func=cmd_status)

    p_setup = sub.add_parser("setup-walkthrough", help="Mở lần lượt từng máy để đăng nhập Gmail & cài App lần đầu")
    p_setup.add_argument("--package", help="Ghi đè package name của app")
    p_setup.set_defaults(func=cmd_setup_walkthrough)

    p_sched = sub.add_parser("schedule", help="Cài đặt lịch tự động chạy hằng ngày trên macOS (launchd)")
    p_sched.add_argument("--hour", type=int, default=9, help="Giờ chạy hằng ngày (0-23, mặc định: 9)")
    p_sched.add_argument("--minute", type=int, default=30, help="Phút chạy hằng ngày (0-59, mặc định: 30)")
    p_sched.set_defaults(func=cmd_schedule)

    args = ap.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
