# Sổ Tay Vận Hành Production — WebEdu (`https://ghetramnihao.com`)

Tài liệu ghi lại toàn bộ cấu trúc triển khai và các thao tác vận hành thường dùng trên môi trường production (an toàn cho repo public — mọi bí mật/mật khẩu chỉ lưu trong `.env` quyền `600` trên VPS).

---

## 1. Tổng quan hạ tầng & đường dẫn chuẩn

- **Website chính thức:** `https://ghetramnihao.com` (`www.ghetramnihao.com` và `http://` tự chuyển hướng `301`/`308` về `https://ghetramnihao.com`).
- **VPS:** Ubuntu 24.04 LTS (`2 Cores / 2 GiB RAM / 43 GiB Disk`), đã tạo **Swap 4 GiB** (`/swapfile`, `vm.swappiness=10`), múi giờ `Asia/Ho_Chi_Minh`.
- **Bảo mật mạng & SSH:**
  - Tường lửa **UFW** chỉ mở `22/tcp`, `80/tcp`, `443/tcp`, `443/udp`.
  - **Fail2Ban** hoạt động mặc định; SSH chỉ nhận khóa `ed25519` (`/etc/ssh/sshd_config.d/00-webedu-hardening.conf` đã khóa `PasswordAuthentication no`).
- **Reverse Proxy & SSL:** **Caddy** chạy trực tiếp trên Ubuntu host (`/etc/caddy/Caddyfile`), tự động cấp/gia hạn chứng chỉ SSL Let's Encrypt:
  - `/api/v1/*` (giới hạn upload `64MB`) → `127.0.0.1:3001` (NestJS Backend)
  - `/*` → `127.0.0.1:3000` (Next.js 16 Standalone)
- **Email SMTP:** Resend (`smtp.resend.com:465`, TLS), domain `ghetramnihao.com` đã `Verified`, gửi từ `no-reply@ghetramnihao.com`.
- **Thư mục & container trên VPS (`/opt/webedu`, nhánh `main`):**
  - Compose chuẩn + override 2 GiB RAM: `docker-compose.deploy.yml` + `docker-compose.vps2g.yml`
  - Biến môi trường (`chmod 600`): `/opt/webedu/.env` và `/opt/webedu/backend/.env`
  - 4 container Docker (`127.0.0.1` only): `webedu-deploy-postgres`, `webedu-deploy-redis`, `webedu-deploy-backend`, `webedu-deploy-frontend`
  - Sao lưu DB tự động: `/opt/webedu/backup-db.sh` chạy lúc `03:00` sáng qua `/etc/cron.d/webedu-backup`, lưu tại `/opt/webedu/backups/` (giữ 14 ngày gần nhất).

---

## 2. Kết nối SSH & kiểm tra sức khỏe nhanh

Máy Windows đã cấu hình sẵn alias `webedu-vps` trong `~/.ssh/config` trỏ tới private key local (`C:\Users\ASUS\.ssh\id_ed25519`). Nếu mất key local, mở **Serial Console** trên trang quản trị Bnix để vào VPS khôi phục.

```powershell
# Mở shell vào VPS
ssh webedu-vps

# Kiểm tra nhanh toàn hệ thống trong 1 lệnh
ssh webedu-vps "docker ps --format 'table {{.Names}}\t{{.Status}}' && free -h && df -h / && docker stats --no-stream && curl -fsS http://127.0.0.1:3001/api/v1/health"
```

Kiểm tra nhanh từ bên ngoài qua Internet:

```powershell
curl.exe -fsS https://ghetramnihao.com/api/v1/health
```

---

## 3. Quy trình cập nhật / Deploy bản code mới

> **Nguyên tắc:** Không sửa code trực tiếp trên VPS. Luôn sửa & chạy kiểm thử trên nhánh `develop` ở máy local, sau đó merge sang `main` và `git push origin main` trước khi chạy lệnh deploy trên VPS.

### Chỉ sửa Frontend *(build lại Next.js — ~1–2 phút)*
```powershell
ssh webedu-vps "cd /opt/webedu && git pull --ff-only origin main && DOCKER_BUILDKIT=1 docker compose -f docker-compose.deploy.yml -f docker-compose.vps2g.yml build frontend && docker compose -f docker-compose.deploy.yml -f docker-compose.vps2g.yml up -d frontend"
```

### Chỉ sửa Backend *(backup DB trước + tự chạy `prisma migrate deploy` nếu có migration mới)*
```powershell
ssh webedu-vps "cd /opt/webedu && /opt/webedu/backup-db.sh && git pull --ff-only origin main && DOCKER_BUILDKIT=1 docker compose -f docker-compose.deploy.yml -f docker-compose.vps2g.yml build backend && docker compose -f docker-compose.deploy.yml -f docker-compose.vps2g.yml up -d backend"
```

### Sửa cả Backend & Frontend *(luôn build tuần tự, không chạy `up -d --build` để tránh tràn RAM 2 GiB)*
```powershell
ssh webedu-vps "cd /opt/webedu && /opt/webedu/backup-db.sh && git pull --ff-only origin main && DOCKER_BUILDKIT=1 docker compose -f docker-compose.deploy.yml -f docker-compose.vps2g.yml build backend && DOCKER_BUILDKIT=1 docker compose -f docker-compose.deploy.yml -f docker-compose.vps2g.yml build frontend && docker compose -f docker-compose.deploy.yml -f docker-compose.vps2g.yml up -d"
```

### Khi thay đổi biến môi trường (`.env` / `backend/.env`)
Phải dùng `up -d` (để Docker Compose tạo lại container nhận `env_file` mới), **không dùng `docker compose restart`**:

```powershell
ssh webedu-vps "cd /opt/webedu && docker compose -f docker-compose.deploy.yml -f docker-compose.vps2g.yml up -d backend"
```

---

## 4. Xem Log & Xử lý sự cố (Troubleshooting)

### Xem log từng dịch vụ
```powershell
ssh webedu-vps "docker logs --tail 100 webedu-deploy-backend"
ssh webedu-vps "docker logs --tail 100 webedu-deploy-frontend"
ssh webedu-vps "docker logs --tail 100 webedu-deploy-postgres"
ssh webedu-vps "journalctl -u caddy -n 50 --no-pager"
```

### Chẩn đoán nhanh trong 10 giây khi web lỗi (`500` / `502` / không vào được)
```powershell
ssh webedu-vps "docker ps -a && free -h && df -h / && systemctl status caddy --no-pager -l | head -n 20"
```

- **Đầy ổ đĩa (`/` gần 100%):** dọn image và build cache Docker cũ (giữ lại 1 GB cache gần nhất):
  ```powershell
  ssh webedu-vps "docker image prune -f && docker builder prune -f --keep-storage=1GB"
  ```
- **Lỗi gửi email / AI chấm bài:** kiểm tra log trên trang quản trị Resend (`resend.com`), hoặc kiểm tra lại API key / model trong `https://ghetramnihao.com/superadmin/settings`.
- **Máy cá nhân vẫn vào trang cũ sau khi đổi DNS:** chạy `ipconfig /flushdns` trên Windows hoặc chờ hết TTL cache DNS nhà mạng.

---

## 5. Sao lưu, Khôi phục (Backup & Restore) & Rollback

### Backup thủ công & xem danh sách bản sao lưu
```powershell
ssh webedu-vps "/opt/webedu/backup-db.sh && ls -lh /opt/webedu/backups"
```

### Khôi phục PostgreSQL từ file `.sql.gz`
```powershell
ssh webedu-vps "cd /opt/webedu && docker compose -f docker-compose.deploy.yml -f docker-compose.vps2g.yml stop backend && gunzip -c /opt/webedu/backups/<BACKUP_FILE>.sql.gz | docker exec -i webedu-deploy-postgres psql -U postgres -d webedu && docker compose -f docker-compose.deploy.yml -f docker-compose.vps2g.yml up -d backend"
```

### Rollback code sau một lần deploy lỗi
Trên máy local, tạo commit đảo ngược ở nhánh `main` rồi push và deploy lại:

```powershell
git checkout main && git pull --ff-only origin main
git revert <BAD_COMMIT_SHA> --no-edit && git push origin main
```
*(Nếu bản deploy có migration DB làm thay đổi dữ liệu, khôi phục DB từ bản backup chụp trước khi deploy rồi mới bật lại `backend`.)*

---

## 6. Quản trị tài khoản & Database trên VPS

- **Phân biệt môi trường:** Database `localhost:5432/webedu` trên máy Windows chỉ dùng cho local dev; toàn bộ dữ liệu production nằm trong container `webedu-deploy-postgres` trên VPS.
- **Cách chuẩn để tạo/sửa tài khoản:** Đăng nhập bằng tài khoản `SUPERADMIN` tại `https://ghetramnihao.com/login` và thao tác trực tiếp tại `/superadmin/settings` (tạo tài khoản mới), `/admin/teachers` hoặc `/admin/students`.
- **Kiểm tra nhanh danh sách tài khoản trên VPS (chỉ đọc):**
  ```powershell
  ssh webedu-vps "docker exec webedu-deploy-postgres psql -U postgres -d webedu -c \"SELECT email, full_name, phone, roles, status FROM users ORDER BY created_at;\""
  ```
- **Ràng buộc schema khi buộc phải thao tác trực tiếp qua script trong container `webedu-deploy-backend`:**
  - `users.phone` là `NOT NULL UNIQUE` theo định dạng `/^0\d{9}$/` (10 chữ số bắt đầu bằng `0`).
  - Tài khoản có vai trò `TEACHER` cần tạo kèm bản ghi `teacher_profiles`.
  - Mật khẩu phải đi qua `hashPassword()` của `./dist/common/auth/password-hash.util.js`.

---

## 7. Cấu hình Caddy & Checklist bảo trì định kỳ

### Cập nhật `/etc/caddy/Caddyfile`
```powershell
ssh webedu-vps "caddy fmt --overwrite /etc/caddy/Caddyfile && caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy"
```

### Checklist bảo trì khuyến nghị
- **Hằng tháng (5 phút):**
  - Kiểm tra dung lượng ổ đĩa (`df -h /`), RAM/Swap (`free -h`) và kích thước file backup trong `/opt/webedu/backups/`.
  - Kiểm tra hạn gia hạn VPS Bnix và tên miền `ghetramnihao.com`.
- **Cải tiến vận hành nên bổ sung tiếp (khi cần):**
  - Cài theo dõi uptime miễn phí bên ngoài (UptimeRobot) trỏ tới `https://ghetramnihao.com/api/v1/health` và `/login`.
  - Bổ sung sao lưu thư mục media (`webedu_deploy_uploads`) và đẩy backup ra ngoài VPS (Google Drive hoặc Cloudflare R2 qua `rclone`), kết hợp kiểm thử Restore định kỳ.
  - Script cron nhẹ cảnh báo qua email khi ổ đĩa `/` > 80%, Swap > 70% hoặc container mất trạng thái `healthy`.
