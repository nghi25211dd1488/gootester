# -*- coding: utf-8 -*-
"""
vitals_collector.py — Thu thập Chỉ số Android Vitals (RAM PSS, Frame Jank %, Crash/ANR)
và Tự động Kiểm tra / Bấm Nút Cập Nhật (Auto-Update / Auto-Install) trên Google Play Store.
"""
import re
import time


def get_app_version_info(adb_fn, serial: str, app_pkg: str) -> dict:
    """Lấy versionCode và versionName hiện tại của app trên thiết bị."""
    rc, out, _ = adb_fn(serial, "shell", "dumpsys", "package", app_pkg)
    if rc != 0 or not out or f"Package [{app_pkg}]" not in out:
        return {"installed": False, "version_code": None, "version_name": None}

    vc_match = re.search(r"versionCode=(\d+)", out)
    vn_match = re.search(r"versionName=([^\s]+)", out)
    return {
        "installed": True,
        "version_code": int(vc_match.group(1)) if vc_match else 0,
        "version_name": vn_match.group(1) if vn_match else "unknown",
    }


def sync_and_auto_update_from_play_store(adb_fn, dump_ui_fn, serial: str, app_pkg: str) -> dict:
    """
    Mở trang chi tiết ứng dụng trên Google Play Store (`market://details?id=<app_pkg>`).
    Nếu phát hiện nút "Update" / "Cập nhật" hoặc "Install" / "Cài đặt", tự động bấm để nâng cấp
    lên bản release mới nhất trên nhánh Closed Testing.
    """
    adb_fn(
        serial, "shell", "am", "start",
        "-a", "android.intent.action.VIEW",
        "-d", f"market://details?id={app_pkg}",
        "com.android.vending"
    )
    time.sleep(4.5)

    nodes = dump_ui_fn(serial)
    update_keywords = {"update", "cập nhật", "install", "cài đặt"}
    action_taken = "NONE"

    for n in nodes:
        if n.get("pkg") != "com.android.vending":
            continue
        label = (n.get("text", "") + " " + n.get("desc", "")).strip().lower()
        if label in update_keywords or any(
            label == kw or label.startswith(kw + " ") for kw in update_keywords
        ):
            # Tránh bấm nhầm nút Uninstall / Gỡ cài đặt
            if "uninstall" in label or "gỡ" in label or "cancel" in label or "hủy" in label:
                continue
            print(f"    [Play Store] Phát hiện nút `{n.get('text') or n.get('desc')}` -> Tự động bấm cập nhật/cài đặt!")
            adb_fn(serial, "shell", "input", "tap", str(n["cx"]), str(n["cy"]))
            action_taken = "TRIGGERED_UPDATE_OR_INSTALL"
            # Chờ tải và cài đặt (tối đa 35s)
            for _ in range(7):
                time.sleep(5)
                ver = get_app_version_info(adb_fn, serial, app_pkg)
                if ver["installed"]:
                    break
            break

    ver_after = get_app_version_info(adb_fn, serial, app_pkg)
    return {
        "play_store_action": action_taken,
        "installed": ver_after["installed"],
        "version_code": ver_after["version_code"],
        "version_name": ver_after["version_name"],
    }


def collect_app_vitals(adb_fn, serial: str, app_pkg: str) -> dict:
    """
    Thu thập chỉ số hiệu năng Android Vitals của ứng dụng sau phiên kiểm thử:
      - RAM sử dụng (Total PSS tính bằng MB từ `dumpsys meminfo`)
      - Độ mượt khung hình (Total Frames & Janky Frames % từ `dumpsys gfxinfo`)
      - Danh sách lỗi Crash (`FATAL EXCEPTION` / `SIGSEGV`) và `ANR` từ `logcat`
    """
    # 1. Memory PSS (MB)
    pss_mb = 0.0
    rc, mem_out, _ = adb_fn(serial, "shell", "dumpsys", "meminfo", app_pkg)
    if rc == 0 and mem_out:
        m = re.search(r"TOTAL\s+PSS:\s+(\d+)", mem_out) or re.search(r"TOTAL\s+(\d+)", mem_out)
        if m:
            pss_mb = round(int(m.group(1)) / 1024.0, 2)

    # 2. GFX Frame Jank
    total_frames = 0
    janky_frames = 0
    jank_percent = 0.0
    rc, gfx_out, _ = adb_fn(serial, "shell", "dumpsys", "gfxinfo", app_pkg)
    if rc == 0 and gfx_out:
        tf = re.search(r"Total frames rendered:\s+(\d+)", gfx_out)
        jf = re.search(r"Janky frames:\s+(\d+)\s+\(([\d.]+)%\)", gfx_out)
        if tf:
            total_frames = int(tf.group(1))
        if jf:
            janky_frames = int(jf.group(1))
            jank_percent = float(jf.group(2))

    # 3. Crash & ANR Logcat Analysis
    crashes = []
    anrs = []
    rc, log_out, _ = adb_fn(serial, "logcat", "-d", "-t", "800")
    if rc == 0 and log_out:
        lines = log_out.splitlines()
        for idx, line in enumerate(lines):
            if "FATAL EXCEPTION" in line:
                snippet = "\n".join(lines[idx : min(idx + 12, len(lines))])
                if app_pkg in snippet:
                    crashes.append(snippet[:500])
            elif f"ANR in {app_pkg}" in line:
                anrs.append(line.strip())

    return {
        "memory_pss_mb": pss_mb,
        "total_frames": total_frames,
        "janky_frames": janky_frames,
        "jank_percent": jank_percent,
        "crash_count": len(crashes),
        "anr_count": len(anrs),
        "crash_samples": crashes[:3],
        "anr_samples": anrs[:3],
    }
