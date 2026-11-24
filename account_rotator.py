# -*- coding: utf-8 -*-
"""
account_rotator.py — Bộ Tự động Xoay vòng Đăng nhập 12 Tài khoản Email / Google OAuth
trên cùng 1 Thiết bị Android (Hỗ trợ Jetpack Compose & Tako JLPT `com.takolingo.app`).

Quy trình tự động cho từng tài khoản `target_email` (1..12):
  1. Đánh thức màn hình (`KEYCODE_WAKEUP` + `svc power stayon true`).
  2. Kiểm tra trạng thái hiện tại trong App:
     - Nếu đang ở màn hình Onboarding (`Để sau, vào Hôm nay`), tự bấm bỏ qua để vào trang chính.
     - Vào tab `Cá nhân`: nếu đã đăng nhập đúng `target_email` thì giữ nguyên; nếu đang là tài khoản khác
       thì bấm `Đăng xuất` để về màn hình `Chào mừng trở lại`.
  3. Tại màn hình `Chào mừng trở lại`:
     - Nếu tài khoản dùng Google OAuth (`Tiếp tục với Google`):
       a) Bấm nút `Tiếp tục với Google` (tự cuộn xuống nếu nút bị che).
       b) Khi bảng `Chọn tài khoản` của Google Play Services (`com.google.android.gms`) hiện lên,
          tự tìm đúng dòng `target_email` (tự cuộn danh sách nếu có >7 tài khoản) và bấm chọn.
       c) Nếu Google hỏi xác nhận lần đầu (`Đồng ý và chia sẻ` / `Agree and share` / `Continue`), tự bấm đồng ý!
     - Nếu hệ thống báo `"Email này đã có tài khoản Tako tạo bằng mật khẩu"` (hoặc tài khoản có khai báo
       mật khẩu riêng trong cấu hình):
       a) Tự động chuyển sang điền ô `Email` (`ban@example.com`) + ô `Mật khẩu` (`Mật khẩu của bạn`)
       b) Bấm `Đăng nhập`.
  4. Sau khi đăng nhập thành công:
     - Nếu gặp màn hình khảo sát lần đầu (`Bạn đã học tiếng Nhật chưa?`), tự bấm `Để sau, vào Hôm nay`
       (hoặc `Mới bắt đầu`) để vào giao diện chính.
"""
import re
import time
import xml.etree.ElementTree as ET


def wake_device(adb_fn, serial: str):
    adb_fn(
        serial,
        "shell",
        "input keyevent 224; wm dismiss-keyguard; svc power stayon true; cmd window set-fix-to-user-rotation enabled; cmd window set-user-rotation lock 0",
    )


def get_device_google_accounts(adb_fn, serial: str) -> list:
    """Lấy danh sách toàn bộ tài khoản Google (`com.google`) đang đăng nhập trên điện thoại."""
    rc, out, _ = adb_fn(serial, "shell", "dumpsys", "account")
    if rc != 0 or not out:
        return []
    emails = []
    for m in re.finditer(r"Account \{name=([^,]+), type=com\.google\}", out):
        email = m.group(1).strip()
        if email not in emails:
            emails.append(email)
    return emails


def dump_compose_nodes(adb_fn, serial: str) -> list:
    """
    Phân tích cây UI tốc độ cao (Fast Compressed Dump) hỗ trợ Jetpack Compose:
    Sử dụng `uiautomator dump --compressed` để giảm 60% dung lượng XML và tăng gấp đôi tốc độ phản hồi.
    Tự động gộp `text` và `content-desc` của các thẻ con vào thẻ cha `clickable="true"`.
    """
    adb_fn(serial, "shell", "uiautomator", "dump", "--compressed", "/sdcard/rot_dump.xml", timeout=10)
    rc, xml_text, _ = adb_fn(serial, "shell", "cat", "/sdcard/rot_dump.xml", timeout=10)
    if rc != 0 or "<hierarchy" not in xml_text:
        return []
    xml_clean = xml_text[xml_text.find("<hierarchy") :]
    try:
        root = ET.fromstring(xml_clean)
    except Exception:
        return []

    nodes = []
    for elem in root.iter("node"):
        b = elem.attrib.get("bounds", "")
        m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", b)
        if not m:
            continue
        x1, y1, x2, y2 = map(int, m.groups())
        if x2 <= x1 or y2 <= y1:
            continue

        own_text = (elem.attrib.get("text") or "").strip()
        own_desc = (elem.attrib.get("content-desc") or "").strip()
        child_texts = [
            (c.attrib.get("text") or "").strip()
            for c in elem.iter()
            if (c.attrib.get("text") or "").strip()
        ]
        child_descs = [
            (c.attrib.get("content-desc") or "").strip()
            for c in elem.iter()
            if (c.attrib.get("content-desc") or "").strip()
        ]

        merged_text = own_text or " · ".join(dict.fromkeys(child_texts))
        merged_desc = own_desc or " · ".join(dict.fromkeys(child_descs))

        nodes.append({
            "text": merged_text,
            "own_text": own_text,
            "all_texts": child_texts,
            "desc": merged_desc,
            "res_id": (elem.attrib.get("resource-id") or "").strip(),
            "cls": (elem.attrib.get("class") or "").strip(),
            "pkg": (elem.attrib.get("package") or "").strip(),
            "clickable": elem.attrib.get("clickable") == "true",
            "scrollable": elem.attrib.get("scrollable") == "true",
            "cx": (x1 + x2) // 2,
            "cy": (y1 + y2) // 2,
            "w": x2 - x1,
            "h": y2 - y1,
            "x1": x1, "y1": y1, "x2": x2, "y2": y2,
        })
    return nodes


def find_node_by_keyword(nodes: list, keyword: str, require_clickable: bool = False):
    kw = keyword.lower()
    candidates = []
    for n in nodes:
        if require_clickable and not n["clickable"]:
            continue
        haystack = f"{n['text']} {n['desc']} {n['res_id']}".lower()
        if kw in haystack:
            candidates.append(n)
    if not candidates:
        return None
    # Ưu tiên nút có diện tích vừa phải (tránh khung màn hình bao ngoài)
    candidates.sort(key=lambda item: (0 if item["clickable"] else 1, item["w"] * item["h"]))
    return candidates[0]


def handle_onboarding_if_present(adb_fn, serial: str, nodes: list) -> bool:
    """Nếu đang ở màn hình khảo sát sau đăng nhập (`Để sau, vào Hôm nay`), bấm bỏ qua để vào trang chính."""
    skip_node = find_node_by_keyword(nodes, "Để sau, vào Hôm nay", require_clickable=True)
    if not skip_node:
        skip_node = find_node_by_keyword(nodes, "Để sau", require_clickable=True)
    if skip_node:
        print(f"    [Onboarding] Bấm `{skip_node['text']}` tại ({skip_node['cx']}, {skip_node['cy']})")
        adb_fn(serial, "shell", "input", "tap", str(skip_node["cx"]), str(skip_node["cy"]))
        time.sleep(2.5)
        return True
    return False


def ensure_logged_out_or_match(adb_fn, serial: str, app_pkg: str, target_email: str) -> str:
    """
    Kiểm tra xem App đang ở màn hình nào:
      - Trả về `'ALREADY_LOGGED_IN'` nếu đang đăng nhập đúng `target_email`.
      - Trả về `'AT_LOGIN_SCREEN'` nếu đã ở màn hình `Chào mừng trở lại` / `Tiếp tục với Google`.
    """
    wake_device(adb_fn, serial)
    nodes = dump_compose_nodes(adb_fn, serial)

    # Nếu đang mở bảng chọn tài khoản Google của phiên trước, bấm Back để đóng
    if any(n["pkg"] == "com.google.android.gms" for n in nodes):
        adb_fn(serial, "shell", "input", "keyevent", "4")
        time.sleep(1.5)
        nodes = dump_compose_nodes(adb_fn, serial)

    if handle_onboarding_if_present(adb_fn, serial, nodes):
        nodes = dump_compose_nodes(adb_fn, serial)

    # Kiểm tra xem đã ở màn hình Login chưa
    if find_node_by_keyword(nodes, "Tiếp tục với Google") or find_node_by_keyword(nodes, "Chào mừng trở lại"):
        return "AT_LOGIN_SCREEN"

    # Nếu đang ở bên trong App, chuyển sang tab `Cá nhân`
    profile_tab = find_node_by_keyword(nodes, "Cá nhân", require_clickable=True)
    if not profile_tab:
        # Có thể đang ở trong màn hình bài học con, bấm nút Quay lại / Back
        back_btn = find_node_by_keyword(nodes, "Quay lại", require_clickable=True)
        if back_btn:
            adb_fn(serial, "shell", "input", "tap", str(back_btn["cx"]), str(back_btn["cy"]))
        else:
            adb_fn(serial, "shell", "input", "keyevent", "4")
        time.sleep(1.8)
        nodes = dump_compose_nodes(adb_fn, serial)
        profile_tab = find_node_by_keyword(nodes, "Cá nhân", require_clickable=True)

    if profile_tab:
        adb_fn(serial, "shell", "input", "tap", str(profile_tab["cx"]), str(profile_tab["cy"]))
        time.sleep(2.0)
        nodes = dump_compose_nodes(adb_fn, serial)

        # Kiểm tra xem email đang đăng nhập có trùng với target_email không
        if find_node_by_keyword(nodes, target_email):
            print(f"    [Auth] Đã đăng nhập sẵn đúng tài khoản `{target_email}`!")
            return "ALREADY_LOGGED_IN"

        logout_btn = find_node_by_keyword(nodes, "Đăng xuất", require_clickable=True)
        if logout_btn:
            print(f"    [Auth] Bấm `Đăng xuất` tài khoản cũ tại ({logout_btn['cx']}, {logout_btn['cy']})...")
            adb_fn(serial, "shell", "input", "tap", str(logout_btn["cx"]), str(logout_btn["cy"]))
            time.sleep(2.5)
            return "AT_LOGIN_SCREEN"

    return "AT_LOGIN_SCREEN"


def login_with_email_password(adb_fn, serial: str, target_email: str, password: str) -> bool:
    """Đăng nhập bằng ô Email + Mật khẩu trên màn hình `Chào mừng trở lại`."""
    if not password:
        return False
    nodes = dump_compose_nodes(adb_fn, serial)
    email_box = find_node_by_keyword(nodes, "ban@example.com", require_clickable=True)
    pass_box = find_node_by_keyword(nodes, "Mật khẩu của bạn", require_clickable=True)
    if not email_box or not pass_box:
        return False

    print(f"    [Auth-Password] Điền Email `{target_email}` và mật khẩu...")
    adb_fn(serial, "shell", "input", "tap", str(email_box["cx"]), str(email_box["cy"]))
    time.sleep(0.6)
    adb_fn(serial, "shell", "input", "text", target_email)
    time.sleep(0.6)

    adb_fn(serial, "shell", "input", "tap", str(pass_box["cx"]), str(pass_box["cy"]))
    time.sleep(0.6)
    adb_fn(serial, "shell", "input", "text", password)
    time.sleep(0.6)
    adb_fn(serial, "shell", "input", "keyevent", "4")
    time.sleep(1.0)

    nodes = dump_compose_nodes(adb_fn, serial)
    # Tìm nút Đăng nhập (nằm ở nửa dưới màn hình, cy > 800)
    login_btns = [
        n for n in nodes
        if n["clickable"] and "đăng nhập" in n["text"].lower() and n["cy"] > 700
    ]
    if login_btns:
        btn = login_btns[0]
        adb_fn(serial, "shell", "input", "tap", str(btn["cx"]), str(btn["cy"]))
        time.sleep(4.0)
        return True
    return False


def login_account_on_app(adb_fn, serial: str, app_pkg: str, target_email: str, password: str = "") -> dict:
    """
    Thực hiện quy trình đăng nhập hoàn chỉnh cho `target_email`:
      1. Đảm bảo đã đăng xuất tài khoản cũ (nếu khác `target_email`).
      2. Ưu tiên đăng nhập nhanh qua `Tiếp tục với Google` (Google OAuth Account Picker).
      3. Nếu App yêu cầu mật khẩu cho email đó (`Email này đã có tài khoản Tako tạo bằng mật khẩu`),
         tự động dùng `password` (nếu có) hoặc báo trạng thái `PASSWORD_REQUIRED`.
    """
    state = ensure_logged_out_or_match(adb_fn, serial, app_pkg, target_email)
    if state == "ALREADY_LOGGED_IN":
        return {"ok": True, "method": "EXISTING_SESSION", "email": target_email}

    nodes = dump_compose_nodes(adb_fn, serial)
    google_btn = find_node_by_keyword(nodes, "Tiếp tục với Google", require_clickable=True)
    if not google_btn:
        # Cuộn xuống nhẹ nếu nút Tiếp tục với Google bị đẩy xuống dưới
        adb_fn(serial, "shell", "input", "swipe", "360", "1150", "360", "650", "350")
        time.sleep(1.2)
        nodes = dump_compose_nodes(adb_fn, serial)
        google_btn = find_node_by_keyword(nodes, "Tiếp tục với Google", require_clickable=True)

    if google_btn:
        print(f"    [Google-OAuth] Bấm `Tiếp tục với Google` tại ({google_btn['cx']}, {google_btn['cy']})...")
        adb_fn(serial, "shell", "input", "tap", str(google_btn["cx"]), str(google_btn["cy"]))
        time.sleep(2.8)

        # Tìm `target_email` trong bảng `Chọn tài khoản` của Google Play Services (tối đa 3 lần cuộn)
        picked = False
        for scroll_try in range(3):
            picker_nodes = dump_compose_nodes(adb_fn, serial)
            email_node = find_node_by_keyword(picker_nodes, target_email)
            if email_node:
                print(f"    [Google-OAuth] Chọn tài khoản `{target_email}` tại ({email_node['cx']}, {email_node['cy']})...")
                adb_fn(serial, "shell", "input", "tap", str(email_node["cx"]), str(email_node["cy"]))
                picked = True
                time.sleep(3.2)
                break
            # Nếu chưa thấy email, cuộn danh sách tài khoản xuống
            adb_fn(serial, "shell", "input", "swipe", "360", "1200", "360", "500", "350")
            time.sleep(1.2)

        if picked:
            # Kiểm tra xem Google có hiện bảng xác nhận lần đầu (`Đồng ý và chia sẻ` / `Tiếp tục`) không
            post_nodes = dump_compose_nodes(adb_fn, serial)
            consent_btn = (
                find_node_by_keyword(post_nodes, "Đồng ý và chia sẻ", require_clickable=True)
                or find_node_by_keyword(post_nodes, "Agree and share", require_clickable=True)
                or find_node_by_keyword(post_nodes, "Continue", require_clickable=True)
            )
            if consent_btn:
                print(f"    [Google-OAuth] Bấm xác nhận `{consent_btn['text']}` tại ({consent_btn['cx']}, {consent_btn['cy']})...")
                adb_fn(serial, "shell", "input", "tap", str(consent_btn["cx"]), str(consent_btn["cy"]))
                time.sleep(4.0)
                post_nodes = dump_compose_nodes(adb_fn, serial)

            # Kiểm tra xem có bị báo "Email này đã có tài khoản Tako tạo bằng mật khẩu" không
            if find_node_by_keyword(post_nodes, "tạo bằng mật khẩu"):
                print(f"    ⚠️ Tài khoản `{target_email}` trên Tako được tạo bằng mật khẩu riêng (chưa liên kết Google).")
                if password and login_with_email_password(adb_fn, serial, target_email, password):
                    after_pw = dump_compose_nodes(adb_fn, serial)
                    handle_onboarding_if_present(adb_fn, serial, after_pw)
                    return {"ok": True, "method": "EMAIL_PASSWORD", "email": target_email}
                return {"ok": False, "method": "PASSWORD_REQUIRED_ON_TAKO", "email": target_email}

            # Nếu vào màn hình khảo sát Onboarding (`Để sau, vào Hôm nay`), bấm bỏ qua
            handle_onboarding_if_present(adb_fn, serial, post_nodes)
            return {"ok": True, "method": "GOOGLE_OAUTH", "email": target_email}

    # Fallback sang đăng nhập bằng Email + Password nếu có mật khẩu
    if password and login_with_email_password(adb_fn, serial, target_email, password):
        after_pw = dump_compose_nodes(adb_fn, serial)
        handle_onboarding_if_present(adb_fn, serial, after_pw)
        return {"ok": True, "method": "EMAIL_PASSWORD", "email": target_email}

    return {"ok": False, "method": "LOGIN_FAILED", "email": target_email}
