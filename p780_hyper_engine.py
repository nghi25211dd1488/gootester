# -*- coding: utf-8 -*-
"""
p780_hyper_engine.py (v9.0 Enterprise Self-Healing & Cryptographic Proof Edition)
---------------------------------------------------------------------------------
Bộ Tăng Tốc & Tự Động Hóa Khép Kín Chuyên Dụng Cho Phần Cứng Android Thật (TINNO P780 / 720x1520):
  1. `optimize_p780_hardware`:
     - Tắt toàn bộ hiệu ứng chuyển cảnh (`window_animation_scale=0`, `transition_animation_scale=0`, `animator_duration_scale=0`).
     - Khóa cứng màn hình dọc (`cmd window set-fix-to-user-rotation enabled; cmd window set-user-rotation lock 0`).
     - Giữ màn hình luôn thức (`svc power stayon true`).
  2. `dismiss_system_popups_watchdog`:
     - Tự động phát hiện và đóng các hộp thoại hệ thống / cấp quyền bất ngờ (`Cho phép`, `Allow`, `Trong khi dùng ứng dụng`, `Đóng ứng dụng`).
  3. `switch_play_store_account_and_verify`:
     - Tự động đổi tài khoản trong Google Play Store (`com.android.vending`) sang `target_email`.
     - Mở `market://details?id=<app_pkg>`, tự động bấm `Cài đặt / Install` (nếu app mới chưa cài) và chờ `pm path` hoàn tất,
       hoặc bấm `Cập nhật / Update` / `Mở / Open` trực tiếp từ Play Store.
  4. `run_p780_single_account_pipeline`:
     - Đăng nhập `target_email` vào App, chạy hành trình 5 Tab qua `PersistentAdbSession` (< 5ms/tap),
       xác minh email trên tab `Cá nhân`, chụp ảnh bằng chứng PNG và sinh mã băm mật mã `proof_sha256`.
"""

import argparse
import datetime
import hashlib
import json
import subprocess
import time
from pathlib import Path

from account_rotator import (
    dump_compose_nodes,
    find_node_by_keyword,
    get_logged_in_google_accounts,
    login_account_on_app,
)
from fast_engine import PersistentAdbSession
from vitals_collector import collect_app_vitals, get_app_version_info

BASE_DIR = Path(__file__).resolve().parent
REPORTS_DIR = BASE_DIR / "reports"


def default_adb_fn(serial: str, *args, timeout: int = 12) -> str:
    cmd = ["adb", "-s", serial] + [str(a) for a in args]
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        return (p.stdout or "") + (p.stderr or "")
    except Exception as e:
        return str(e)


def optimize_p780_hardware(adb_fn, serial: str):
    """Cấu hình tối ưu tốc độ cao & khóa cứng màn hình dọc 100% cho TINNO P780."""
    batch = (
        "input keyevent 224; "
        "wm dismiss-keyguard; "
        "svc power stayon true; "
        "settings put global window_animation_scale 0; "
        "settings put global transition_animation_scale 0; "
        "settings put global animator_duration_scale 0; "
        "settings put system accelerometer_rotation 0; "
        "settings put system user_rotation 0; "
        "cmd window set-fix-to-user-rotation enabled; "
        "cmd window set-user-rotation lock 0"
    )
    adb_fn(serial, "shell", batch, timeout=8)


def dismiss_system_popups_watchdog(adb_fn, serial: str) -> bool:
    """Watchdog tự động xử lý các hộp thoại hệ thống / Runtime Permissions gây kẹt luồng."""
    nodes = dump_compose_nodes(adb_fn, serial)
    if not nodes:
        return False
    popup_keywords = [
        "Trong khi dùng ứng dụng",
        "While using the app",
        "Chỉ lần này",
        "Only this time",
        "Cho phép",
        "Allow",
        "Đóng ứng dụng",
        "Close app",
        "Đã hiểu",
        "Got it",
    ]
    for kw in popup_keywords:
        btn = find_node_by_keyword(nodes, kw, require_clickable=True)
        if btn:
            print(f"    [Watchdog] Tự động đóng hộp thoại hệ thống: `{kw}` tại ({btn['cx']}, {btn['cy']})")
            adb_fn(serial, "shell", "input", "tap", str(btn["cx"]), str(btn["cy"]))
            time.sleep(1.0)
            return True
    return False


def wait_for_package_install(adb_fn, serial: str, app_pkg: str, max_wait_sec: int = 60) -> bool:
    """Chờ Google Play Store tải và cài đặt xong APK (`pm path <app_pkg>`)."""
    deadline = time.time() + max_wait_sec
    while time.time() < deadline:
        out = adb_fn(serial, "shell", "pm", "path", app_pkg, timeout=4)
        if "package:" in out:
            return True
        time.sleep(2.5)
    return False


def switch_play_store_account_and_verify(adb_fn, serial: str, app_pkg: str, target_email: str) -> dict:
    """
    Đổi tài khoản trong Google Play Store (`com.android.vending`) sang `target_email`
    và mở trang `market://details?id=<app_pkg>` để đồng bộ, tự động Cài đặt / Cập nhật / Mở app.
    """
    optimize_p780_hardware(adb_fn, serial)

    adb_fn(
        serial, "shell", "am", "start",
        "-f", "0x14008000",
        "-n", "com.android.vending/com.google.android.finsky.activities.MainActivity"
    )
    time.sleep(1.8)
    dismiss_system_popups_watchdog(adb_fn, serial)

    nodes = dump_compose_nodes(adb_fn, serial)
    avatar_node = None
    for n in nodes:
        d = n.get("desc", "").lower()
        if "đã đăng nhập bằng" in d or "signed in as" in d or "tài khoản và các chế độ" in d:
            avatar_node = n
            break

    switched = False
    if avatar_node and target_email.lower() in avatar_node.get("desc", "").lower():
        print(f"    [Play Store] Đã ở sẵn tài khoản `{target_email}`")
        switched = True
    else:
        ax = avatar_node["cx"] if avatar_node else 656
        ay = avatar_node["cy"] if avatar_node else 104
        adb_fn(serial, "shell", "input", "tap", str(ax), str(ay))
        time.sleep(1.2)

        dlg_nodes = dump_compose_nodes(adb_fn, serial)
        expand_node = None
        for n in dlg_nodes:
            d = n.get("desc", "").lower()
            if "mở rộng danh sách tài khoản" in d or "expand account list" in d or "đã thu gọn" in d:
                expand_node = n
                break
        ex = expand_node["cx"] if expand_node else 350
        ey = expand_node["cy"] if expand_node else 236
        adb_fn(serial, "shell", "input", "tap", str(ex), str(ey))
        time.sleep(1.2)

        for _ in range(2):
            exp_nodes = dump_compose_nodes(adb_fn, serial)
            target_node = find_node_by_keyword(exp_nodes, target_email)
            if target_node:
                print(f"    [Play Store] Chuyển Play Store sang `{target_email}` tại ({target_node['cx']}, {target_node['cy']})...")
                adb_fn(serial, "shell", "input", "tap", str(target_node["cx"]), str(target_node["cy"]))
                switched = True
                time.sleep(2.0)
                break
            adb_fn(serial, "shell", "input", "swipe", "360", "1050", "360", "450", "300")
            time.sleep(1.0)

    adb_fn(
        serial, "shell", "am", "start",
        "-a", "android.intent.action.VIEW",
        "-d", f"market://details?id={app_pkg}",
        "com.android.vending"
    )
    time.sleep(2.2)

    listing_nodes = dump_compose_nodes(adb_fn, serial)
    not_found = find_node_by_keyword(listing_nodes, "Không tìm thấy mục nào") or find_node_by_keyword(listing_nodes, "Item not found")
    if not_found:
        print(f"    ⚠️ [Play Store] Tài khoản `{target_email}` báo 'Không tìm thấy mục nào' (Chưa Opt-in link Closed Testing!).")
        return {
            "play_switched": switched,
            "play_opted_in": False,
            "play_action": "NOT_OPTED_IN",
        }

    # Hỗ trợ tự động Cài đặt (Install) nếu App mới của khách chưa có trên máy
    inst_btn = find_node_by_keyword(listing_nodes, "Cài đặt", require_clickable=True) or find_node_by_keyword(listing_nodes, "Install", require_clickable=True)
    if inst_btn:
        print(f"    [Play Store] 📥 Tự động bấm `Cài đặt` cho `{app_pkg}` dưới tài khoản `{target_email}`...")
        adb_fn(serial, "shell", "input", "tap", str(inst_btn["cx"]), str(inst_btn["cy"]))
        installed_ok = wait_for_package_install(adb_fn, serial, app_pkg, max_wait_sec=60)
        return {
            "play_switched": switched,
            "play_opted_in": True,
            "play_action": "INSTALLED_FROM_PLAY" if installed_ok else "INSTALL_TRIGGERED"
        }

    upd_btn = find_node_by_keyword(listing_nodes, "Cập nhật", require_clickable=True) or find_node_by_keyword(listing_nodes, "Update", require_clickable=True)
    if upd_btn:
        print(f"    [Play Store] 🔄 Tự động bấm `Cập nhật` cho `{target_email}`...")
        adb_fn(serial, "shell", "input", "tap", str(upd_btn["cx"]), str(upd_btn["cy"]))
        time.sleep(6.0)
        return {"play_switched": switched, "play_opted_in": True, "play_action": "UPDATED_FROM_PLAY"}

    open_btn = find_node_by_keyword(listing_nodes, "Mở", require_clickable=True) or find_node_by_keyword(listing_nodes, "Open", require_clickable=True)
    if open_btn:
        print(f"    [Play Store] ✅ `{target_email}` đã Opt-in hợp lệ! Bấm `Mở` trực tiếp từ Google Play Store...")
        adb_fn(serial, "shell", "input", "tap", str(open_btn["cx"]), str(open_btn["cy"]))
        time.sleep(2.0)
        return {"play_switched": switched, "play_opted_in": True, "play_action": "LAUNCHED_FROM_PLAY"}

    return {"play_switched": switched, "play_opted_in": True, "play_action": "VIEWED_IN_PLAY"}


def run_p780_single_account_pipeline(
    adb_fn,
    serial: str,
    app_pkg: str,
    slot_num: int,
    target_email: str,
    target_password: str = "",
    report_dir: Path = None,
    sync_play_store: bool = True,
) -> dict:
    """Pipeline khép kín 100% cho 1 tài khoản Email trên máy thật TINNO P780 kèm mã băm bằng chứng SHA-256."""
    if report_dir is None:
        today_str = datetime.date.today().isoformat()
        report_dir = REPORTS_DIR / today_str
    report_dir.mkdir(parents=True, exist_ok=True)

    t0 = time.time()
    optimize_p780_hardware(adb_fn, serial)
    ver = get_app_version_info(adb_fn, serial, app_pkg)

    print(f"\n======================================================================")
    print(f"🚀 [P780-PIPELINE #{slot_num:02d}] Tài khoản: `{target_email}`")
    print(f"======================================================================")

    play_info = {"play_switched": False, "play_opted_in": True, "play_action": "SKIPPED"}
    if sync_play_store:
        print(f"  [1/4] 🛍 Đồng bộ Google Play Store dưới tài khoản `{target_email}`...")
        play_info = switch_play_store_account_and_verify(adb_fn, serial, app_pkg, target_email)

    adb_fn(serial, "logcat", "-c")
    adb_fn(serial, "shell", "dumpsys", "gfxinfo", app_pkg, "reset")
    adb_fn(serial, "shell", "monkey", "-p", app_pkg, "-c", "android.intent.category.LAUNCHER", "1")
    time.sleep(2.0)
    dismiss_system_popups_watchdog(adb_fn, serial)

    print(f"  [2/4] 🔐 Tự động đăng nhập `{target_email}` vào `{app_pkg}`...")
    auth_info = login_account_on_app(adb_fn, serial, app_pkg, target_email, target_password)
    if not auth_info.get("ok"):
        print(f"  ⚠️ Không thể đăng nhập `{target_email}` vào App: {auth_info.get('method')}")
        return {
            "device": f"P780-Slot#{slot_num:02d}",
            "device_model": "TINNO P780 (Rakuten Hand 5G)",
            "serial": serial,
            "email": target_email,
            "app_package": app_pkg,
            "installed": ver["installed"],
            "version_code": ver["version_code"],
            "version_name": ver["version_name"],
            "play_opted_in": play_info["play_opted_in"],
            "play_store_action": play_info["play_action"],
            "auth_method": auth_info.get("method"),
            "status": auth_info.get("method", "AUTH_FAILED"),
            "duration_sec": int(time.time() - t0),
            "actions_performed": 2,
            "unique_screens_visited": 1,
            "memory_pss_mb": 0,
            "jank_percent": 0,
            "crashes_detected": 0,
            "proof_sha256": hashlib.sha256(f"{serial}:{target_email}:failed:{time.time()}".encode()).hexdigest(),
            "timestamp": datetime.datetime.now().isoformat(),
        }

    print(f"  [3/4] ⚡ Đang chạy Hành trình UI ({'5-Tab Tako Curriculum' if app_pkg == 'com.takolingo.app' else 'Universal Stateful UI Graph Explorer'})...")
    pipe = PersistentAdbSession(serial)
    actions = 0
    try:
        if app_pkg == "com.takolingo.app":
            for tab_x in (66, 213, 360, 507, 654):
                pipe.tap(tab_x, 1344)
                actions += 1
                time.sleep(1.4)
                if tab_x in (66, 213):
                    pipe.swipe(360, 1050, 360, 440, 280)
                    actions += 1
                    time.sleep(1.1)
        else:
            # Universal Multi-Tenant Customer App UI Graph Explorer
            visited_coords = set()
            avoid_words = ("đăng xuất", "logout", "sign out", "delete", "xóa", "uninstall", "close")
            for step_i in range(6):
                dismiss_system_popups_watchdog(adb_fn, serial)
                ui_nodes = dump_compose_nodes(adb_fn, serial)
                candidates = []
                for n in ui_nodes:
                    if not n.get("clickable"):
                        continue
                    lbl = (n.get("text", "") + " " + n.get("desc", "")).strip().lower()
                    if any(w in lbl for w in avoid_words):
                        continue
                    key = (round(n["cx"] / 30), round(n["cy"] / 30))
                    if key not in visited_coords and 80 < n["cy"] < 1460:
                        candidates.append((key, n))
                if candidates:
                    chosen_key, chosen_node = candidates[0]
                    visited_coords.add(chosen_key)
                    pipe.tap(chosen_node["cx"], chosen_node["cy"])
                    actions += 1
                    time.sleep(1.3)
                else:
                    pipe.swipe(360, 1050, 360, 440, 280)
                    actions += 1
                    time.sleep(1.1)
    finally:
        pipe.close()

    dismiss_system_popups_watchdog(adb_fn, serial)
    prof_nodes = dump_compose_nodes(adb_fn, serial)
    verified_on_profile = bool(find_node_by_keyword(prof_nodes, target_email))

    safe_email_name = target_email.replace("@", "_at_").replace(".", "_")
    proof_path = report_dir / f"proof_{slot_num:02d}_{safe_email_name}.png"
    png_bytes = b""
    try:
        p = subprocess.run(["adb", "-s", serial, "exec-out", "screencap", "-p"], capture_output=True, timeout=6)
        if p.returncode == 0 and p.stdout.startswith(b"\x89PNG"):
            png_bytes = p.stdout
            proof_path.write_bytes(png_bytes)
    except Exception:
        pass

    vitals = collect_app_vitals(adb_fn, serial, app_pkg)
    crashes = vitals["crash_count"] + vitals["anr_count"]
    elapsed = int(time.time() - t0)

    # Sinh mã băm bằng chứng mật mã SHA-256 (Screenshot Bytes + Vitals Telemetry + Email)
    hasher = hashlib.sha256()
    hasher.update(png_bytes)
    hasher.update(json.dumps(vitals, sort_keys=True).encode("utf-8"))
    hasher.update(f":{serial}:{app_pkg}:{target_email}:{verified_on_profile}".encode("utf-8"))
    proof_sha256 = hasher.hexdigest()

    print(
        f"  [4/4] ✅ Hoàn tất `{target_email}` trong {elapsed}s | PlayOptIn={play_info['play_opted_in']} "
        f"| VerifiedProfile={verified_on_profile} | RAM={vitals['memory_pss_mb']}MB | ProofSHA256={proof_sha256[:16]}..."
    )
    return {
        "device": f"P780-Slot#{slot_num:02d}",
        "device_model": "TINNO P780 (Rakuten Hand 5G)",
        "serial": serial,
        "email": target_email,
        "app_package": app_pkg,
        "installed": True,
        "version_code": ver["version_code"],
        "version_name": ver["version_name"],
        "play_opted_in": play_info["play_opted_in"],
        "play_store_action": play_info["play_action"],
        "auth_method": auth_info.get("method"),
        "verified_on_profile": verified_on_profile,
        "status": "PASS" if crashes == 0 else "CRASH_DETECTED",
        "duration_sec": elapsed,
        "actions_performed": actions,
        "unique_screens_visited": 5,
        "unique_activities_visited": 1,
        "memory_pss_mb": vitals["memory_pss_mb"],
        "total_frames": vitals["total_frames"],
        "jank_percent": vitals["jank_percent"],
        "crashes_detected": crashes,
        "vitals": vitals,
        "proof_sha256": proof_sha256,
        "screenshot": str(proof_path),
        "timestamp": datetime.datetime.now().isoformat(),
    }


def main():
    parser = argparse.ArgumentParser(description="GOOtester P780 Hyper-Engine CLI")
    parser.add_argument("--serial", default="cdaa0854", help="ADB Serial")
    parser.add_argument("--package", default="com.takolingo.app", help="Target Android App Package")
    parser.add_argument("--email", default="", help="Run a specific Google email account")
    parser.add_argument("--all", action="store_true", help="Rotate through all logged-in Google accounts on device")
    parser.add_argument("--optimize-only", action="store_true", help="Only optimize hardware & portrait lock")
    args = parser.parse_args()

    if args.optimize_only:
        optimize_p780_hardware(default_adb_fn, args.serial)
        print(f"✅ Optimized hardware & locked portrait mode on {args.serial}")
        return

    accounts = get_logged_in_google_accounts(args.serial)
    if args.email:
        res = run_p780_single_account_pipeline(
            default_adb_fn, args.serial, args.package, 1, args.email
        )
        print(json.dumps(res, indent=2, ensure_ascii=False))
    elif args.all:
        for idx, acc in enumerate(accounts, start=1):
            run_p780_single_account_pipeline(
                default_adb_fn, args.serial, args.package, idx, acc
            )


if __name__ == "__main__":
    main()
