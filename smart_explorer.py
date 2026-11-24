# -*- coding: utf-8 -*-
"""
smart_explorer.py — Stateful UI Graph Explorer (Khám phá Đồ thị Trạng thái Giao diện Thông minh)

Nâng cấp vượt trội so với click ngẫu nhiên (Monkey):
1. Stateful Graph Traversal (DFS/BFS):
   - Tính mã băm cấu trúc màn hình (`screen_hash` từ Activity hiện tại + danh sách `resource-id` / `class`).
   - Ghi nhớ những nút đã từng bấm ở từng màn hình (`visited_edges`) để **ưu tiên 100% bấm vào các tab/nút MỚI chưa từng khám phá**, tối đa hóa độ phủ màn hình (Activity & Screen Coverage).
2. Auto-Grant Android Runtime Permissions:
   - Tự động phát hiện hộp thoại cấp quyền của hệ thống (`com.android.permissioncontroller` / `com.google.android.permissioncontroller`) và bấm "While using the app" / "Allow" / "Cho phép".
3. Auto Google Sign-In / OAuth Account Picker:
   - Tự động phát hiện bảng chọn tài khoản Google (`com.google.android.gms` AccountPicker / CredentialManager) khi người dùng bấm "Sign in with Google" và tự chọn tài khoản Gmail đang đăng nhập trên máy.
4. Custom Scenario Steps (Kịch bản Tuỳ chỉnh):
   - Hỗ trợ chạy chuỗi bước định sẵn trong `config.json` (`tap_text`, `input_text`, `wait`, `swipe`) trước khi chuyển sang chế độ tự khám phá đồ thị UI.
"""
import hashlib
import random
import re
import time


PERMISSION_PACKAGES = {
    "com.android.permissioncontroller",
    "com.google.android.permissioncontroller",
    "com.android.packageinstaller",
}

PERMISSION_ALLOW_KEYWORDS = [
    "while using the app",
    "only this time",
    "allow",
    "cho phép",
    "khi dùng ứng dụng",
    "chỉ lần này",
]

GMS_ACCOUNT_PICKER_KEYWORDS = [
    "@gmail.com",
    "continue as",
    "tiếp tục dưới tên",
]


def get_top_activity_name(adb_fn, serial: str) -> str:
    _, out, _ = adb_fn(serial, "shell", "dumpsys", "activity", "activities")
    for line in out.splitlines():
        if "topResumedActivity" in line or "mResumedActivity" in line:
            m = re.search(r"([a-zA-Z0-9_.]+/[a-zA-Z0-9_.$]+)", line)
            if m:
                return m.group(1)
    return "unknown_activity"


def compute_screen_hash(activity_name: str, nodes: list) -> str:
    sig_parts = [activity_name]
    for n in nodes[:40]:
        if n.get("clickable") or n.get("scrollable"):
            sig_parts.append(f"{n.get('cls','')}:{n.get('res_id','')}:{n.get('text','')[:16]}")
    raw = "|".join(sig_parts)
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()[:12]


def compute_node_signature(node: dict) -> str:
    label = node.get("res_id") or node.get("text") or node.get("desc") or f"{node.get('cx')},{node.get('cy')}"
    return f"{node.get('cls','')}:{label[:40]}"


def handle_system_dialogs(adb_fn, serial: str, nodes: list) -> bool:
    """
    Tự động xử lý:
      1) Hộp thoại xin quyền Android Runtime Permission (Location, Notification, Camera, Storage...)
      2) Bảng chọn tài khoản Google Sign-In (OAuth One-Tap / Account Picker của `com.google.android.gms`)
    """
    # 1. Runtime Permission Controller
    for n in nodes:
        if n.get("pkg") in PERMISSION_PACKAGES and n.get("clickable"):
            label = (n.get("text", "") + " " + n.get("desc", "") + " " + n.get("res_id", "")).lower()
            if any(kw in label for kw in PERMISSION_ALLOW_KEYWORDS) or "permission_allow" in label:
                print(f"    [Auto-Permission] Tự động cấp quyền hệ thống: `{n.get('text') or n.get('res_id')}`")
                adb_fn(serial, "shell", "input", "tap", str(n["cx"]), str(n["cy"]))
                time.sleep(1.5)
                return True

    # 2. Google Sign-In Account Picker (`com.google.android.gms`)
    gms_nodes = [n for n in nodes if n.get("pkg") == "com.google.android.gms"]
    if gms_nodes:
        for n in gms_nodes:
            label = (n.get("text", "") + " " + n.get("desc", "")).lower()
            if any(kw in label for kw in GMS_ACCOUNT_PICKER_KEYWORDS):
                print(f"    [Google Sign-In] Tự động chọn tài khoản Google OAuth: `{n.get('text') or n.get('desc')}`")
                adb_fn(serial, "shell", "input", "tap", str(n["cx"]), str(n["cy"]))
                time.sleep(3.0)
                return True
    return False


def run_custom_scenarios(adb_fn, dump_ui_fn, serial: str, scenarios: list, screen_w: int = 1080, screen_h: int = 2400) -> int:
    """Chạy kịch bản bước cố định hoặc kịch bản đã quay từ `record_flow.py` (Touch-to-Record)."""
    executed = 0
    for step in scenarios:
        act = step.get("action", "")
        wait_after = float(step.get("wait_after", 2.0))
        if act == "tap_text":
            target_kw = step.get("text", "").lower()
            target_res = step.get("resource_id", "")
            nodes = dump_ui_fn(serial)
            matched = False
            for n in nodes:
                label = (n.get("text", "") + " " + n.get("desc", "")).lower()
                if (target_kw and target_kw in label) or (target_res and n.get("res_id") == target_res):
                    print(f"    [Recorded-Flow] Tap `{step.get('text') or target_res}` tại ({n['cx']}, {n['cy']})")
                    adb_fn(serial, "shell", "input", "tap", str(n["cx"]), str(n["cy"]))
                    executed += 1
                    matched = True
                    time.sleep(wait_after)
                    break
            if not matched and "x_ratio" in step and "y_ratio" in step:
                tx = int(float(step["x_ratio"]) * screen_w)
                ty = int(float(step["y_ratio"]) * screen_h)
                print(f"    [Recorded-Flow] Fallback Tap tỷ lệ màn hình tại ({tx}, {ty})")
                adb_fn(serial, "shell", "input", "tap", str(tx), str(ty))
                executed += 1
                time.sleep(wait_after)
        elif act == "tap_ratio":
            tx = int(float(step.get("x_ratio", 0.5)) * screen_w)
            ty = int(float(step.get("y_ratio", 0.5)) * screen_h)
            print(f"    [Recorded-Flow] Tap tỷ lệ màn hình tại ({tx}, {ty})")
            adb_fn(serial, "shell", "input", "tap", str(tx), str(ty))
            executed += 1
            time.sleep(wait_after)
        elif act == "swipe_ratio":
            x1 = int(float(step.get("x1_ratio", 0.5)) * screen_w)
            y1 = int(float(step.get("y1_ratio", 0.7)) * screen_h)
            x2 = int(float(step.get("x2_ratio", 0.5)) * screen_w)
            y2 = int(float(step.get("y2_ratio", 0.3)) * screen_h)
            print(f"    [Recorded-Flow] Swipe từ ({x1}, {y1}) -> ({x2}, {y2})")
            adb_fn(serial, "shell", "input", "swipe", str(x1), str(y1), str(x2), str(y2), "450")
            executed += 1
            time.sleep(wait_after)
        elif act == "input_text":
            val = step.get("value", "").replace(" ", "%s")
            if val:
                print(f"    [Recorded-Flow] Nhập văn bản `{step.get('value')}`")
                adb_fn(serial, "shell", "input", "text", val)
                adb_fn(serial, "shell", "input", "keyevent", "4")
                executed += 1
                time.sleep(wait_after)
        elif act == "wait":
            time.sleep(float(step.get("seconds", 2.0)))
    return executed


class StatefulGraphExplorer:
    """Bộ khám phá giao diện theo đồ thị trạng thái, ưu tiên các nút/màn hình chưa từng đi qua."""

    def __init__(self, app_pkg: str, avoid_keywords: list):
        self.app_pkg = app_pkg
        self.avoid_kw = [k.lower() for k in avoid_keywords]
        self.visited_screens = set()
        self.visited_Activities = set()
        self.clicked_edges = {}  # screen_hash -> set(node_sig)
        self.stuck_counter = 0
        self.last_screen_hash = None

    def pick_next_action(self, activity_name: str, app_nodes: list, screen_w: int, screen_h: int) -> dict:
        if activity_name and self.app_pkg in activity_name:
            self.visited_Activities.add(activity_name)

        screen_hash = compute_screen_hash(activity_name, app_nodes)
        self.visited_screens.add(screen_hash)
        if screen_hash == self.last_screen_hash:
            self.stuck_counter += 1
        else:
            self.stuck_counter = 0
        self.last_screen_hash = screen_hash

        if screen_hash not in self.clicked_edges:
            self.clicked_edges[screen_hash] = set()

        # Nếu kẹt ở cùng 1 màn hình quá 3 bước, ưu tiên cuộn hoặc bấm Back
        if self.stuck_counter >= 3:
            self.stuck_counter = 0
            if random.random() < 0.6:
                return {"type": "scroll_down"}
            return {"type": "back"}

        # Lọc các nút an toàn trong app
        safe_nodes = []
        for n in app_nodes:
            if not n.get("clickable"):
                continue
            if n["cy"] < int(screen_h * 0.06) or n["w"] < 24 or n["h"] < 24:
                continue
            combined = f"{n.get('text','')} {n.get('desc','')} {n.get('res_id','')}".lower()
            if any(bad in combined for bad in self.avoid_kw):
                continue
            safe_nodes.append(n)

        # Chia thành nhóm nút CHƯA BẤM ở màn hình này và nhóm ĐÃ BẤM
        unvisited = []
        visited = []
        for n in safe_nodes:
            sig = compute_node_signature(n)
            if sig not in self.clicked_edges[screen_hash]:
                unvisited.append((n, sig))
            else:
                visited.append((n, sig))

        # Ưu tiên số 1: Các nút/tab mới chưa từng bấm trên màn hình hiện tại
        if unvisited:
            # Ưu tiên nút có chữ hoặc content-desc rõ ràng trước
            unvisited.sort(key=lambda pair: 0 if (pair[0].get("text") or pair[0].get("desc")) else 1)
            chosen, sig = unvisited[0]
            self.clicked_edges[screen_hash].add(sig)
            return {"type": "tap", "node": chosen, "novel": True}

        # Nếu đã bấm hết các nút trên màn hình hiện tại: cuộn xuống để lộ thêm phần tử mới hoặc chọn nút ngẫu nhiên
        roll = random.random()
        if roll < 0.50:
            return {"type": "scroll_down"}
        if visited and roll < 0.85:
            chosen, _ = random.choice(visited)
            return {"type": "tap", "node": chosen, "novel": False}
        return {"type": "back"}
