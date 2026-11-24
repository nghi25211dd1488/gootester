#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
record_flow.py — "Chạm Để Học" (Touch-to-Record Interactive Flow Recorder).

Cách thiết lập thao tác kiểm thử TIỆN NHẤT (Không cần viết code, không cần mò tọa độ):
1. Bạn chạy `./record_flow.py --package com.ten_app_cua_ban`
2. Tool sẽ mở App trên chiếc điện thoại Android của bạn (hoặc máy ảo) và quét cây giao diện (`uiautomator dump`).
3. Bạn chỉ cần **cầm điện thoại bấm trực tiếp trên màn hình như người dùng thật trong 30 giây**
   (hoặc chọn từ menu trực quan hiện trên Terminal).
4. Mỗi lần bạn chạm vào nút nào trên màn hình, hệ thống tự động bắt toạ độ cảm ứng từ nhân Linux
   (`getevent -lt`), đối chiếu với cây XML giao diện để tìm đúng tên nút (`resource-id`, `text`,
   `content-desc`, hoặc tỷ lệ `%x, %y` tương đối theo màn hình để chạy khớp trên mọi độ phân giải!).
5. Khi bạn bấm `Ctrl+C` để kết thúc quay, toàn bộ chuỗi thao tác của bạn được lưu tự động vào
   `recorded_flow.json` và gắn thẳng vào `config.json` để 12 Tester tự động lặp lại y hệt mỗi ngày!
"""
import argparse
import json
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
CONFIG_PATH = BASE_DIR / "config.json"
RECORDED_FLOW_PATH = BASE_DIR / "recorded_flow.json"
ADB = "/opt/homebrew/bin/adb"


def adb_cmd(serial, *args, timeout=20):
    cmd = [ADB] + (["-s", serial] if serial else []) + list(args)
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    return p.returncode, p.stdout.strip(), p.stderr.strip()


def pick_device(preferred=None):
    if preferred:
        return preferred
    _, out, _ = adb_cmd(None, "devices")
    for line in out.splitlines()[1:]:
        if "\tdevice" in line:
            return line.split("\t")[0]
    return None


def get_screen_size(serial):
    _, out, _ = adb_cmd(serial, "shell", "wm", "size")
    m = re.search(r"(\d+)x(\d+)", out)
    return (int(m.group(1)), int(m.group(2))) if m else (1080, 2400)


def dump_clickable_elements(serial):
    adb_cmd(serial, "shell", "uiautomator", "dump", "/sdcard/rec_dump.xml", timeout=15)
    rc, xml_text, _ = adb_cmd(serial, "shell", "cat", "/sdcard/rec_dump.xml", timeout=15)
    if rc != 0 or "<hierarchy" not in xml_text:
        return []
    xml_clean = xml_text[xml_text.find("<hierarchy") :]
    try:
        root = ET.fromstring(xml_clean)
    except Exception:
        return []

    items = []
    for elem in root.iter("node"):
        b = elem.attrib.get("bounds", "")
        m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", b)
        if not m:
            continue
        x1, y1, x2, y2 = map(int, m.groups())
        if x2 <= x1 or y2 <= y1:
            continue
        text = (elem.attrib.get("text") or "").strip()
        desc = (elem.attrib.get("content-desc") or "").strip()
        res_id = (elem.attrib.get("resource-id") or "").strip()
        clickable = elem.attrib.get("clickable") == "true"
        cls = (elem.attrib.get("class") or "").strip()
        if clickable or "EditText" in cls or text or desc:
            items.append({
                "text": text,
                "desc": desc,
                "res_id": res_id,
                "cls": cls,
                "clickable": clickable,
                "x1": x1, "y1": y1, "x2": x2, "y2": y2,
                "cx": (x1 + x2) // 2,
                "cy": (y1 + y2) // 2,
                "area": (x2 - x1) * (y2 - y1),
            })
    return items


def find_element_at_xy(elements, x, y):
    """Tìm phần tử UI nhỏ nhất (chính xác nhất) chứa điểm chạm (x, y)."""
    matches = [
        el for el in elements
        if el["x1"] <= x <= el["x2"] and el["y1"] <= y <= el["y2"]
    ]
    if not matches:
        return None
    # Ưu tiên phần tử có text/desc/res_id và có diện tích nhỏ nhất (nút cụ thể thay vì layout cha)
    matches.sort(key=lambda el: (0 if (el["text"] or el["desc"] or el["res_id"]) else 1, el["area"]))
    return matches[0]


def get_touch_max_xy(serial):
    """Đọc giới hạn ABS_MT_POSITION_X / Y của màn hình cảm ứng từ `getevent -p`."""
    _, out, _ = adb_cmd(serial, "shell", "getevent", "-p")
    max_x, max_y = None, None
    for line in out.splitlines():
        if "0035" in line or "ABS_MT_POSITION_X" in line:
            m = re.search(r"max\s+(\d+)", line)
            if m:
                max_x = int(m.group(1))
        elif "0036" in line or "ABS_MT_POSITION_Y" in line:
            m = re.search(r"max\s+(\d+)", line)
            if m:
                max_y = int(m.group(1))
    return max_x, max_y


def record_live_touches(serial, app_pkg):
    screen_w, screen_h = get_screen_size(serial)
    max_x, max_y = get_touch_max_xy(serial)
    max_x = max_x or screen_w
    max_y = max_y or screen_h

    print("======================================================================")
    print(f"  🎥 BẮT ĐẦU GHI HÌNH THAO TÁC TRỰC TIẾP TRÊN `{serial}`")
    print(f"  Độ phân giải: {screen_w}x{screen_h} | Cảm ứng Max: {max_x}x{max_y}")
    print("======================================================================")
    print("  👉 Hãy chạm/vuốt trực tiếp trên màn hình điện thoại (hoặc máy ảo).")
    print("  👉 Mỗi cú chạm của bạn sẽ được tự động dịch thành tên nút (Text / ID).")
    print("  👉 Nhấn [Ctrl + C] khi bạn thao tác xong để lưu kịch bản!\n")

    adb_cmd(serial, "shell", "monkey", "-p", app_pkg, "-c", "android.intent.category.LAUNCHER", "1")
    time.sleep(2.5)
    current_ui = dump_clickable_elements(serial)

    proc = subprocess.Popen(
        [ADB, "-s", serial, "shell", "getevent", "-lt"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )

    recorded_steps = []
    cur_x, cur_y = None, None
    start_x, start_y = None, None
    touch_down_ts = None
    last_action_ts = time.time()

    try:
        for line in proc.stdout:
            if "ABS_MT_POSITION_X" in line:
                m = re.search(r"([0-9a-fA-F]{8})\s*$", line.strip())
                if m:
                    raw_x = int(m.group(1), 16)
                    cur_x = int(raw_x * screen_w / max_x)
                    if start_x is None:
                        start_x = cur_x
                        touch_down_ts = time.time()
            elif "ABS_MT_POSITION_Y" in line:
                m = re.search(r"([0-9a-fA-F]{8})\s*$", line.strip())
                if m:
                    raw_y = int(m.group(1), 16)
                    cur_y = int(raw_y * screen_h / max_y)
                    if start_y is None:
                        start_y = cur_y
            elif ("BTN_TOUCH" in line and "UP" in line) or ("ABS_MT_TRACKING_ID" in line and "ffffffff" in line.lower()):
                if start_x is not None and start_y is not None and cur_x is not None and cur_y is not None:
                    dx = abs(cur_x - start_x)
                    dy = abs(cur_y - start_y)
                    wait_before = round(min(10.0, max(1.0, time.time() - last_action_ts)), 1)

                    if dx < 45 and dy < 45:
                        # Đây là 1 cú Tap! Tra cứu phần tử UI tại (start_x, start_y)
                        el = find_element_at_xy(current_ui, start_x, start_y)
                        label = ""
                        if el:
                            label = el["text"] or el["desc"] or (el["res_id"].split("/")[-1] if el["res_id"] else "")
                        step = {
                            "action": "tap_text" if (el and (el["text"] or el["desc"])) else "tap_ratio",
                            "text": (el["text"] or el["desc"]) if el else "",
                            "resource_id": el["res_id"] if el else "",
                            "x_ratio": round(start_x / screen_w, 4),
                            "y_ratio": round(start_y / screen_h, 4),
                            "wait_after": wait_before,
                        }
                        recorded_steps.append(step)
                        print(
                            f"  ✅ [Bước #{len(recorded_steps)}] TAP tại ({start_x}, {start_y}) -> Nút: `{label or 'Toạ độ tương đối'}`"
                        )
                    else:
                        # Đây là 1 cú Vuốt (Swipe)!
                        step = {
                            "action": "swipe_ratio",
                            "x1_ratio": round(start_x / screen_w, 4),
                            "y1_ratio": round(start_y / screen_h, 4),
                            "x2_ratio": round(cur_x / screen_w, 4),
                            "y2_ratio": round(cur_y / screen_h, 4),
                            "wait_after": wait_before,
                        }
                        recorded_steps.append(step)
                        print(
                            f"  ✅ [Bước #{len(recorded_steps)}] SWIPE từ ({start_x}, {start_y}) -> ({cur_x}, {cur_y})"
                        )

                    last_action_ts = time.time()
                    start_x = start_y = cur_x = cur_y = None
                    # Cập nhật lại cây giao diện của màn hình mới sau 1.2s
                    time.sleep(1.2)
                    current_ui = dump_clickable_elements(serial)
    except KeyboardInterrupt:
        proc.terminate()

    if recorded_steps:
        RECORDED_FLOW_PATH.write_text(json.dumps(recorded_steps, indent=2, ensure_ascii=False), encoding="utf-8")
        cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        cfg["app_package"] = app_pkg
        cfg["custom_scenarios"] = recorded_steps
        CONFIG_PATH.write_text(json.dumps(cfg, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"\n======================================================================")
        print(f"🎉 Đã lưu {len(recorded_steps)} bước thao tác vào `{RECORDED_FLOW_PATH}`")
        print(f"   và tự động gắn vào `config.json`! Từ giờ 12 Tester sẽ tự chạy đúng luồng này mỗi ngày.")
        print(f"======================================================================")
    else:
        print("\n[!] Chưa ghi nhận được thao tác chạm nào.")


def main():
    ap = argparse.ArgumentParser(description="Chạm Để Học (Touch-to-Record Flow Recorder)")
    ap.add_argument("--package", help="Tên package app cần quay thao tác")
    ap.add_argument("--serial", help="Serial thiết bị Android (tùy chọn)")
    args = ap.parse_args()

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    app_pkg = args.package or cfg.get("app_package", "com.example.yourapp")
    serial = pick_device(args.serial)
    if not serial:
        print("❌ Không tìm thấy thiết bị Android nào qua ADB.")
        sys.exit(1)

    record_live_touches(serial, app_pkg)


if __name__ == "__main__":
    main()
