# GOOtester 24/7 Cloud Android Runner (Redroid ARM64 + Protocol v2 Agent)

Chạy song song **24/7/365** khi MacBook tắt nguồn hoặc thiết bị vật lý TINNO P780 đang khóa màn hình (`ready_locked`).

## Cách phối hợp tự động với TINNO P780 (Physical-First Parallel Routing)
- **Khi MacBook bật & P780 đã mở khóa + đang rảnh:** Cloud Worker chờ 45 giây nhường P780 nhận job trước để ưu tiên silicon thật.
- **Khi MacBook OFF hoặc P780 khóa màn hình (`ready_locked`):** P780 chủ động không claim job; Cloud Worker nhận job **ngay lập tức (0 giây chờ)**, tải APK (kể cả >100 MB từ R2), xoay tài khoản test, chụp PNG + logcat + manifest đẩy lên R2 và tổng hợp báo cáo ngày.
- **Khi có nhiều chiến dịch đồng thời:** P780 và Cloud Worker 1/2 chạy song song từng chiến dịch nhờ khóa lease nguyên tử trong D1.

## Triển khai 5 phút trên VPS Linux ARM64 (Ubuntu 22.04/24.04 — Hetzner CAX11 / Oracle Free ARM64)

### 1. Cài Docker và bật kernel module `binder_linux`
```bash
sudo apt-get update && sudo apt-get install -y docker.io docker-compose-v2 linux-modules-extra-$(uname -r)
sudo modprobe binder_linux devices="binder,hwbinder,vndbinder"
echo 'binder_linux' | sudo tee /etc/modules-load.d/redroid.conf
echo 'options binder_linux devices="binder,hwbinder,vndbinder"' | sudo tee /etc/modprobe.d/redroid.conf
```

### 2. Tạo device key & đăng ký `dev_cloud_android_01` lên Cloudflare D1 + Worker Secret
Chạy trên máy có Wrangler đã đăng nhập:
```bash
node scripts/register_worker_device.mjs --device-id dev_cloud_android_01 --label "Cloud Android ARM64 Runner #1" --device-class cloud_android_container
```
Thực thi lệnh D1 SQL và cập nhật `WORKER_DEVICE_KEYS_JSON` (thêm key mới vào JSON hiện tại) theo hướng dẫn script in ra.

### 3. Tạo file `.env.cloud-worker-1` và khởi chạy 24/7
```bash
cd deploy/cloud-runner
cp .env.cloud-worker.example .env.cloud-worker-1
chmod 600 .env.cloud-worker-1
# Điền GOOTESTER_DEVICE_ID và GOOTESTER_DEVICE_SECRET vừa tạo vào .env.cloud-worker-1

docker compose -f docker-compose.cloud-runner.yml up -d --build
docker logs -f gootester-cloud-agent-1
```

### 4. Mở rộng chạy song song 2 Cloud Workers đồng thời
Tạo thêm `.env.cloud-worker-2` với `dev_cloud_android_02`, sau đó chạy:
```bash
docker compose -f docker-compose.cloud-runner.yml --profile parallel up -d --build
```
