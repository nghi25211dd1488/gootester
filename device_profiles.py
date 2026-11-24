# -*- coding: utf-8 -*-
"""
device_profiles.py — 12 Hồ sơ Thiết bị Flagship Android Độc lập cho Dàn 12 Tester.

Giúp mỗi instance MuMuPlayer Pro mang một Model, Brand, Manufacturer, DPI và Android ID
khác nhau hoàn toàn để Google Play Console (Android Vitals / Device Catalog) ghi nhận
12 thiết bị phần cứng đa dạng thay vì 12 bản sao giống hệt nhau.
"""
import hashlib
import secrets

DEVICE_PROFILES = [
    {
        "slot": 1,
        "label": "Tester-01 (Galaxy S24 Ultra)",
        "brand": "samsung",
        "manufacturer": "Samsung",
        "model": "SM-S928B",
        "device": "e3q",
        "resolution": "1440x3120",
        "dpi": 480,
    },
    {
        "slot": 2,
        "label": "Tester-02 (Pixel 8 Pro)",
        "brand": "google",
        "manufacturer": "Google",
        "model": "Pixel 8 Pro",
        "device": "husky",
        "resolution": "1344x2992",
        "dpi": 480,
    },
    {
        "slot": 3,
        "label": "Tester-03 (Xiaomi 14 Pro)",
        "brand": "Xiaomi",
        "manufacturer": "Xiaomi",
        "model": "23116PN5BC",
        "device": "shennong",
        "resolution": "1440x3200",
        "dpi": 480,
    },
    {
        "slot": 4,
        "label": "Tester-04 (OnePlus 12)",
        "brand": "OnePlus",
        "manufacturer": "OnePlus",
        "model": "CPH2581",
        "device": "OP5929L1",
        "resolution": "1440x3168",
        "dpi": 480,
    },
    {
        "slot": 5,
        "label": "Tester-05 (Galaxy S23+)",
        "brand": "samsung",
        "manufacturer": "Samsung",
        "model": "SM-S916B",
        "device": "dm2q",
        "resolution": "1080x2340",
        "dpi": 420,
    },
    {
        "slot": 6,
        "label": "Tester-06 (Pixel 7a)",
        "brand": "google",
        "manufacturer": "Google",
        "model": "Pixel 7a",
        "device": "lynx",
        "resolution": "1080x2400",
        "dpi": 420,
    },
    {
        "slot": 7,
        "label": "Tester-07 (OPPO Find X7)",
        "brand": "OPPO",
        "manufacturer": "OPPO",
        "model": "PHZ110",
        "device": "OP5951L1",
        "resolution": "1264x2780",
        "dpi": 450,
    },
    {
        "slot": 8,
        "label": "Tester-08 (Vivo X100 Pro)",
        "brand": "vivo",
        "manufacturer": "vivo",
        "model": "V2324A",
        "device": "PD2324",
        "resolution": "1260x2800",
        "dpi": 450,
    },
    {
        "slot": 9,
        "label": "Tester-09 (Sony Xperia 1 V)",
        "brand": "Sony",
        "manufacturer": "Sony",
        "model": "XQ-DQ72",
        "device": "pdx234",
        "resolution": "1096x2560",
        "dpi": 420,
    },
    {
        "slot": 10,
        "label": "Tester-10 (Nothing Phone 2)",
        "brand": "Nothing",
        "manufacturer": "Nothing",
        "model": "A065",
        "device": "Pong",
        "resolution": "1080x2412",
        "dpi": 420,
    },
    {
        "slot": 11,
        "label": "Tester-11 (ASUS ROG Phone 8)",
        "brand": "asus",
        "manufacturer": "ASUS",
        "model": "AI2401",
        "device": "ASUS_AI2401",
        "resolution": "1080x2400",
        "dpi": 420,
    },
    {
        "slot": 12,
        "label": "Tester-12 (Redmi K70 Pro)",
        "brand": "Redmi",
        "manufacturer": "Xiaomi",
        "model": "23117RK66C",
        "device": "manet",
        "resolution": "1440x3200",
        "dpi": 480,
    },
]


def get_profile_for_slot(slot_idx: int) -> dict:
    idx = (slot_idx - 1) % len(DEVICE_PROFILES)
    return DEVICE_PROFILES[idx]


def generate_deterministic_android_id(seed_str: str) -> str:
    """Tạo Android ID 16 ký tự hex cố định cho mỗi máy nhưng khác nhau 100% giữa các máy."""
    return hashlib.sha256(seed_str.encode("utf-8")).hexdigest()[:16]


def generate_random_android_id() -> str:
    return secrets.token_hex(8)
