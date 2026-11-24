#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
daily_test_runner.py (v2.0) — Autonomous Android App QA & Google Play 12-Tester / 14-Day Engine.

Các nâng cấp hiện đại hoá (v2.0):
  1. Multi-Device Fingerprint & Unique Android ID (`device_profiles.py`).
  2. Auto-Update / Auto-Install trực tiếp từ Google Play Store (`vitals_collector.py`) khi bạn đẩy bản release mới.
  3. Stateful UI Graph Explorer (`smart_explorer.py`):
     - Khám phá theo đồ thị trạng thái màn hình (`screen_hash`), ưu tiên bấm 100% các nút/tab mới chưa đi qua.
     - Tự động bấm "Allow / Cho phép" cho hộp thoại xin quyền Android Runtime Permission.
     - Tự động chọn tài khoản Gmail khi gặp bảng "Sign in with Google" (`com.google.android.gms` OAuth Account Picker).
     - Hỗ trợ kịch bản bước tuỳ chỉnh (`custom_scenarios` DSL) + tự động điền form Email/Password.
  4. Deep Android Vitals Telemetry:
     - Đo dung lượng RAM thực tế (`Total PSS MB` qua `dumpsys meminfo`).
     - Đo độ mượt khung hình (`Total Frames` & `Janky Frames %` qua `dumpsys gfxinfo`).
     - Bắt stack trace lỗi Crash (`FATAL EXCEPTION`) và `ANR` từ `logcat`.
  5. 14-Day Campaign Tracker & Web Dashboard (`dashboard_generator.py`):
     - Cập nhật tiến độ chiến dịch 14 ngày (`reports/campaign_db.json`).
     - Sinh trang Web Dashboard Dark-Mode (`reports/dashboard.html`).
     - Tự động viết sẵn bộ câu trả lời tiếng Anh xin lên Production (`reports/production_access_answers.md`).
"""
import argparse
import datetime
import json
import random
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

from device_profiles import get_profile_for_slot, generate_deterministic_android_id
from vitals_collector import (
    get_app_version_info,
    sync_and_auto_update_from_play_store,
    collect_app_vitals,
)
from smart_explorer import (
    StatefulGraphExplorer,
    get_top_activity_name,
    handle_system_dialogs,
    run_custom_scenarios,
)
from dashboard_generator import (
    update_campaign_db,
    generate_production_answers,
    generate_html_dashboard,
)
from zero_cost_engine import list_android_users, pick_physical_device
from account_rotator import (
    dump_compose_nodes,
    find_node_by_keyword,
    get_device_google_accounts,
    login_account_on_app,
    wake_device,
)
from p780_hyper_engine import run_p780_single_account_pipeline

BASE_DIR = Path(__file__).resolve().parent
CONFIG_PATH = BASE_DIR / "config.json"
MUMUTOOL = "/Applications/MuMuPlayer Pro.app/Contents/MacOS/mumutool"
ADB = "/opt/homebrew/bin/adb"


def adb_cmd(serial, *args, timeout=25):
    cmd = [ADB, "-s", serial] + list(args)
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    return p.returncode, p.stdout.strip(), p.stderr.strip()


def mumu_cmd(*args, timeout=30):
    cmd = [MUMUTOOL] + [str(a) for a in args]
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    return p.returncode, p.stdout.strip(), p.stderr.strip()


def get_screen_size(serial):
    _, out, _ = adb_cmd(serial, "shell", "wm", "size")
    m = re.search(r"(\d+)x(\d+)", out)
    if m:
        return int(m.group(1)), int(m.group(2))
    return 1080, 1920


def parse_bounds(bounds_str):
    m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", bounds_str or "")
    if not m:
        return None
    x1, y1, x2, y2 = map(int, m.groups())
    if x2 <= x1 or y2 <= y1:
        return None
    return (x1 + x2) // 2, (y1 + y2) // 2, x2 - x1, y2 - y1


def dump_ui_nodes(serial):
    return dump_compose_nodes(adb_cmd, serial)


def is_app_in_foreground(serial, app_pkg):
    _, out, _ = adb_cmd(serial, "shell", "dumpsys", "activity", "activities")
    for line in out.splitlines():
        if "ResumedActivity" in line and (app_pkg in line or "permissioncontroller" in line or "com.google.android.gms" in line):
            return True
    return False


def launch_target_app(serial, app_pkg):
    adb_cmd(
        serial, "shell", "monkey",
        "-p", app_pkg,
        "-c", "android.intent.category.LAUNCHER",
        "1"
    )


def try_auto_login_if_needed(serial, nodes, login_cfg):
    if not login_cfg.get("enabled"):
        return False
    username = login_cfg.get("default_username", "")
    password = login_cfg.get("default_password", "")
    if not username or not password:
        return False

    edit_nodes = [n for n in nodes if "EditText" in n["cls"]]
    if len(edit_nodes) < 2:
        return False

    print("    [Auto-Login] Phát hiện form Email/Password (>=2 EditText), đang tự động điền...")
    u_node, p_node = edit_nodes[0], edit_nodes[1]
    adb_cmd(serial, "shell", "input", "tap", str(u_node["cx"]), str(u_node["cy"]))
    time.sleep(0.5)
    adb_cmd(serial, "shell", "input", "text", username.replace(" ", "%s"))
    time.sleep(0.5)

    adb_cmd(serial, "shell", "input", "tap", str(p_node["cx"]), str(p_node["cy"]))
    time.sleep(0.5)
    adb_cmd(serial, "shell", "input", "text", password.replace(" ", "%s"))
    time.sleep(0.5)
    adb_cmd(serial, "shell", "input", "keyevent", "4")
    time.sleep(0.8)

    submit_kw = [k.lower() for k in login_cfg.get("submit_text_keywords", [])]
    for n in nodes:
        label = (n["text"] + " " + n["desc"] + " " + n["res_id"]).lower()
        if n["clickable"] and any(k in label for k in submit_kw):
            print(f"    [Auto-Login] Bấm nút đăng nhập tại ({n['cx']}, {n['cy']})")
            adb_cmd(serial, "shell", "input", "tap", str(n["cx"]), str(n["cy"]))
            time.sleep(3.0)
            return True
    return False


def run_session_on_device(serial, label, slot_num, cfg, report_dir, target_email="", target_password=""):
    app_pkg = cfg["app_package"]
    prof = get_profile_for_slot(slot_num)
    device_model_str = f"{prof['manufacturer']} {prof['model']}"

    wake_device(adb_cmd, serial)
    aid = generate_deterministic_android_id(f"tester_slot_{slot_num}_{target_email or prof['model']}")
    adb_cmd(serial, "shell", "settings", "put", "secure", "android_id", aid)

    dur_min = cfg["session_duration_seconds"]["min"]
    dur_max = cfg["session_duration_seconds"]["max"]
    delay_min = cfg["action_delay_seconds"]["min"]
    delay_max = cfg["action_delay_seconds"]["max"]
    duration = random.randint(dur_min, dur_max)

    acct_tag = f" | Email={target_email}" if target_email else ""
    print(f"\n▶ [{label}] ({serial}{acct_tag} | Model={device_model_str} | AndroidID={aid[:8]}...) — Phiên {duration}s")

    # 1. Đồng bộ & Tự động Cập nhật/Cài đặt trên Google Play Store (chỉ chạy ở slot đầu tiên để tiết kiệm thời gian)
    play_sync = {"installed": False, "version_code": 0, "version_name": "none", "play_store_action": "SKIPPED"}
    if slot_num == 1 and cfg.get("open_play_store_before_test", True):
        print(f"  [1/5] Mở Google Play Store kiểm tra bản cập nhật cho `{app_pkg}`...")
        if cfg.get("auto_update_from_play_store", True):
            play_sync = sync_and_auto_update_from_play_store(adb_cmd, dump_ui_nodes, serial, app_pkg)
        else:
            v = get_app_version_info(adb_cmd, serial, app_pkg)
            play_sync.update(v)
    else:
        v = get_app_version_info(adb_cmd, serial, app_pkg)
        play_sync.update(v)

    if not play_sync["installed"]:
        print(f"  ⚠️ Ứng dụng `{app_pkg}` chưa được cài đặt trên {label}!")
        return {
            "device": label,
            "email": target_email,
            "device_model": device_model_str,
            "serial": serial,
            "app_package": app_pkg,
            "installed": False,
            "version_code": None,
            "version_name": None,
            "status": "NOT_INSTALLED",
            "duration_sec": 0,
            "actions_performed": 0,
            "unique_screens_visited": 0,
            "unique_activities_visited": 0,
            "memory_pss_mb": 0,
            "jank_percent": 0,
            "crashes_detected": 0,
        }

    print(
        f"  [2/5] Xác nhận phiên bản `{app_pkg}`: v{play_sync['version_name']} (versionCode={play_sync['version_code']})"
    )

    # 2. Xoá logcat & reset gfxinfo, khởi chạy App
    adb_cmd(serial, "logcat", "-c")
    adb_cmd(serial, "shell", "dumpsys", "gfxinfo", app_pkg, "reset")
    launch_target_app(serial, app_pkg)
    time.sleep(3.0)

    # 2b. Nếu có chỉ định `target_email`, thực hiện quy trình Đăng xuất tài khoản cũ & Đăng nhập `target_email`
    auth_info = {"ok": True, "method": "NONE"}
    if target_email:
        print(f"  [2b/5] 🔐 Đang tự động chuyển sang tài khoản `{target_email}`...")
        auth_info = login_account_on_app(adb_cmd, serial, app_pkg, target_email, target_password)
        if not auth_info.get("ok"):
            print(f"  ⚠️ Không đăng nhập được `{target_email}` (Lý do: {auth_info.get('method')}) — chuyển sang tài khoản kế tiếp.")
            return {
                "device": label,
                "email": target_email,
                "device_model": device_model_str,
                "serial": serial,
                "app_package": app_pkg,
                "installed": True,
                "version_code": play_sync["version_code"],
                "version_name": play_sync["version_name"],
                "status": auth_info.get("method", "LOGIN_SKIPPED"),
                "duration_sec": 0,
                "actions_performed": 0,
                "unique_screens_visited": 0,
                "unique_activities_visited": 0,
                "memory_pss_mb": 0,
                "jank_percent": 0,
                "crashes_detected": 0,
            }
        print(f"  ✅ Đã đăng nhập thành công `{target_email}` ({auth_info.get('method')})!")

    width, height = get_screen_size(serial)
    explorer = StatefulGraphExplorer(app_pkg, cfg.get("avoid_text_keywords", []))
    start_ts = time.time()
    actions = 0
    login_attempted = False

    # 3. Chạy kịch bản custom_scenarios / recorded_flow (nếu có)
    custom_steps = cfg.get("custom_scenarios", [])
    if custom_steps:
        actions += run_custom_scenarios(adb_cmd, dump_ui_nodes, serial, custom_steps, width, height)

    # 4. Vòng lặp Khám phá Đồ thị Trạng thái Giao diện (Stateful UI Graph Traversal)
    print(f"  [3/5] Đang chạy Stateful UI Graph Explorer ({duration}s)...")
    while time.time() - start_ts < duration:
        if not is_app_in_foreground(serial, app_pkg):
            launch_target_app(serial, app_pkg)
            time.sleep(2.5)

        nodes = dump_ui_nodes(serial)

        # Tự động xử lý hộp thoại cấp quyền Android hoặc chọn tài khoản Google OAuth
        if cfg.get("auto_grant_runtime_permissions", True) or cfg.get("auto_google_oauth_sign_in", True):
            if handle_system_dialogs(adb_cmd, serial, nodes):
                actions += 1
                continue

        app_nodes = [n for n in nodes if n["pkg"] == app_pkg]
        if not login_attempted and app_nodes:
            if try_auto_login_if_needed(serial, app_nodes, cfg.get("login_credentials", {})):
                login_attempted = True
                actions += 1
                continue

        top_act = get_top_activity_name(adb_cmd, serial)
        decision = explorer.pick_next_action(top_act, app_nodes, width, height)
        act_type = decision["type"]

        if act_type == "tap":
            target = decision["node"]
            novel_tag = "MỚI" if decision.get("novel") else "LẶP"
            desc_str = (
                target["text"]
                or target["desc"]
                or target["res_id"].split("/")[-1]
                or target["cls"].split(".")[-1]
            )
            print(f"    -> [Tap-{novel_tag}] `{desc_str[:30]}` tại ({target['cx']}, {target['cy']})")
            adb_cmd(serial, "shell", "input", "tap", str(target["cx"]), str(target["cy"]))
        elif act_type == "scroll_down":
            sx = width // 2 + random.randint(-60, 60)
            sy1, sy2 = int(height * 0.74), int(height * 0.26)
            print("    -> [Scroll] Vuốt cuộn khám phá danh sách")
            adb_cmd(serial, "shell", "input", "swipe", str(sx), str(sy1), str(sx), str(sy2), str(random.randint(360, 620)))
        else:
            print("    -> [Back] Quay lại màn hình trước")
            adb_cmd(serial, "shell", "input", "keyevent", "4")

        actions += 1
        time.sleep(random.uniform(delay_min, delay_max))

    # 5. Đưa app về tiền cảnh, chụp ảnh màn hình và thu thập Android Vitals
    if not is_app_in_foreground(serial, app_pkg):
        launch_target_app(serial, app_pkg)
        time.sleep(2.0)

    screenshot_file = report_dir / f"tester_{slot_num:02d}.png"
    adb_cmd(serial, "shell", "screencap", "-p", "/sdcard/test_proof.png")
    adb_cmd(serial, "pull", "/sdcard/test_proof.png", str(screenshot_file))

    print("  [4/5] Đang thu thập chỉ số Android Vitals (RAM PSS, Frame Jank %, Crash/ANR)...")
    vitals = collect_app_vitals(adb_cmd, serial, app_pkg)
    total_issues = vitals["crash_count"] + vitals["anr_count"]

    print(
        f"  [5/5] ✅ Hoàn tất [{label}]: {actions} thao tác | {len(explorer.visited_screens)} màn hình | RAM={vitals['memory_pss_mb']}MB | Jank={vitals['jank_percent']}% | Crash/ANR={total_issues}"
    )

    return {
        "device": label,
        "device_model": device_model_str,
        "android_id": aid,
        "serial": serial,
        "app_package": app_pkg,
        "installed": True,
        "version_code": play_sync["version_code"],
        "version_name": play_sync["version_name"],
        "play_store_action": play_sync["play_store_action"],
        "status": "PASS" if total_issues == 0 else "CRASH_DETECTED",
        "duration_sec": int(time.time() - start_ts),
        "actions_performed": actions,
        "unique_screens_visited": len(explorer.visited_screens),
        "unique_activities_visited": len(explorer.visited_Activities),
        "memory_pss_mb": vitals["memory_pss_mb"],
        "total_frames": vitals["total_frames"],
        "jank_percent": vitals["jank_percent"],
        "crashes_detected": total_issues,
        "crash_samples": vitals["crash_samples"],
        "screenshot": str(screenshot_file),
        "timestamp": datetime.datetime.now().isoformat(),
    }


def wait_for_mumu_boot(idx, timeout=75):
    start = time.time()
    port = None
    while time.time() - start < timeout:
        rc, out, _ = mumu_cmd("info", idx)
        if rc == 0 and out:
            try:
                p = json.loads(out).get("return", {}).get("adb_port")
                if p and int(p) > 0:
                    port = int(p)
                    break
            except Exception:
                pass
        time.sleep(1.5)
    if not port:
        return None
    serial = f"127.0.0.1:{port}"
    subprocess.run([ADB, "connect", serial], capture_output=True)
    while time.time() - start < timeout:
        subprocess.run([ADB, "connect", serial], capture_output=True)
        rc, boot, _ = adb_cmd(serial, "shell", "getprop", "sys.boot_completed")
        if rc == 0 and boot.strip() == "1":
            return serial
        time.sleep(1.5)
    return None


def main():
    ap = argparse.ArgumentParser(description="Autonomous Google Play 12-Tester / 14-Day Runner v2.0")
    ap.add_argument("--package", help="Ghi đè app_package trong config.json")
    ap.add_argument(
        "--mode",
        choices=["account_rotation", "physical_multiuser", "adb_devices", "mumu_sequential"],
        help="Chế độ chạy (account_rotation = Tự động xoay vòng đăng nhập 12 tài khoản Email/Google trên 1 máy)",
    )
    ap.add_argument("--email", help="Chỉ chạy test cho 1 tài khoản email cụ thể")
    args = ap.parse_args()

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    if args.package:
        cfg["app_package"] = args.package
    if args.mode:
        cfg["mode"] = args.mode

    today = datetime.date.today().isoformat()
    report_dir = BASE_DIR / "reports" / today
    report_dir.mkdir(parents=True, exist_ok=True)

    results = []
    mode = cfg.get("mode", "account_rotation")

    if mode == "account_rotation" or args.email:
        serial = pick_physical_device(cfg.get("wireless_adb_serial"))
        if not serial:
            print("❌ Không tìm thấy máy Android qua USB hoặc Wi-Fi ADB.")
            return

        # Kết hợp danh sách tài khoản Google trên máy + danh sách mật khẩu trong config.json
        device_emails = get_device_google_accounts(adb_cmd, serial)
        custom_accts = cfg.get("tester_accounts", {})  # { "email@gmail.com": "password_optional" }
        all_emails = list(dict.fromkeys(device_emails + list(custom_accts.keys())))

        if args.email:
            all_emails = [args.email]

        if not all_emails:
            print("⚠️ Chưa tìm thấy tài khoản email nào, sẽ chạy phiên mặc định không đổi tài khoản.")
            res = run_session_on_device(serial, "Tester-01", 1, cfg, report_dir)
            results.append(res)
        else:
            print(f"[+] Chế độ `account_rotation` trên `{serial}` — Sẽ xoay vòng đăng nhập & test {len(all_emails)} tài khoản:")
            for idx, em in enumerate(all_emails, 1):
                print(f"    {idx:02d}. {em}")
            for slot_num, em in enumerate(all_emails, 1):
                pw = custom_accts.get(em, cfg.get("default_tester_password", ""))
                res = run_p780_single_account_pipeline(
                    adb_cmd,
                    serial,
                    cfg["app_package"],
                    slot_num,
                    em,
                    pw,
                    report_dir,
                    sync_play_store=cfg.get("open_play_store_before_test", True),
                )
                results.append(res)
    elif mode == "physical_multiuser":
        serial = pick_physical_device(cfg.get("wireless_adb_serial"))
        if not serial:
            print("❌ Không tìm thấy máy Android thật qua USB hoặc Wi-Fi ADB.")
            return
        users = list_android_users(serial)
        if not users:
            users = [{"id": 0, "name": "Owner"}]
        print(f"[+] Chế độ 0đ `physical_multiuser` trên `{serial}` — Tổng số User Profiles: {len(users)}")
        for slot_num, u in enumerate(users, 1):
            uid = u["id"]
            u_label = f"PhoneUser-{uid}({u['name']})"
            print(f"\n[+] Đang chuyển máy Android sang User Profile `{u_label}`...")
            adb_cmd(serial, "shell", "am", "start-user", str(uid))
            adb_cmd(serial, "shell", "am", "switch-user", str(uid))
            time.sleep(4)
            res = run_session_on_device(serial, u_label, slot_num, cfg, report_dir)
            results.append(res)
        print("\n[+] Đang trả điện thoại về lại User chính (Owner, userId=0)...")
        adb_cmd(serial, "shell", "am", "switch-user", "0")
    elif mode == "adb_devices":
        p = subprocess.run([ADB, "devices"], capture_output=True, text=True)
        serials = [
            line.split("\t")[0]
            for line in p.stdout.splitlines()[1:]
            if "\tdevice" in line
        ]
        if not serials:
            print("❌ Không tìm thấy thiết bị Android nào đang kết nối qua `adb devices`.")
            return
        for idx, serial in enumerate(serials, 1):
            res = run_session_on_device(serial, f"Device-{idx:02d}", idx, cfg, report_dir)
            results.append(res)
    else:
        rc, out, _ = mumu_cmd("info", "all")
        instances = []
        if rc == 0 and out:
            data = json.loads(out).get("return", {})
            instances = data.get("results", [data] if "index" in data else [])
        if not instances:
            print("❌ Không tìm thấy instance MuMuPlayer nào.")
            return

        for slot_num, inst in enumerate(instances, 1):
            idx = inst.get("index")
            name = inst.get("name", f"Tester-{slot_num:02d}")
            was_running = inst.get("state") == "running"
            if not was_running:
                print(f"\n[+] Đang khởi động MuMuPlayer instance `{name}` (index={idx})...")
                mumu_cmd("open", idx)
            serial = wait_for_mumu_boot(idx)
            if not serial:
                print(f"❌ Không thể kết nối ADB tới `{name}` (index={idx}).")
                continue
            time.sleep(3)
            res = run_session_on_device(serial, name, slot_num, cfg, report_dir)
            results.append(res)
            if not was_running:
                print(f"[+] Đang đóng `{name}` (index={idx}) để giải phóng RAM...")
                mumu_cmd("close", idx)
                time.sleep(3)

    # Lưu báo cáo ngày, cập nhật CSDL chiến dịch 14 ngày, sinh Web Dashboard & Câu trả lời Production
    json_path = report_dir / "summary.json"
    md_path = report_dir / "summary.md"
    json_path.write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")

    db = update_campaign_db(BASE_DIR, today, cfg["app_package"], results)
    ans_path = generate_production_answers(BASE_DIR, db)
    dash_path = generate_html_dashboard(BASE_DIR, db)

    lines = [
        f"# Báo Cáo Kiểm Thử Tự Động Hằng Ngày v2.0 ({today})",
        f"- **App Package**: `{cfg['app_package']}`",
        f"- **Tiến độ chiến dịch**: **{len(db.get('days_logged', {}))} / 14 ngày**",
        f"- **Tổng số tester đã chạy**: `{len(results)}`",
        "",
        "| Tester | Model Giả lập | Phiên bản | Trạng thái | Thời lượng | Thao tác (Màn hình) | RAM (PSS) | Frame Jank |",
        "| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: |",
    ]
    for r in results:
        lines.append(
            f"| {r['device']} | {r.get('device_model','')} | `v{r.get('version_name','?')} ({r.get('version_code','?')})` | **{r['status']}** | {r.get('duration_sec', 0)}s | {r['actions_performed']} ({r.get('unique_screens_visited',0)}) | {r.get('memory_pss_mb',0)} MB | {r.get('jank_percent',0)}% |"
        )
    md_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    print(f"\n======================================================================")
    print(f"✅ Báo cáo ngày {today}:             {md_path}")
    print(f"📊 Web Dashboard 14 Ngày:           {dash_path}")
    print(f"📝 Câu trả lời xin lên Production:  {ans_path}")
    print(f"======================================================================")


if __name__ == "__main__":
    main()
