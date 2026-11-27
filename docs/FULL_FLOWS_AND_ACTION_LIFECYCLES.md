# Tài Liệu Tổng Hợp Luồng Nghiệp Vụ, Kịch Bản Kiểm Thử & Vòng Đời Đầy Đủ Từng Action — WebEdu

> **Phạm vi:** Toàn bộ 10 Modules (Phases 0 → 9) của hệ thống **Trung Tâm TD Hán Ngữ (WebEdu)**  
> **Quy mô bề mặt đã kiểm chứng:** `26` UI Routes (`page.tsx`) · `104` Backend HTTP Endpoints (`15` Controllers) · `25` Prisma SQL Migrations · `14` loại sự kiện `NotificationType`  
> **Múi giờ nghiệp vụ:** Lưu DB chuẩn `UTC` (`TIMESTAMPTZ(3)`), mọi hạn/cửa sổ nghiệp vụ (độ tuổi, $T+2$ điểm danh, lịch hôm nay/5 ngày tới) tính theo `Asia/Ho_Chi_Minh` (`GMT+7`).

---

## Mục Lục

1. [Môi Trường Test Nhanh, Tài Khoản Seed & Ma Trận Phân Quyền](#1-môi-trường-test-nhanh-tài-khoản-seed--ma-trận-phân-quyền)
2. [Phần I — Các Luồng Nghiệp Vụ Đầu–Cuối (End-to-End Cross-Role Flows)](#2-phần-i--các-luồng-nghiệp-vụ-đầu-cuối-end-to-end-cross-role-flows)
3. [Phần II — Vòng Đời Đầy Đủ Của Từng Action (Action Lifecycles)](#3-phần-ii--vòng-đời-đầy-đủ-của-từng-action-action-lifecycles)
   - [Nhóm 1: Xác thực, OTP, Phiên & Hồ sơ cá nhân](#nhóm-1-xác-thực-otp-phiên--hồ-sơ-cá-nhân)
   - [Nhóm 2: Quản trị Nhân sự, Tài khoản & Cấu hình Hệ thống](#nhóm-2-quản-trị-nhân-sự-tài-khoản--cấu-hình-hệ-thống)
   - [Nhóm 3: Khóa học HSK & Vòng đời Lớp học](#nhóm-3-khóa-học-hsk--vòng-đời-lớp-học)
   - [Nhóm 4: Vòng đời Ghi danh Học viên (Enrollment Lifecycle)](#nhóm-4-vòng-đời-ghi-danh-học-viên-enrollment-lifecycle)
   - [Nhóm 5: Lịch học, Buổi học & Điểm danh](#nhóm-5-lịch-học-buổi-học--điểm-danh)
   - [Nhóm 6: Ngân hàng Câu hỏi & Import Đề Word/PDF](#nhóm-6-ngân-hàng-câu-hỏi--import-đề-wordpdf)
   - [Nhóm 7: Giao bài, Phòng thi Real-Time & Vòng đời Nộp bài](#nhóm-7-giao-bài-phòng-thi-real-time--vòng-đời-nộp-bài)
   - [Nhóm 8: Chấm điểm, AI Zero-PII & Công bố Điểm 2 Bước](#nhóm-8-chấm-điểm-ai-zero-pii--công-bố-điểm-2-bước)
   - [Nhóm 9: Tiến độ Học tập & Hệ thống Thông báo In-App](#nhóm-9-tiến-độ-học-tập--hệ-thống-thông-báo-in-app)
4. [Phần III — Bộ Kịch Bản Kiểm Thử Đầy Đủ Theo Module (M1 → M10)](#4-phần-iii--bộ-kịch-bản-kiểm-thử-đầy-đủ-theo-module-m1--m10)

---

## 1. Môi Trường Test Nhanh, Tài Khoản Seed & Ma Trận Phân Quyền

### 1.1. Tài khoản mẫu từ `backend/prisma/seed.mjs`

Mật khẩu mặc định của tất cả tài khoản seed là: `Password@123`.

| Vai trò (`roles`) | Email đăng nhập | Trạng thái (`UserStatus`) | Trang đích mặc định sau Login | Ghi chú dữ liệu seed |
| :--- | :--- | :---: | :--- | :--- |
| `SUPERADMIN` | `superadmin@webedu.vn` | `ACTIVE` | `/superadmin/settings` | Thuần `SUPERADMIN`: bị chặn khỏi dữ liệu học vụ & không có chuông thông báo |
| `ADMIN` | `admin@webedu.vn` | `ACTIVE` | `/admin/students` | Quản trị đào tạo toàn trung tâm |
| `ADMIN` + `TEACHER` | `admin.teacher@webedu.vn` | `ACTIVE` | `/admin/students` | Tài khoản kiêm nhiệm: hợp nhất quyền cao hơn (`ADMIN`) + thấy mục cá nhân GV |
| `TEACHER` | `teacher.lan@webedu.vn` | `ACTIVE` | `/teacher/classes` | Phụ trách sẵn 2 lớp: `HSK1-K26-01` (`UPCOMING`) & `HSK2-K26-01` (`ACTIVE`) |
| `STUDENT` | `active.student@webedu.vn` | `ACTIVE` | `/student/overview` | Học viên Phạm Gia Huy, đang học lớp `HSK2-K26-01` |
| `STUDENT` (`<16` tuổi) | `pending.student@webedu.vn` | `PENDING_CLASS` | `/student/overview` | Học viên Lê Minh Châu (14 tuổi), đã có `GuardianConsent`, đang chờ xếp lớp |

> **Lưu ý về Khóa học seed sẵn:** `HSK1` (24 buổi), `HSK2` (24 buổi), `HSK3` (30 buổi), `HSK4` (36 buổi), `GT-CB` (20 buổi) — mặc định tỷ trọng tổng kết `20% Mini-test / 30% Giữa kỳ / 50% Cuối kỳ`, điểm đạt `>= 5.0`.

### 1.2. Quy tắc Phân quyền & Điều hướng (26 UI Routes)

- **Nguyên tắc phân cấp (`role-hierarchy.util.ts`):**
  - Thứ tự ưu tiên `effectiveRole`: `SUPERADMIN (4) > ADMIN (3) > TEACHER (2) > STUDENT (1)`.
  - `ADMIN` tự động kế thừa năng lực thao tác của `TEACHER` trên các lớp (`expandAuthorizedRoles`).
  - `SUPERADMIN` thuần **không kế thừa** quyền học vụ của `ADMIN`/`TEACHER`/`STUDENT` (bị trả `403` trên `/admin/overview`, `/admin/students/pending`, `/admin/courses`, `/admin/classes`, `/admin/schedules`, `/teacher/*`, `/student/*`, `/notifications/*`).
- **Tài khoản đa vai trò:** Menu ở `nav-links.ts` tổng hợp theo mảng `user.roles` thực tế (ví dụ `ADMIN + TEACHER` thấy cả nhóm Admin lẫn `Lớp học phụ trách`, `Lịch dạy`).

| Nhóm Route | Route (`page.tsx`) | Public | `STUDENT` | `TEACHER` | `ADMIN` | `SUPERADMIN` thuần |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **Auth** | `/`, `/login`, `/register`, `/forgot-password`, `/reset-password` | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Profile** | `/profile` | ❌ | ✅ | ✅ | ✅ | ✅ |
| **Student** | `/student/overview` | ❌ | ✅ | ❌ | ✅ | ❌ |
| **Student** | `/student/schedule`, `/student/assignments`, `/student/assignments/[id]`, `/student/results` | ❌ | ✅ | ❌ | ❌ | ❌ |
| **Teacher** | `/teacher/classes`, `/teacher/classes/[id]*`, `/teacher/assessments`, `/teacher/assignments/[assignmentId]/grading` | ❌ | ❌ | ✅* | ✅ | ❌ |
| **Teacher** | `/teacher/schedules` | ❌ | ❌ | ✅ | ❌ | ❌ |
| **Admin** | `/admin/overview`, `/admin/students/pending`, `/admin/courses`, `/admin/classes`, `/admin/classes/[id]`, `/admin/schedules` | ❌ | ❌ | ❌ | ✅ | ❌ |
| **Admin / SA** | `/admin/students` *(SA bị ẩn lớp học vụ)*, `/admin/teachers`, `/admin/schedule-logs` | ❌ | ❌ | ❌ | ✅ | ✅ |
| **Superadmin** | `/superadmin/settings` | ❌ | ❌ | ❌ | ❌ | ✅ |

*\*`TEACHER` chỉ truy cập được lớp mình đang làm chủ nhiệm (`teacherId === actor.id`) hoặc lớp đã `COMPLETED`/`ARCHIVED` của chính mình.*

---

## 2. Phần I — Các Luồng Nghiệp Vụ Đầu–Cuối (End-to-End Cross-Role Flows)

### Luồng E2E 1: Tuyển sinh → Xác nhận Giám hộ → Xếp lớp Khởi đầu

```mermaid
flowchart LR
  A["Khách vào /register"] --> B{"Tuổi GMT+7?"}
  B -->|"< 12 tuổi"| C["Chặn cứng trên UI & API (400)"]
  B -->|"12–15 tuổi"| D["Đổi nhãn Email cha mẹ + Hiện Checkbox đồng ý"]
  B -->|">= 16 tuổi"| E["Form đăng ký chuẩn"]
  D --> F["Gửi OTP 6 số (SMTP) + Lưu GuardianConsent bất biến"]
  E --> G["Gửi OTP 6 số (SMTP)"]
  F --> H["User: PENDING_CLASS + Bắn NEW_STUDENT_PENDING_CLASS cho Admin"]
  G --> H
  H --> I["Admin nhận Badge Chờ xếp lớp + Chuông thông báo"]
  I --> J["Admin vào /admin/students/pending -> Xếp lớp"]
  J --> K["Enrollment: ACTIVE + User: ACTIVE + Bắn STUDENT_ENROLLED cho HV"]
```

### Luồng E2E 2: Khóa học HSK → Mở lớp → Vận hành Ghi danh → Kết thúc / Mở lại

1. **Admin** cấu hình Khóa học HSK (`/admin/courses`) gồm `defaultSessions` và công thức tổng kết (`miniTestWeight + midtermWeight + finalWeight = 100%`, `passingScore`).
2. **Admin** tạo Lớp học (`/admin/classes`): chọn Khóa học `isActive`, Giáo viên `ACTIVE`, lịch cố định (`scheduleDays`, `startTime–endTime`), `startDate`, `totalSessions` → gọi `/classes/preview-schedule` tính trước `expectedEndDate` & cảnh báo trùng lịch GV → Lưu lớp sẽ **tự sinh toàn bộ `LessonSession` (`REGULAR`)**, ghi `ClassTeacherAssignment`, cập nhật `activeClassesCount` và báo `TEACHER_ASSIGNED_CLASS`.
3. **Admin** quản lý biến động HV trên `/admin/classes/[id]`: thêm tối đa 100 HV/lần (`ACTIVE`), chuyển lớp (`TRANSFERRED` lớp cũ → `ACTIVE` lớp mới trong 1 transaction), hoặc rút/bảo lưu (`DROPPED`).
4. **Admin** kết thúc lớp (`COMPLETED`, `READ_ONLY`): các `Enrollment` đang `ACTIVE` chuyển `COMPLETED`, các `LessonSession` còn `SCHEDULED` tự động bị hủy (`CANCELLED`). Trong **7 ngày** kể từ `closedAt`, có thể **Mở lại lớp** (`reopen`) khôi phục cả HV chưa sang lớp mới lẫn các buổi bị tự hủy.

### Luồng E2E 3: Điều chỉnh Lịch học & Vòng đời Điểm danh $T+2$

1. Buổi học sinh ra ở trạng thái `SCHEDULED`.
2. Chỉ **Admin** được thêm buổi thủ công (`MANUAL`), đổi lịch (`RESCHEDULE`), hủy buổi (`CANCEL`, có thể kèm hoặc không kèm buổi bù), hoặc tạo buổi bù (`MAKEUP`). Mọi thay đổi đều đánh số lại `sessionNumber`, đồng bộ lại `expectedEndDate`, ghi `SessionChangeLog` và bắn thông báo cho GV + HV đang `ACTIVE` (loại trừ HV `DROPPED`/`TRANSFERRED`).
3. **Giáo viên** (hoặc Admin) điểm danh buổi đã tới ngày diễn ra (không cho điểm danh buổi tương lai hay buổi `CANCELLED`), bắt buộc **đủ 100% học viên** có mặt trong danh sách tại ngày buổi học → Lưu làm buổi chuyển sang `COMPLETED`.
4. **Sửa điểm danh:** Trong hạn **$T+2$ ngày (`GMT+7`)** (kể từ `sessionDate`), GV sửa được kèm `reason` bắt buộc; quá $T+2$, GV bị khóa `403`, chỉ **Admin** được override (`isAdminOverride = true`) kèm `reason`, ghi `AttendanceAuditLog`.
5. **Cảnh báo chuyên cần $\ge 30\%$:** Khi `(ABSENT + EXCUSED) * 100 >= totalSessions * 30`, cờ cảnh báo bật đồng bộ ở ma trận lớp, bảng tiến độ và `/student/schedule`.

### Luồng E2E 4: Ngân hàng Đề → Phòng thi → Chấm 2 Bước Zero-Leak → Bảng điểm Tổng kết

```mermaid
flowchart TD
  T1["GV/Admin tạo hoặc Import .docx/.pdf (/teacher/assessments)"] --> T2["Soạn 7 dạng câu HSK + Duyệt hết needsReview"]
  T2 --> T3["Phát hành đề (DRAFT -> PUBLISHED)"]
  T3 --> T4["Giao bài cho 1..N lớp (Assign -> Bắn ASSIGNMENT_ASSIGNED)"]
  T4 --> S1["HV vào /student/assignments/[id] -> Start (IN_PROGRESS)"]
  S1 --> S2["Làm bài + Autosave + Wall-clock Timer + Audio Quota + Sync đa tab"]
  S2 -->|"Nộp tay / Hết giờ / Quá hạn"| S3["Submission: SUBMITTED_WAITING (+ autoScore câu khách quan)"]
  S3 -->|"GV bấm Chấm tự động (đề 100% khách quan)"| S4["Submission: AUTO_GRADED_PENDING_REVIEW"]
  S3 -->|"Có câu tự luận ESSAY"| T5["GV chấm tay (bước 0.25) / Gọi AI Zero-PII (AI_DRAFT_READY)"]
  S4 --> T6["Bước 1: GV Xác nhận điểm -> GRADED (Zero-Leak: HV vẫn CHƯA thấy điểm)"]
  T5 --> T6
  T6 --> T7["Bước 2: GV Công bố điểm -> RETURNED (Bắn GRADE_PUBLISHED)"]
  T7 --> P1["HV xem đáp án/điểm + Dữ liệu đổ vào 4 màn hình Tiến độ"]
  T7 -->|"Cần sửa điểm sau công bố"| T8["Chỉnh sửa kèm reason -> GradeAuditLog + gradeUpdatedAt + GRADE_UPDATED"]
```

### Luồng E2E 5: Đồng bộ 4 Chiều Dữ Liệu Tiến Độ (`ProgressModule`)

- Mọi kết quả chỉ tính khi bài nộp đạt **`SubmissionStatus.RETURNED`** (hoặc điểm danh đã lưu).
- `HOMEWORK` (BTVN) tính riêng `Tỷ lệ nộp` & `Điểm TB tham khảo`, **không bao giờ** cộng vào `finalScore`.
- `MINI_TEST`, `MIDTERM`, `FINAL` quy đổi điểm từng bài về thang `10` (`totalScore / maxScore * 10`), tính trung bình cộng từng nhóm rồi nhân trọng số của Khóa học.
- Nếu bất kỳ thành phần nào có trọng số `> 0%` mà chưa có bài `RETURNED` → trả `finalScore = null` (`Chưa đủ dữ liệu`). Nếu một thành phần đặt trọng số `0%` → không chặn tính điểm tổng kết.
- Dữ liệu khớp 100% giữa: `/student/overview`, `/student/results`, `/teacher/classes/[id]` (Tab *Tiến độ & Kết quả*), và `/admin/overview`.

---

## 3. Phần II — Vòng Đời Đầy Đủ Của Từng Action (Action Lifecycles)

---

### Nhóm 1: Xác thực, OTP, Phiên & Hồ sơ cá nhân

#### Sơ đồ Trạng thái Tài khoản (`UserStatus`)

```mermaid
stateDiagram-v2
  [*] --> PENDING_CLASS : "HV tự đăng ký (/auth/register)"
  [*] --> ACTIVE : "Admin/SA tạo GV hoặc Nhân sự"
  PENDING_CLASS --> ACTIVE : "Admin Xếp lớp ban đầu / Thêm vào lớp"
  PENDING_CLASS --> INACTIVE : "Admin/SA vô hiệu hóa"
  ACTIVE --> PENDING_CLASS : "HV thuần bị Rút lớp (DROP) hoặc Lớp kết thúc (COMPLETED)"
  ACTIVE --> INACTIVE : "Admin/SA vô hiệu hóa (nếu không phải SA cuối & GV không giữ lớp active)"
  INACTIVE --> PENDING_CLASS : "Mở lại HV thuần không còn lớp ACTIVE/COMPLETED"
  INACTIVE --> ACTIVE : "Mở lại nhân sự/GV hoặc HV còn enrollment hợp lệ"
```

#### Bảng Vòng Đời Chi Tiết Từng Action — Nhóm 1

| Action | Actor & Guard | UI / Endpoint | Pre-condition & Validation | Transaction, Locking & State Transition | Side Effects & Notifications | Ca biên / Lỗi cần test |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1.1 Gửi mã OTP Đăng ký** | Public (`@Public`) | `/register` nút `Gửi mã`<br>`POST /auth/send-verification-code` | Email hợp lệ; chưa tồn tại trên bảng `users`; cooldown email **60s**; IP rate limit **15 lần / 15 phút** (`otp:ip`). | Tạo bản ghi `EmailVerification` (`scope: 'registration'`, `codeHash` SHA-256, `expiresAt = +10 phút`). | Gửi email OTP 6 số qua SMTP (`MailService`). Nếu gửi SMTP lỗi → tự rollback xóa bản ghi `EmailVerification` & cooldown. | Email trùng → `409`; gửi lại trong 60s → `429`; quá 15 lần/IP → `429`. |
| **1.2 Học viên tự đăng ký** | Public (`@Public`) | `/register` submit<br>`POST /auth/register` *(alias `/auth/register/student`)* | `fullName` non-empty, SĐT 10 số bắt đầu `0`, mật khẩu $\ge 8$ ký tự, `dateOfBirth` `YYYY-MM-DD`, tuổi GMT+7 $\ge 12$. Nếu **12–15 tuổi**: bắt buộc `guardianConsent = true`. Xác thực OTP đúng & chưa quá 5 lần sai (`MAX_OTP_ATTEMPTS = 5`). IP limit **25 lần / 15 phút**. | Transaction tạo `User` (`roles: [STUDENT]`, `status: PENDING_CLASS`), `StudentProfile` (`guardianEmail = email` nếu `<16`). Nếu `12–15` tuổi: tạo thêm `GuardianConsent` (DB trigger `trg_guardian_consents_immutable` khóa sửa/xóa vĩnh viễn). | Bắn `NEW_STUDENT_PENDING_CLASS` (`dedupKey: pending_student:<id>`) tới toàn bộ `ADMIN` đang `ACTIVE`. Redirect `/login?registered=1`. | Tuổi `<12` → `400`; `12–15` tuổi thiếu checkbox → `400`; sai OTP 5 lần → OTP vô hiệu; trùng SĐT/Email → `409`; 2 anh em `<16` dùng chung email cha mẹ bị chặn nếu trùng `User.email` (unique). |
| **1.3 Đăng nhập & Khóa tạm** | Public (`@Public`) | `/login`<br>`POST /auth/login` | Email hợp lệ; kiểm IP rate limit pre-bcrypt (`120 lần/60s`) & IP failure block (`15 lần/60s` → khóa 15p). Bcrypt chạy **ngoài** transaction. | Lock `users FOR UPDATE`. Nếu `lockedUntil > now` → `403`. Sai pass: tăng `failedLoginAttempts`; đạt **5 lần** → set `lockedUntil = +15 phút` (`403`). Đúng pass: nếu `INACTIVE` → `403`; nếu từng idle quá 60p → `tokenVersion + 1`; reset bộ đếm lỗi, cập nhật `lastLoginAt`, `lastActivityAt`. | Set cookie `HttpOnly` `webedu_access_token`: `maxAge = 7 ngày` (`rememberMe=true`) hoặc `1 giờ` (`rememberMe=false`). Trả `redirectTo` theo `effectiveRole`. | Sai 5 lần → lần 5/6 khóa 15p (`403`); tài khoản `INACTIVE` sai pass trả `401` (không lộ trạng thái), đúng pass trả `403`. |
| **1.4 Kiểm tra phiên & Idle Timeout** | Authenticated (`@AuthenticatedOnly`) | Tự động khi tải portal / `useIdleTimeout`<br>`GET /auth/me` | JWT hợp lệ, `user.status !== INACTIVE`, `jwt.tokenVersion === user.tokenVersion`. | Kiểm tra `now - lastActivityAt > 60 phút` (`IDLE_TIMEOUT_MS`): nếu quá hạn → thu hồi phiên (`401`). Ngược lại cập nhật `lastActivityAt` *(trừ route gắn `@SkipActivityTouch()` như polling `/notifications/unread-count`)*. | Phút thứ **55** không tương tác → Frontend mở `IdleTimeoutWarningModal` (và tạm dừng polling chuông); phút **60** tự đăng xuất về `/login?reason=idle_timeout`. | Tab khác đăng xuất hoặc bị Admin khóa → `usePortalSession` phát hiện `401` và đá ra `/login`. |
| **1.5 Đăng xuất** | Authenticated | Topbar / Sidebar nút Đăng xuất<br>`POST /auth/logout` | Cookie / Bearer JWT hợp lệ + CSRF Origin check. | `users.updateMany({ where: { id, tokenVersion }, data: { tokenVersion: +1 } })`. | Xóa cookie phiên; mọi JWT cũ bị từ chối ngay lập tức trên mọi tab/thiết bị. | Không còn dùng lại được token cũ dù chưa hết `exp`. |
| **1.6 Quên & Đặt lại mật khẩu** | Public (`@Public`) | `/forgot-password`, `/reset-password`<br>`POST /auth/forgot-password`, `POST /auth/reset-password` | `forgot`: IP limit `5/15p`, email cooldown `60s`, padding thời gian tối thiểu `250ms` chống timing attack. `reset`: IP limit `10/15p`, kiểm token hash SHA-256 **trước** khi chạy bcrypt. | `forgot`: Nếu user `ACTIVE`/`PENDING_CLASS` → tạo `PasswordResetToken` (`expiresAt = +15 phút`, gắn `tokenVersion` hiện tại).<br>`reset`: Verify token chưa dùng, chưa hết hạn, khớp `tokenVersion`; cập nhật `passwordHash`, `usedAt = now`, `tokenVersion + 1`, xóa khóa `lockedUntil`. | Gửi mail link `/reset-password?token=...` (response luôn generic: *"Nếu tài khoản tồn tại, hướng dẫn đã được gửi"*). Đặt lại xong → redirect `/login?reset=1`. | Thử 2 lần cùng 1 token → `400`; dùng token sau khi đã đổi mật khẩu/email → `400` (do lệch `tokenVersion`). |
| **1.7 Sửa Hồ sơ & Đổi Email OTP** | Authenticated | `/profile`<br>`GET /profile/me`, `POST /profile/me/send-email-change-code`, `PATCH /profile/me` | `STUDENT` bị cấm tự sửa `dateOfBirth`; `STUDENT` `<16` tuổi (`canSelfChangeEmail = false`) bị chặn `403` khi đổi email hoặc gửi OTP đổi email. Muốn đổi email: bắt buộc nhập `currentPassword` + OTP 6 số (`purpose: 'email_change'`, scoped riêng cho user). | Kiểm tra trùng email/SĐT; cập nhật `User` (+ tăng `tokenVersion` nếu đổi email). `GuardianConsent.guardianEmail` **giữ nguyên bất biến** dù HV về sau $\ge 16$ tuổi tự đổi email. | Nếu đổi email → xoay cookie phiên mới + đồng bộ tên/email lên `PortalShell` (`PortalTopbar` & `SidebarFooter`). | HV `<16` tuổi gọi API đổi email trực tiếp → `403`; sai mật khẩu hiện tại → `401`/`400`; email trùng → `409`. |
| **1.8 Đổi mật khẩu** | Authenticated | `/profile` mục Đổi mật khẩu<br>`POST /profile/change-password` | Khớp `currentPassword`, mật khẩu mới $\ge 8$ ký tự & khác/hợp lệ, khớp `confirmPassword`. | Cập nhật `passwordHash`, `tokenVersion + 1`. | Cấp lại cookie phiên mới cho trình duyệt hiện tại, vô hiệu hóa các phiên cũ. | Sai mật khẩu hiện tại → `401`/`400`. |

---

### Nhóm 2: Quản trị Nhân sự, Tài khoản & Cấu hình Hệ thống

| Action | Actor & Guard | UI / Endpoint | Pre-condition & Validation | Transaction, Locking & State Transition | Side Effects & Notifications | Ca biên / Lỗi cần test |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **2.1 Tạo Giáo viên** | `ADMIN`, `SUPERADMIN` | `/admin/teachers`<br>`POST /api/v1/teachers` | `fullName`, `phone` (10 số), `email` unique, `initialPassword` $\ge 8$ ký tự. | Tạo `User` (`roles: [TEACHER]`, `status: ACTIVE` — không bao giờ là `PENDING_CLASS`) + `TeacherProfile`. | Ghi `SystemAuditLog` (`CREATE_TEACHER`, redact password). | Trùng email/SĐT → `409`. |
| **2.2 Cập nhật / Vô hiệu hóa GV** | `ADMIN`, `SUPERADMIN` | `/admin/teachers`<br>`PATCH /api/v1/teachers/:id` | Nếu chuyển `status = INACTIVE`: kiểm tra `TeacherProfile.activeClassesCount` & số lớp `UPCOMING`/`ACTIVE` đang phụ trách. | Chặn **`409 Conflict`** nếu GV đang phụ trách $\ge 1$ lớp `UPCOMING`/`ACTIVE`. Nếu hợp lệ và đặt `INACTIVE` hoặc đổi email → `tokenVersion + 1`. | UI mở `BlockedTeacherDeactivationModal` (đóng được bằng `Esc` nhờ `<BaseDialog>`) liệt kê các lớp ràng buộc. Ghi `SystemAuditLog`. | GV còn lớp đang dạy/sắp mở không thể bị khóa cho tới khi bàn giao GV khác hoặc kết thúc lớp. |
| **2.3 Cập nhật / Khóa Học viên** | `ADMIN`, `SUPERADMIN` *(SA bị ẩn lớp)* | `/admin/students`<br>`PATCH /api/v1/students/:id` | `ADMIN` mới được sửa `internalNotes`. Đổi DOB bị khóa vĩnh viễn nếu đã có `GuardianConsent`, hoặc không được đổi về `<16` tuổi nếu trước đó không có consent. Chặn tự chuyển `PENDING_CLASS -> ACTIVE` trực tiếp (phải qua Xếp lớp). | Cho phép `DROPPED` → `INACTIVE` → `PENDING_CLASS` khi HV thuần không còn enrollment `ACTIVE`/`COMPLETED`. Nếu `INACTIVE` hoặc đổi email → `tokenVersion + 1`. | Ghi `SystemAuditLog` (`UPDATE_STUDENT`). Khi vô hiệu hóa/kích hoạt lại HV `PENDING_CLASS` → phát `PENDING_ENROLLMENT_UPDATED_EVENT` cập nhật ngay badge Sidebar `"Chờ xếp lớp"`. | Cố chuyển HV `PENDING_CLASS` thẳng sang `ACTIVE` ở form sửa → `400`. |
| **2.4 Tạo & Phân quyền Nhân sự hệ thống** | `SUPERADMIN` | `/superadmin/settings`<br>`POST /system-settings/users`, `PATCH /system-settings/users/:id/roles` | Mảng `roles` hợp lệ (hỗ trợ đa vai trò, vd `[ADMIN, TEACHER]`). Chặn tự hạ cấp chính mình hoặc khóa/gỡ quyền `SUPERADMIN` đang hoạt động cuối cùng (`SEC-07`, `SEC-08`). | Lock user & kiểm đếm `SUPERADMIN` `ACTIVE` với retry (`runWithSuperadminLockRetry`). Cập nhật `roles`/`status`; nếu mất quyền hoặc `INACTIVE` → `tokenVersion + 1`. | Ghi `SystemAuditLog` (redact mật khẩu). | Thử bỏ quyền `SUPERADMIN` của chính mình hoặc SA cuối → `409`. |
| **2.5 Cấu hình Thương hiệu (Logo & Tên trung tâm)** | Public đọc (`GET`), `SUPERADMIN` sửa (`PUT`) | `/superadmin/settings`<br>`GET /system-settings/config`, `PUT /system-settings/config` | Route `PUT` có body limit riêng `4mb`. Nếu gửi `centerLogoBase64`: kiểm tra magic bytes **chỉ chấp nhận PNG/JPG** $\le 2\text{MB}$. | Upsert `CENTER_NAME`, `CENTER_LOGO_URL` trong `system_settings`; xóa cache 60s. | `GET /config` trả header `no-store`/cache ngắn để `useBrandConfig` cập nhật tức thì trên `PortalTopbar` & `SidebarBrand` mà vẫn giữ title trang hiện tại. | Gửi SVG/HTML giả mạo PNG → `400`; file > 2MB → `400`/`413`. |
| **2.6 Cấu hình & Test AI Chấm tự luận** | `SUPERADMIN` | `/superadmin/settings` (`AiGradingConfigSection`)<br>`GET`, `PUT`, `POST /system-settings/ai-grading/test` | Chọn `OPENAI` / `GEMINI` / `CUSTOM`. Validate SSRF `baseUrl` (chặn loopback `127.0.0.1`, metadata `169.254.169.254`, dải private IP, yêu cầu HTTPS ở prod). | Mã hóa `apiKey` bằng **AES-256-GCM** lưu vào `system_settings` (`ai_grading_config`). Nếu bỏ trống ô `apiKey` khi sửa → giữ nguyên key cũ đã mã hóa. | API response chỉ trả `hasApiKey` & key đã mask `••••`. Nút `Kiểm tra kết nối` gọi thật với timeout ngắn. | Public `/system-settings/config` tuyệt đối không chứa field AI; SSRF localhost bị chặn `400`. |

---

### Nhóm 3: Khóa học HSK & Vòng đời Lớp học

#### Sơ đồ Trạng thái Lớp học (`ClassStatus`)

```mermaid
stateDiagram-v2
  [*] --> UPCOMING : "Admin Tạo lớp (mặc định)"
  [*] --> ACTIVE : "Admin Tạo lớp ở trạng thái Đang học"
  UPCOMING --> ACTIVE : "Admin Cập nhật trạng thái lớp"
  UPCOMING --> COMPLETED : "Admin Kết thúc lớp"
  ACTIVE --> COMPLETED : "Admin Kết thúc lớp (tự hủy buổi SCHEDULED còn lại)"
  COMPLETED --> ACTIVE : "Admin Mở lại lớp trong <= 7 ngày kể từ closedAt"
  COMPLETED --> ARCHIVED : "Lưu trữ (READ_ONLY)"
```

#### Bảng Vòng Đời Chi Tiết Từng Action — Nhóm 3

| Action | Actor & Guard | UI / Endpoint | Pre-condition & Validation | Transaction, Locking & State Transition | Side Effects & Notifications | Ca biên / Lỗi cần test |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **3.1 Tạo/Sửa Khóa học HSK** | Xem: `ADMIN`, `TEACHER`<br>Tạo/Sửa: `ADMIN` | `/admin/courses`<br>`GET`, `POST`, `PATCH /api/v1/courses` | `code` `^[A-Z0-9_-]+$` (2–30 ký tự, unique). Tỷ trọng `miniTestWeight + midtermWeight + finalWeight === 100` (không âm), `passingScore` trong `0..10` (SQL `CHECK` constraint). | Lưu/cập nhật bảng `courses`. Khi sửa một phần tỷ trọng → gộp với giá trị cũ rồi kiểm tổng $= 100$. | Ghi `SystemAuditLog`. Các bài kiểm tra/bảng tổng kết lớp dùng động công thức này ngay lập tức. | Tổng tỷ trọng `110%` → UI chặn & API trả `400`; trùng mã → `409`; `TEACHER` gọi `POST/PATCH` → `403`. |
| **3.2 Preview & Tạo Lớp học** | `ADMIN` | `/admin/classes`<br>`POST /classes/preview-schedule`, `POST /api/v1/classes` | `code` unique ($\le 20$ ký tự), `course.isActive = true`, `teacher` có role `TEACHER` và `status = ACTIVE`, `scheduleDays` hợp lệ (`1..7`), `startTime < endTime`, `totalSessions` trong ngưỡng `1..200`. | Lock `users` (GV) `FOR UPDATE`, `courses` `FOR SHARE`. Tính `expectedEndDate`. Tạo `Class`, tạo `ClassTeacherAssignment` đầu tiên (`assignedTo = null`), gọi `SessionGeneratorService` sinh đủ `totalSessions` buổi `REGULAR` (`SCHEDULED`). | Trigger/sync `TeacherProfile.activeClassesCount`. Ghi `SessionChangeLog` (`GENERATE`) + `SystemAuditLog` (`CLASS_CREATED`). Bắn `TEACHER_ASSIGNED_CLASS` cho GV. Trả kèm `scheduleConflictWarning` (cảnh báo mềm nếu GV trùng ca lớp khác). | `startDate` khớp hay không khớp thứ trong tuần vẫn sinh đúng buổi từ `>= startDate`; GV ngừng hoạt động → `400`; trùng mã lớp → `409`. |
| **3.3 Cập nhật Lớp & Đổi Giáo viên** | `ADMIN` | `/admin/classes`, `/admin/classes/[id]`<br>`PATCH /api/v1/classes/:id` | Lớp chưa `COMPLETED`/`ARCHIVED`. Đổi `courseId` bị cấm nếu lớp đã có HV hoặc đang `ACTIVE`. Đổi `startDate` bị khóa (`400`, `isStartDateLocked = true`) nếu lớp đã có buổi `COMPLETED` hoặc `AttendanceRecord`. Ngày bàn giao GV không được ở tương lai. | Lock `classes FOR UPDATE`. Nếu đổi GV: đóng `ClassTeacherAssignment` cũ (`assignedTo = assignedFrom`), mở bản ghi mới; GV cũ mất ngay quyền xem lớp `ACTIVE` (`403` theo `DEC-025`). Nếu sửa quy tắc lịch: `reconcileRecurringSessionsAfterRuleUpdate` cập nhật các buổi `SCHEDULED` tương lai (bảo toàn buổi `COMPLETED`/`CANCELLED`/`RESCHEDULED`) và đánh số lại. | Đồng bộ `TeacherProfile.activeClassesCount` cho cả GV cũ & mới. Bắn `TEACHER_ASSIGNED_CLASS` (`isReassignment: true`) cho GV mới. Ghi `SessionChangeLog` (`UPDATE_RECURRING_RULE`) nếu đổi lịch. | Đổi `startDate` sau khi đã điểm danh buổi 1 → `400`; đổi GV xong GV cũ gọi `GET /classes/:id` → `403`. |
| **3.4 Kết thúc Lớp học (`Complete`)** | `ADMIN` | `/admin/classes/[id]` (`CompleteClassModal`)<br>`POST /api/v1/classes/:id/complete` | Lớp ở `UPCOMING` hoặc `ACTIVE`. `actualEndDate` không ở tương lai, $\ge$ `startDate`, $\ge$ buổi `COMPLETED` muộn nhất, ngày ghi danh, và ngày bàn giao GV. | Lock `classes FOR UPDATE` → `users FOR UPDATE`. Đổi toàn bộ `Enrollment` `ACTIVE` → `COMPLETED` (`leftDate = actualEndDate`). Reset `StudentProfile` (`currentClassId/assignedClass = null`). HV thuần đang `ACTIVE` chuyển về `PENDING_CLASS`. Đóng `ClassTeacherAssignment`. Đổi `Class.status = COMPLETED`, `closedAt = now`. **Tự động hủy** mọi buổi `SCHEDULED` còn lại (`cancelReason: 'Tự động hủy khi kết thúc lớp'`). | Cập nhật `TeacherProfile.activeClassesCount`. Ghi `SystemAuditLog` (`CLASS_COMPLETED`). Lớp chuyển thành `READ_ONLY` (khóa điểm danh, khóa ghi danh, khóa làm bài mới). | `actualEndDate` trước buổi đã điểm danh → `400`; GV xem lại lớp cũ ở chế độ chỉ đọc được phép (`DEC-025`), nhưng thêm/sửa dữ liệu bị chặn. |
| **3.5 Mở lại Lớp trong 7 ngày (`Reopen`)** | `ADMIN` | `/admin/classes/[id]`<br>`POST /api/v1/classes/:id/reopen` | Lớp ở `COMPLETED`/`ARCHIVED`, trong vòng **7 ngày** kể từ `closedAt`. GV phụ trách lớp vẫn phải ở trạng thái `ACTIVE` & có role `TEACHER`. | Lock `classes FOR UPDATE` → `users FOR UPDATE`. Khôi phục các `Enrollment` `COMPLETED` (lọc bỏ HV đã sang lớp khác hoặc `INACTIVE`) về `ACTIVE`, cập nhật `User.status = ACTIVE` & `StudentProfile`. Mở lại `ClassTeacherAssignment`, đổi `Class.status = ACTIVE`. Khôi phục các buổi bị tự hủy về `SCHEDULED`, đánh số lại và đồng bộ `expectedEndDate`. | Ghi `SystemAuditLog` (`CLASS_REOPENED` kèm `restoredStudentsCount`, `skippedStudentsCount`, `restoredSessionsCount`). | Quá 7 ngày → `400`; 1 HV đã được xếp sang lớp B trong thời gian lớp A đóng → HV đó được bỏ qua (`skippedStudentsCount`), không gây lỗi trùng lớp `ACTIVE`. |

---

### Nhóm 4: Vòng đời Ghi danh Học viên (Enrollment Lifecycle)

#### Sơ đồ Trạng thái Ghi danh (`EnrollmentStatus`)

```mermaid
stateDiagram-v2
  [*] --> ACTIVE : "Xếp lớp ban đầu / Thêm vào lớp / Nhập từ Chuyển lớp"
  ACTIVE --> TRANSFERRED : "Admin Chuyển sang lớp khác (1 transaction)"
  ACTIVE --> DROPPED : "Admin Rút / Bảo lưu HV khỏi lớp"
  ACTIVE --> COMPLETED : "Admin Kết thúc lớp"
  COMPLETED --> ACTIVE : "Admin Mở lại lớp trong <= 7 ngày (nếu HV chưa vào lớp mới)"
```

> **Bất biến cứng (`DEC-007`):** PostgreSQL Partial Unique Index `idx_unique_student_active_enrollment` trên `enrollments("student_id") WHERE "status" = 'ACTIVE'` bảo đảm **1 học viên tại 1 thời điểm có tối đa 1 bản ghi ghi danh `ACTIVE`**.

#### Bảng Vòng Đời Chi Tiết Từng Action — Nhóm 4

| Action | Actor & Guard | UI / Endpoint | Pre-condition & Validation | Transaction, Locking & State Transition | Side Effects & Notifications | Ca biên / Lỗi cần test |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **4.1 Xếp lớp ban đầu** | `ADMIN` | `/admin/students/pending` (`AssignInitialClassModal`)<br>`POST /students/:id/assign-initial-class` | HV phải ở `UserStatus.PENDING_CLASS`; lớp đích ở `UPCOMING`/`ACTIVE`; `enrolledAt` không ở tương lai. | Lock `classes` → `users` `FOR UPDATE` (tránh deadlock). Tạo `Enrollment` (`ACTIVE`), đổi `User.status = ACTIVE`, cập nhật cache `StudentProfile` (`currentClassId`, `assignedClass`, `enrolledAt`). | Ghi `SystemAuditLog` (`ASSIGN_INITIAL_CLASS`). Bắn `STUDENT_ENROLLED` cho HV. Giảm badge `"Chờ xếp lớp"` trên Sidebar Admin ngay lập tức. | 2 Admin bấm xếp HV này vào 2 lớp khác nhau cùng lúc → 1 người `200`, người kia `409 Conflict`. |
| **4.2 Thêm nhiều HV vào lớp** | `ADMIN` | `/admin/classes/[id]`<br>`POST /classes/:id/enrollments` | `1..100` HV/lần; lớp `UPCOMING`/`ACTIVE`; không HV nào `INACTIVE` hoặc đang có `Enrollment` `ACTIVE`; `enrolledDate` không ở tương lai. | Lock `classes` → `users` (sắp theo ID tăng dần chống deadlock) `FOR UPDATE`. Tạo `Enrollment` `ACTIVE` hàng loạt, cập nhật `User.status = ACTIVE` & `StudentProfile`. | Ghi `SystemAuditLog` (`CLASS_STUDENTS_ENROLLED`). Bắn `STUDENT_ENROLLED` cho từng HV. | Danh sách có 1 HV đang học lớp khác → rollback toàn bộ giao dịch (`409`). |
| **4.3 Chuyển lớp** | `ADMIN` | `/admin/classes/[id]` (`TransferStudentClassModal`)<br>`POST /classes/:id/enrollments/:studentId/transfer` | Lớp nguồn chưa kết thúc; lớp đích khác lớp nguồn và `UPCOMING`/`ACTIVE`; HV không `INACTIVE`, đang `ACTIVE` ở lớp nguồn; `transferDate` $\ge$ `enrolledDate` & không ở tương lai. | Lock 2 lớp theo thứ tự ID tăng dần `FOR UPDATE` → lock `user`. Đổi bản ghi cũ `ACTIVE` → `TRANSFERRED` (`leftDate = transferDate`), tạo bản ghi mới ở lớp đích `ACTIVE` (`enrolledDate = transferDate`), cập nhật `StudentProfile` sang lớp mới. **Giữ nguyên lịch sử lớp cũ.** | Ghi `SystemAuditLog` (`CLASS_STUDENT_TRANSFERRED`). Bắn `STUDENT_TRANSFERRED` cho HV. Bài tập/điểm danh lớp cũ không trộn vào lớp mới (`DEC-024`). | Bắn đồng thời 2 lệnh chuyển sang 2 lớp khác nhau → chỉ 1 thành công. HV không còn thấy lịch của lớp nguồn. |
| **4.4 Rút / Bảo lưu HV** | `ADMIN` | `/admin/classes/[id]` (`DropStudentClassModal`)<br>`POST /classes/:id/enrollments/:studentId/drop` | Lớp chưa kết thúc; HV đang `ACTIVE`; `leftDate` $\ge$ `enrolledDate` & không ở tương lai. | Đổi `Enrollment` → `DROPPED` (`leftDate`). Xóa cache `StudentProfile` (`assignedClass/currentClassId/enrolledAt = null`). Nếu HV thuần (không `INACTIVE`) → chuyển `User.status` về `PENDING_CLASS`. | Ghi `SystemAuditLog` (`CLASS_STUDENT_DROPPED`). Bắn `STUDENT_DROPPED` cho HV. HV mất quyền xem lịch, điểm danh, bài tập của lớp đó (`403` / ẩn khỏi `/student/schedule` & `/student/assignments`). | HV vừa bị rút khỏi lớp không nhận thông báo đổi lịch hoặc bài tập mới của lớp đó. |

---

### Nhóm 5: Lịch học, Buổi học & Điểm danh

#### Sơ đồ Trạng thái Buổi học (`LessonSession.status`)

```mermaid
stateDiagram-v2
  [*] --> SCHEDULED : "Sinh tự động (REGULAR) / Thêm tay (MANUAL) / Tạo bù (MAKEUP)"
  SCHEDULED --> COMPLETED : "Lưu điểm danh đủ 100% HV (AttendanceCrudService)"
  SCHEDULED --> CANCELLED : "Admin Hủy buổi (sessionNumber -> null) hoặc Tự hủy khi Kết thúc lớp"
  CANCELLED --> SCHEDULED : "Admin Mở lại lớp trong 7 ngày (với buổi bị tự hủy)"
```

#### Bảng Vòng Đời Chi Tiết Từng Action — Nhóm 5

| Action | Actor & Guard | UI / Endpoint | Pre-condition & Validation | Transaction, Locking & State Transition | Side Effects & Notifications | Ca biên / Lỗi cần test |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **5.1 Thêm buổi thủ công (`MANUAL`)** | `ADMIN` | `/admin/classes/[id]` hoặc `/admin/schedules`<br>`POST /classes/:id/sessions` | Lớp chưa `COMPLETED`/`ARCHIVED`. `startTime < endTime`. Không trùng giờ với buổi khác trong cùng lớp. Tổng buổi active $\le 200$. | Lock `classes FOR UPDATE`. Tạo `LessonSession` (`type: MANUAL`, `status: SCHEDULED`). Tăng `class.totalSessions` nếu `activeCount` vượt mức cũ. Đánh số lại toàn bộ buổi active & đồng bộ `expectedEndDate`. | Ghi `SessionChangeLog` (`ADD_MANUAL`). Trả kèm `scheduleConflictWarning` nếu trùng lịch GV. | Trùng giờ cùng lớp → `409`/`400`; vượt `200` buổi → `400`. |
| **5.2 Đổi lịch 1 buổi (`RESCHEDULE`)** | `ADMIN` | `/admin/schedules`, `/admin/classes/[id]`<br>`PATCH /sessions/:id/reschedule` | `reason` bắt buộc (không chấp nhận chỉ khoảng trắng). Ngày mới không ở quá khứ (`GMT+7`). Buổi phải đang `SCHEDULED`. Không trùng giờ buổi khác cùng lớp. | Lock `classes FOR UPDATE`. Cập nhật `sessionDate`, `startTime`, `endTime`, `isRescheduled = true`. Đánh số lại & sync `expectedEndDate`. | Ghi `SessionChangeLog` (`RESCHEDULE` kèm ngày/giờ cũ & mới). Bắn `SESSION_RESCHEDULED` tới GV & HV `ACTIVE`. | `TEACHER` gọi API → `403`; đổi buổi `COMPLETED`/`CANCELLED` → `400`; `reason = "   "` → `400`. |
| **5.3 Hủy buổi (`CANCEL`) & Tạo buổi bù (`MAKEUP`)** | `ADMIN` | `/admin/schedules`, `/admin/classes/[id]`<br>`POST /sessions/:id/cancel`, `POST /sessions/:id/makeup` | `cancel`: `reason` bắt buộc, buổi đang `SCHEDULED`; có thể kèm hoặc không kèm object `makeup` (`DEC-009`).<br>`makeup`: buổi gốc phải đang `CANCELLED` và chưa có `makeupReplacement`; ngày bù không ở quá khứ. | Lock `classes FOR UPDATE`. `cancel`: đổi sang `CANCELLED`, **`sessionNumber = null`**. Nếu hủy chính buổi bù (`MAKEUP`) → xóa `makeupForSessionId` để buổi gốc có thể tạo buổi bù khác! `makeup`: tạo buổi mới `type: MAKEUP, isMakeup: true, makeupForSessionId`. Đánh số lại buổi active & đồng bộ `expectedEndDate` (không cộng trùng tổng buổi). | Ghi `SessionChangeLog` (`CANCEL` / `ADD_MAKEUP`). Bắn `SESSION_CANCELLED` / `SESSION_MAKEUP_ADDED` tới GV & HV `ACTIVE`. | Hủy buổi không kèm `makeup` không tự sinh buổi bù; tạo buổi bù lần 2 cho 1 buổi đã có bù → `400`. |
| **5.4 Điểm danh & Sửa điểm danh ($T+2$)** | `TEACHER` (chủ nhiệm), `ADMIN` | `/teacher/schedules`, `/admin/schedules`, tab `Điểm danh` (`SessionAttendanceModal`)<br>`GET` & `PUT /sessions/:id/attendance` | Lớp chưa `COMPLETED`/`ARCHIVED`. Buổi không `CANCELLED` và ngày buổi học **không ở tương lai (`GMT+7`)**. Phải gửi **đủ 100% HV** hợp lệ tại ngày buổi học (`enrolledDate <= sessionDate <= leftDate`).<br>Nếu sửa điểm danh đã lưu: bắt buộc `reason`.<br>Nếu quá hạn **$T+2$ ngày (`GMT+7`)**: **chặn `TEACHER` (`403`)**, chỉ `ADMIN` sửa (`isAdminOverride = true`). | Lock `classes FOR UPDATE`. Insert/Update `AttendanceRecord` (`PRESENT` / `ABSENT` / `EXCUSED`). Chuyển buổi học sang `SessionStatus.COMPLETED` (`attendanceMarkedById`, `attendanceMarkedAt`). | Nếu có thay đổi bản ghi cũ → ghi `AttendanceAuditLog` (lưu `previousStatus`, `newStatus`, `reason`, `isAdminOverride`). Cập nhật ngay Ma trận điểm danh (`/classes/:id/attendance/matrix`) & `/attendance/me` (tính cảnh báo vắng $\ge 30\%$). | Điểm danh thiếu 1 HV → `400`; sửa không nhập lý do → `400`; GV sửa buổi ngày $T-3$ `GMT+7` → `403`; `GET /sessions/:id` của HV trả `attendanceSummary: null`. |

---

### Nhóm 6: Ngân hàng Câu hỏi & Import Đề Word/PDF

#### Sơ đồ Trạng thái Đề thi (`AssessmentStatus`)

```mermaid
stateDiagram-v2
  [*] --> DRAFT : "Tạo thủ công / Import .docx or .pdf / Nhân bản (Duplicate)"
  DRAFT --> DRAFT : "Thêm, sửa, xóa, sắp xếp câu hỏi / Duyệt needsReview / Upload Media"
  DRAFT --> PUBLISHED : "Phát hành (khi >= 1 câu, <= giới hạn, 0 câu needsReview)"
  PUBLISHED --> PUBLISHED : "Giao bài cho lớp (Read-only, 409 nếu sửa/xóa)"
  PUBLISHED --> DRAFT : "Nhân bản sâu (Duplicate) tạo bản sao mới"
```

#### Bảng Vòng Đời Chi Tiết Từng Action — Nhóm 6

| Action | Actor & Guard | UI / Endpoint | Pre-condition & Validation | Transaction, Locking & State Transition | Side Effects & Notifications | Ca biên / Lỗi cần test |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **6.1 Tạo đề thủ công / Xem danh sách** | `ADMIN`, `TEACHER` *(GV chỉ sửa đề mình tạo)* | `/teacher/assessments`<br>`POST /assessments`, `GET /assessments` | `title` non-empty, `course.isActive = true`. | `courses FOR SHARE`. Tạo `Assessment` ở trạng thái `DRAFT`, `durationMinutes` theo preset hoặc tùy chỉnh (`HOMEWORK: null`, `MINI_TEST: 15`, `MIDTERM: 45`, `FINAL: 60`). | Ghi nhận `createdById`. List trả về `assignedClassCount` thực tế. | Chọn khóa học ngừng hoạt động → `400`; `STUDENT` / `SUPERADMIN` thuần → `403`. |
| **6.2 Import Đề Word / PDF** | `ADMIN`, `TEACHER` | `/teacher/assessments` (`ImportUploadPane`)<br>`POST /assessments/import` | Multipart `file` $\le 20\text{MB}$ (chỉ `.docx` / `.pdf`, **chặn `.doc`**). Kiểm tra magic bytes tệp & kiểm tra magic bytes ảnh nhúng trong `.docx` (`PNG`/`JPEG` $\le 5\text{MB}$, bỏ qua EMF/WMF nội bộ Word, từ chối file giả mạo `400`). Khóa học `isActive = true`. | Lưu file gốc lên đĩa (`originalStorageKey`) & ảnh trích xuất (`MediaAsset`), parse tạo `Assessment (DRAFT)` + danh sách `Question` (câu chưa đủ tin cậy gắn `needsReview = true`). | Giao diện chuyển sang `ImportReviewPane` hiển thị 2 cột: bên trái xem đề gốc (`GET /assessments/:id/original`), bên phải duyệt từng câu. | Đổi đuôi `.txt`/`.exe` thành `.pdf`/`.docx` → `400`; ảnh giả mạo trong `.docx` → `400`. |
| **6.3 Thêm / Sửa / Sắp xếp / Xóa Câu hỏi (7 dạng)** | `ADMIN`, `TEACHER` (chủ đề) | `/teacher/assessments` (`AssessmentEditor` / `ImportReviewPane`)<br>`POST`, `PATCH`, `DELETE`, `PUT .../questions/reorder` | Đề phải `DRAFT` và `!isLocked` (`409` nếu đã `PUBLISHED`). `points <= 1000`. Validate chặt theo `QuestionSchemaPolicy` cho **7 loại**: `SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `FILL_BLANK`, `ORDERING` (ghép được từ các `tokens` sang `correctSentence`), `ESSAY`, `LISTENING` (bắt buộc `mediaId`, `maxListens` `1..20`), `IMAGE_BASED` (ảnh đề hoặc $\ge 2$ phương án ảnh). | Lock `assessments FOR UPDATE`. `PATCH` câu hỏi: nếu chỉ sửa `prompt`/`points` thì giữ nguyên `needsReview`; chỉ tắt `needsReview` khi gửi `needsReview: false` hoặc sửa `payload`. `reorder` cập nhật `position` trong 1 transaction. | Nút `Xem thử (Preview)` cho HV ẩn đáp án & xáo trộn từ câu `ORDERING`. | Đề `PUBLISHED` gọi sửa/xóa câu → `409`; GV khác sửa đề → `403`; thêm nhiều phương án rồi xóa giữa không bị trùng ID phương án. |
| **6.4 Upload & Stream Media** | `ADMIN`, `TEACHER` (tải lên); thêm `STUDENT` đã giao bài khi làm/xem lại | `POST` & `GET /assessments/:id/media` | Đề `DRAFT` mới được upload. Magic bytes: `PNG`/`JPEG` $\le 5\text{MB}$, `MP3`/`WAV`/`M4A` $\le 20\text{MB}$. | Lưu đĩa & tạo `MediaAsset` gắn `assessmentId`. | Tự động liên kết `mediaId` vào câu `LISTENING` / `IMAGE_BASED`. | File > ngưỡng hoặc sai magic bytes → `400`. |
| **6.5 Phát hành Đề (`Publish`)** | `ADMIN`, `TEACHER` (chủ đề) | Nút `Phát hành`<br>`POST /assessments/:id/publish` | Đề đang `DRAFT` & `!isLocked`. Có từ `1` đến `MAX_ASSESSMENT_QUESTIONS` câu. **Không còn câu nào `needsReview = true`**. Mọi câu `ESSAY` phải có `sampleAnswer` hoặc `rubric`. Validate lại `schemaPolicy` từng câu. | Lock `assessments FOR UPDATE`. Dọn sạch các `MediaAsset` mồ côi (không câu nào tham chiếu) cả DB lẫn file trên đĩa. Đổi `status = PUBLISHED`. | Đề từ lúc này chỉ đọc (chỉ có thể `Giao bài` hoặc `Nhân bản`). | Còn 1 câu `needsReview = true` → nút khóa & API trả `400`; câu `ESSAY` thiếu cả mẫu và rubric → `400`. |
| **6.6 Nhân bản (`Duplicate`) & Xóa (`Remove`)** | `ADMIN`, `TEACHER` | `POST /assessments/:id/duplicate`, `DELETE /assessments/:id` | `duplicate`: bất kỳ đề nào user có quyền xem (`DRAFT`/`PUBLISHED`).<br>`remove`: chỉ đề `DRAFT` và `!isLocked` (`409` nếu `PUBLISHED`). | `duplicate`: nhân bản sâu file gốc, mọi `MediaAsset`, remapping `mediaId` trong `payload`, tạo đề mới `(bản sao)` ở trạng thái `DRAFT`.<br>`remove`: xóa `MediaAsset`, `Question`, `Assessment` và xóa file vật lý trên đĩa. | Đề nhân bản mới thuộc về người bấm nhân bản (`createdById = actor.id`). | Xóa đề đã phát hành → `409`. |

---

### Nhóm 7: Giao bài, Phòng thi Real-Time & Vòng đời Nộp bài

#### Sơ đồ Trạng thái Bài nộp (`SubmissionStatus`)

```mermaid
stateDiagram-v2
  [*] --> IN_PROGRESS : "HV Start bài (attempt #1) hoặc GV Mở lại (attempt #N+1)"
  IN_PROGRESS --> SUBMITTED_WAITING : "HV Nộp tay / Autosave hết giờ / Hết hạn khi GV mở Tracker"
  SUBMITTED_WAITING --> AUTO_GRADED_PENDING_REVIEW : "Chạy Auto-grade (nếu 100% câu khách quan)"
  SUBMITTED_WAITING --> GRADED : "GV Xác nhận điểm (Bước 1 — mọi câu tự luận đã chấm)"
  AUTO_GRADED_PENDING_REVIEW --> GRADED : "GV Xác nhận điểm (Bước 1)"
  [*] --> GRADED : "GV Ghi 0 điểm quá hạn chưa nộp (submittedAt = null)"
  GRADED --> RETURNED : "GV Công bố điểm (Bước 2 — HV mới thấy điểm)"
  SUBMITTED_WAITING --> SUPERSEDED : "GV Mở lại lượt nộp (Reopen)"
  AUTO_GRADED_PENDING_REVIEW --> SUPERSEDED : "GV Mở lại lượt nộp (Reopen)"
  GRADED --> SUPERSEDED : "GV Mở lại lượt nộp (Reopen)"
  RETURNED --> SUPERSEDED : "GV Mở lại lượt nộp (Reopen)"
```

> **Bất biến cứng:** PostgreSQL Partial Unique Index `idx_unique_active_submission_per_student` bảo đảm mỗi cặp `(classAssignmentId, studentId)` chỉ có **tối đa 1 bản ghi `Submission` với `status <> 'SUPERSEDED'`**.

#### Bảng Vòng Đời Chi Tiết Từng Action — Nhóm 7

| Action | Actor & Guard | UI / Endpoint | Pre-condition & Validation | Transaction, Locking & State Transition | Side Effects & Notifications | Ca biên / Lỗi cần test |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **7.1 Giao bài cho lớp (`Assign`)** | `ADMIN`, `TEACHER` (chủ nhiệm từng lớp) | Modal `Giao bài` ở `/teacher/assessments`<br>`POST /assessments/:assessmentId/assign` | Đề phải `PUBLISHED`. `dueAt` phải có múi giờ ISO-8601 và ở tương lai. Lớp phải cùng `courseId` với đề & GV có quyền trên từng lớp. Nếu gắn `sessionId`: chỉ giao 1 lớp & buổi học không `CANCELLED`. | Lock `assessments FOR UPDATE` → lock các `classes` theo thứ tự ID `FOR UPDATE`. Tạo `ClassAssignment` với `effectiveDurationMinutes = assessment.durationMinutes`. | Ghi `SystemAuditLog` (`ASSESSMENT_ASSIGNED`). Bắn `ASSIGNMENT_ASSIGNED` tới HV đang `ACTIVE` (không gửi HV `DROPPED`/tác giả). | Giao cho lớp khác khóa HSK → `400`; giao đề `DRAFT` → `400`; `dueAt` quá khứ → `400`. |
| **7.2 Bắt đầu / Tiếp tục làm bài (`Start`)** | `STUDENT` (đang `ACTIVE`/`COMPLETED`, không `DROPPED`, lớp phải `UPCOMING`/`ACTIVE`) | `/student/assignments/[id]`<br>`POST /assignments/:assignmentId/submissions/start` | Nếu chưa có bản nộp: từ chối nếu đã quá `dueAt`. Nếu đã có bản nộp `status !== IN_PROGRESS` → `409 Conflict`. | Lock `classes FOR SHARE` → `class_assignments FOR SHARE` → `submissions FOR UPDATE`. Tạo hoặc tải `Submission (IN_PROGRESS)`, khởi tạo `remainingSeconds = duration * 60` (nếu có). | **Zero-Leak Sanitization:** xóa sạch đáp án đúng, rubric, sampleAnswer, explanation; xáo trộn từ câu `ORDERING` ổn định theo HMAC-SHA256 `(submissionId, questionId)`. | Lớp đã `COMPLETED` hoặc HV `DROPPED` → `403`; mở lại bài đã nộp → `409`. |
| **7.3 Lưu nháp, Đếm giờ & Nghe Audio (`Autosave`)** | `STUDENT` | Phòng thi `StudentExamRunner`<br>`PATCH .../submissions/autosave` & `GET .../media/:mediaId` | Rate limit **30 req / 60s** (`autosave` hoặc `exam-timer`). Kiểm tra `submissionId` khớp lượt active và `revision` khớp DB (chống ghi đè đa tab). Kiểm tra `audioPlayCount <= maxListens` (`GREATEST` trên DB & sync ngay khi bấm Play để **chống F5 reset lượt nghe**). | Lock `submissions FOR UPDATE`. `tickSubmissionTimer` tính thời gian chạy theo wall-clock lease giữa các tab. Nếu phát hiện **hết giờ (`remainingSeconds <= 0`) hoặc quá `effectiveDueAt + 60s` (`SUBMIT_GRACE_MS`)**: tự động chạy `autoSubmitExpiredSubmission` (`autoSubmitted = true`, `status = SUBMITTED_WAITING`) ngay trong transaction! | Lưu `localStorage` fallback khi offline; đồng bộ tab qua `storage` event. Nếu tự nộp hết giờ → bắn/gom `SUBMISSION_PENDING_GRADING` cho GV (dùng `pg_advisory_xact_lock` chống mất số đếm khi nộp đồng loạt). | F5 sau khi nghe hết 2/2 lượt audio → nút nghe vẫn khóa `2/2`; mở 2 tab cùng sửa → kiểm soát `revision` không mất dữ liệu; spam >30 lần/phút → `429`. |
| **7.4 Nộp bài chính thức 1 lượt (`Submit`)** | `STUDENT` | Nút `Nộp bài` + Modal xác nhận<br>`POST .../submissions/submit` | Rate limit **10 req / 60s**. Bản nộp phải `IN_PROGRESS`. Cho phép trễ tối đa ân hạn **`60s`** (`SUBMIT_GRACE_MS`) sau `effectiveDueAt` khi bấm nộp tay; quá 60s bị từ chối trừ `autoSubmitted = true`. | Lock `submissions FOR UPDATE`. Lưu nốt đáp án cuối, chạy `ensureObjectiveAnswersScoredTx` chấm ngay phần khách quan (`autoScore`), đóng timer (`timerLeaseUntil = null`), đổi `status = SUBMITTED_WAITING`, `submittedAt = now`. | Bắn/gom `SUBMISSION_PENDING_GRADING` cho GV (`"N bài nộp '...' đang chờ chấm"`). Đóng khả năng sửa bài. | Bấm nộp 2 lần song song / 5 requests đồng thời → 1 `200`, còn lại `409 Conflict`. |
| **7.5 Xem bài đã nộp (`View Submitted`)** | `STUDENT` | `/student/assignments/[id]?mode=review`<br>`GET .../submissions/me` | Bài phải không còn `IN_PROGRESS` (nếu bản nháp đã quá hạn khi học viên mở xem → tự chốt nộp trước rồi mới trả kết quả xem). | Đọc bản nộp mới nhất `status <> SUPERSEDED`. | **Cổng Zero-Leak:** Khi `status !== RETURNED` chỉ hiện trạng thái *"Bài đã nộp — Đang chờ giáo viên chấm và công bố điểm"*, ẩn 100% điểm, đúng/sai, đáp án đúng, giải thích, nhận xét & gợi ý AI. Chỉ mở full review (kèm `<audio>`/`<img>`) khi `status === RETURNED`. | HV cố gọi API `/submissions/me` khi bài đang `GRADED` → tuyệt đối không có `totalScore`/`autoScore`/`correctAnswer`. |
| **7.6 Mở lại lượt nộp (`Reopen`)** | `ADMIN`, `TEACHER` (chủ nhiệm) | Tab tracker hoặc Grading Tracker<br>`POST /submissions/:submissionId/reopen` | `reason` bắt buộc (non-empty). Chỉ mở lại được bài đang ở `SUBMITTED_WAITING`, `AUTO_GRADED_PENDING_REVIEW`, `GRADED`, hoặc `RETURNED`. Lớp phải đang mở. Có thể truyền `newDueAt` (tương lai) làm `dueAtOverride` gia hạn riêng cho HV đó. | Lock `classes FOR SHARE` → `class_assignments FOR UPDATE` → `submissions FOR UPDATE`. Đổi lượt cũ sang `SUPERSEDED` (bảo toàn lịch sử & điểm cũ), ghi `SubmissionReopenLog`, tạo **`Attempt #N+1`** (`IN_PROGRESS`, reset `elapsedSeconds = 0`, reset timer, gắn `dueAtOverride`) và **sao chép sẵn đáp án + `audioPlayCount` từ lượt cũ** (xóa sạch điểm/nhận xét cũ). | Ghi `SystemAuditLog`. Bắn `SUBMISSION_REOPENED` cho HV. Nếu `newDueAt` nằm trong 24h → scheduler nhắc hạn vẫn kích hoạt bình thường nhờ `dedupKey` gắn `effectiveDueAt`. | Mở lại bài đang `IN_PROGRESS` → `400`; mở lại khi thiếu `reason` → `400`; HV vào lại thấy `"Lần làm 2"` với đáp án cũ điền sẵn. |

---

### Nhóm 8: Chấm điểm, AI Zero-PII & Công bố Điểm 2 Bước

#### Bảng Vòng Đời Chi Tiết Từng Action — Nhóm 8

| Action | Actor & Guard | UI / Endpoint | Pre-condition & Validation | Transaction, Locking & State Transition | Side Effects & Notifications | Ca biên / Lỗi cần test |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **8.1 Chấm tự động (`Auto-Grade`)** | `ADMIN`, `TEACHER` | `/teacher/assignments/[assignmentId]/grading`<br>`POST /submissions/:submissionId/auto-grade` | Bài đã nộp (không `IN_PROGRESS`/`SUPERSEDED`), chưa `GRADED`/`RETURNED` (`409`). | Lock `classes FOR SHARE` → `submissions FOR UPDATE`. Áp dụng `auto-grading.policy.ts`: multi-select `(đúng - sai) * P / K` sàn `0` làm tròn `0.25`; điền từ/sắp xếp chuẩn hóa `NFKC` + gộp space + bỏ dấu cuối câu (`.。!！?？`) + optional `pinyinSensitive`. Nếu bài không có `ESSAY` → chuyển `AUTO_GRADED_PENDING_REVIEW` và điền nháp `totalScore = autoScore`. | Ghi `SystemAuditLog` (`SUBMISSION_AUTO_GRADED`). **Không bao giờ** tự nhảy sang `RETURNED`. | Chọn dư 1 đáp án sai trong câu multi-select bị trừ tương ứng; câu 0 điểm không âm. |
| **8.2 AI Gợi ý chấm Tự luận (`Single` / `Batch`)** | `ADMIN`, `TEACHER` | Modal chấm bài hoặc `#btn-batch-ai-grade`<br>`POST /submissions/:id/ai-grade`, `POST /assignments/:id/ai-grade` | AI phải đang bật và có API Key. Bài phải có câu `ESSAY` và chưa `GRADED`/`RETURNED`. Batch tối đa **20 bài/lượt**. **Zero-PII Gate bắt buộc:** payload gửi từ frontend (`reviewedInput`) phải qua duyệt từng câu và qua `sanitizeAndVerifyEssayDraftInput` (chặn email, SĐT, ngày sinh, tên học viên kể cả chuỗi Unicode NFKC). | Gọi LLM bên ngoài transaction (timeout ngân sách riêng, concurrency 4). Sau khi có kết quả, khóa `submissions FOR UPDATE` (nếu trạng thái đổi sang `GRADED` trong lúc AI chạy → hủy lưu `409`). Lưu `aiSuggestedPoints` (clamp `0..points`, bội `0.25`) và `aiFeedback`; đặt `gradingStatus = AI_DRAFT_READY`. | Ghi `SystemAuditLog` (`SUBMISSION_AI_SUGGESTED`). Chỉ là **nháp tham khảo nội bộ** — **không cộng vào điểm thật** cho tới khi GV bấm áp dụng/chấm tay, và **không bao giờ** lộ sang HV. | Nội dung bài làm chứa tên học viên hoặc SĐT chưa khử → API từ chối `400` yêu cầu duyệt lại hoặc chấm tay; batch > 20 bài → `400`. |
| **8.3 GV Chấm tay (`Manual Grade`)** | `ADMIN`, `TEACHER` | `SubmissionGradingModal`<br>`PATCH /submissions/:submissionId/manual-grade` | Bài chưa `GRADED`/`RETURNED`. Mọi điểm nhập phải hợp lệ (`0 <= score <= question.points`, bội số **`0.25`**). Kiểm tra optimistic concurrency (`previousEarnedPoints`, `previousTeacherComment`, `previousTeacherFeedback`). | Lock `submissions FOR UPDATE`. Upsert `SubmissionAnswer.earnedPoints` (`teacherEdited = true`), `teacherComment`, `Submission.teacherFeedback`, cập nhật `totalScore` tạm. | Điểm chưa hiển thị sang học viên. | Nhập `1.3` (không chia hết `0.25`) hoặc điểm > `points` → `400`; 2 GV sửa cùng lúc → conflict optimistic concurrency. |
| **8.4 Ghi `0 điểm` Quá hạn chưa nộp** | `ADMIN`, `TEACHER` | Tab `Quá hạn chưa nộp` (`/grading`)<br>`POST /assignments/:assignmentId/overdue-zero` | Hiện tại **`now > assignment.dueAt`**. Đầu tiên hệ thống tự chốt nộp các bản nháp `IN_PROGRESS` đã quá hạn (`submitExpiredDrafts`). Chỉ tác động HV thuộc diện giao bài mà **chưa từng tạo attempt nào**. | Lock `classes` → `class_assignments` → `submissions`. Tạo bản ghi `Submission` (`submittedAt = null`, `status = GRADED`, `gradingStatus = GRADED`, `autoScore = 0`, `totalScore = 0`), tạo `SubmissionAnswer` `0` điểm và ghi `GradeAuditLog`. | Ghi `SystemAuditLog` (`OVERDUE_ZERO_RECORDED`). Không tự công bố `RETURNED` cho tới khi GV bấm Công bố điểm; với `HOMEWORK` không cộng vào `homeworkSubmittedCount`, nhưng sau khi `RETURNED` vẫn tính vào TB tham khảo & điểm thành phần kiểm tra. | Bấm trước `dueAt` → `400`; chọn HV đã có bài nộp/nháp → `409`. |
| **8.5 Bước 1: Xác nhận điểm (`Confirm -> GRADED`)** | `ADMIN`, `TEACHER` | `#btn-confirm-grade` / `#btn-confirm-all-grades`<br>`POST /submissions/:id/confirm-grade`, `POST /assignments/:id/confirm-grades` | Bài phải ở `SUBMITTED_WAITING` hoặc `AUTO_GRADED_PENDING_REVIEW`. **Tất cả câu tự luận `ESSAY` phải đã có `earnedPoints`** (nếu chưa chấm tay, bài đơn báo `400`, batch sẽ bỏ qua đưa vào `skippedUngradedIds`). | Lock `classes FOR SHARE` → `submissions FOR UPDATE`. Chấm nốt khách quan nếu thiếu, tính `totalScore`, đặt `status = GRADED`, `gradingStatus = GRADED`, `gradedAt = now`, `gradedById = actor.id`. | Ghi `SystemAuditLog`. **Zero-Leak tuyệt đối:** **0 thông báo** gửi cho HV, **0 dữ liệu** lọt sang `/student/assignments/[id]`, `/student/results`, `/student/overview`. | Còn 1 câu `ESSAY` trống điểm → bị chặn xác nhận; HV gọi API `/published-result` & `/progress/me` vẫn không thấy bài này. |
| **8.6 Bước 2: Công bố điểm (`Publish -> RETURNED`)** | `ADMIN`, `TEACHER` | `#btn-publish-confirmed-grades`<br>`POST /assignments/:assignmentId/publish-grades` | Phải có ít nhất 1 bài đang ở trạng thái **`GRADED`** (bị chặn `400` nếu cố công bố bài chưa `GRADED`). Học viên quá hạn chưa nộp (chưa bị ghi `0 điểm`) không bị công bố nhầm. | Lock `classes` → `class_assignments` → `submissions`. Chuyển `GRADED` → `RETURNED`, gán `returnedAt = now`. | Ghi `SystemAuditLog` (`ASSIGNMENT_GRADES_PUBLISHED`). Bắn **`GRADE_PUBLISHED`** (`dedupKey: grade_pub:<submissionId>`) tới từng HV được công bố. Điểm lập tức hiển thị ở `/student/assignments/[id]?mode=review`, `/student/results`, `/student/overview` & `/classes/:id/progress`. | Công bố khi chưa có bài nào `GRADED` → `400`; chỉ 3/5 HV đã `GRADED` → chỉ 3 HV đó chuyển `RETURNED` & nhận thông báo. |
| **8.7 Chỉnh sửa điểm sau xác nhận / công bố (`Adjust Grade`)** | `ADMIN`, `TEACHER` | `#btn-open-adjust-grade`<br>`PATCH /submissions/:submissionId/adjust-grade` | Bài đang `GRADED` hoặc `RETURNED`. **Bắt buộc nhập `reason` (non-empty)**. Điểm câu hỏi bội `0.25` trong `0..points`. Khớp optimistic lock (`previousEarnedPoints`, ...). | Lock `submissions FOR UPDATE`. Cập nhật điểm câu hỏi, tính lại `totalScore`, ghi bất biến từng thay đổi vào **`GradeAuditLog`** (`oldScore`, `newScore`, `reason`, `actorId`). Nếu đang `RETURNED`: cập nhật `gradeUpdatedAt = now`. | Ghi `SystemAuditLog` (`SUBMISSION_GRADE_ADJUSTED`). Nếu `GRADED`: không bắn thông báo. Nếu `RETURNED`: bắn **`GRADE_UPDATED`** cho HV và UI học viên hiện huy hiệu `"Đã cập nhật dd/mm/yyyy"`. | Thiếu `reason` → `400`; sửa khi bài đang `SUBMITTED_WAITING` → `400`; 2 người sửa đè nhau → `409`. |

---

### Nhóm 9: Tiến độ Học tập & Hệ thống Thông báo In-App

#### Danh mục Đầy đủ 14 Loại Thông báo In-App (`NotificationType`)

| # | `NotificationType` | Sự kiện kích hoạt | Người nhận (`!= actorId`) | `linkPath` đích | Cơ chế chống trùng / gom nhóm |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 1 | `NEW_STUDENT_PENDING_CLASS` | HV tự đăng ký mới | Toàn bộ `ADMIN` đang `ACTIVE` | `/admin/students/pending` | `dedupKey: pending_student:<studentId>` |
| 2 | `STUDENT_ENROLLED` | Admin xếp lớp lần đầu / thêm vào lớp | HV được xếp | `/student/overview` | Dispatch trực tiếp |
| 3 | `STUDENT_TRANSFERRED` | Admin chuyển lớp cho HV | HV được chuyển | `/student/overview` | Dispatch trực tiếp |
| 4 | `STUDENT_DROPPED` | Admin rút/bảo lưu HV khỏi lớp | HV bị rút | `/student/overview` | Dispatch trực tiếp |
| 5 | `TEACHER_ASSIGNED_CLASS` | Tạo lớp hoặc bàn giao GV mới | GV được phân công | `/teacher/classes/<classId>` | Dispatch trực tiếp |
| 6 | `SESSION_RESCHEDULED` | Admin đổi lịch 1 buổi | GV lớp & HV `ACTIVE` *(trừ `DROPPED`)* | `/teacher/schedules` hoặc `/student/schedule` | Dispatch trực tiếp |
| 7 | `SESSION_CANCELLED` | Admin hủy 1 buổi | GV lớp & HV `ACTIVE` | `/teacher/schedules` hoặc `/student/schedule` | Dispatch trực tiếp |
| 8 | `SESSION_MAKEUP_ADDED` | Admin tạo buổi bù | GV lớp & HV `ACTIVE` | `/teacher/schedules` hoặc `/student/schedule` | Dispatch trực tiếp |
| 9 | `ASSIGNMENT_ASSIGNED` | Giao bài cho lớp | HV `ACTIVE` | `/student/assignments/<id>` | `dedupKey: assign:<id>` |
| 10 | `ASSIGNMENT_DUE_SOON` | Bài còn $\le 24\text{h}$ tới hạn & HV chưa nộp | HV `ACTIVE` chưa có bài nộp xong | `/student/assignments/<id>` | `dedupKey: due_soon:<id>:<effectiveDueAtMs>` *(hỗ trợ cả gia hạn reopen)* |
| 11 | `SUBMISSION_REOPENED` | GV/Admin mở lại lượt nộp | HV được mở lại | `/student/assignments/<id>` | Dispatch trực tiếp |
| 12 | `SUBMISSION_PENDING_GRADING` | HV nộp bài (hoặc hết giờ tự nộp) | GV phụ trách lớp | `/teacher/assignments/<id>/grading` | **Atomic Upsert (`pg_advisory_xact_lock` + `ON CONFLICT`)**: gom thành 1 dòng `"N bài nộp đang chờ chấm"`, tự bật lại chưa đọc |
| 13 | `GRADE_PUBLISHED` | Bước 2 Công bố điểm (`RETURNED`) | HV được công bố *(chỉ sau `RETURNED`)* | `/student/assignments/<id>?mode=review` | `dedupKey: grade_pub:<submissionId>` |
| 14 | `GRADE_UPDATED` | Sửa điểm khi bài đang `RETURNED` | HV của bài đó | `/student/assignments/<id>?mode=review` | Dispatch trực tiếp |

#### Bảng Vòng Đời Các Action — Nhóm 9

| Action | Actor & Guard | UI / Endpoint | Pre-condition & Validation | Transaction & Cơ chế thực thi | Side Effects & Edge Cases |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **9.1 Tính Tiến độ & Kết quả Học tập** | HV (`/progress/me`), GV/Admin (`/classes/:id/progress`), Admin (`/progress/admin-overview`) | `/student/overview`, `/student/results`, Tab `Tiến độ & Kết quả`, `/admin/overview` | `SUPERADMIN` thuần nhận `403`. `STUDENT` truyền `classId` lớp khác → `403`. `TEACHER` xem lớp không phụ trách → `403`. | Chống N+1 bằng truy vấn lô (`groupBy`/`findMany`). Chỉ lấy bài `RETURNED` cho điểm thành phần & tổng kết. Tách riêng BTVN (`HOMEWORK`). | Chốt chặn: bài ở `GRADED` tuyệt đối không vào TB thành phần/tổng kết; GV lớp mới không thấy điểm lớp cũ (`DEC-024`). |
| **9.2 Quét nhắc hạn 24h (`Due-Soon`)** | Hệ thống tự động | Scheduler mỗi **15 phút** (`.unref()`) + kiểm tra lười khi `STUDENT` gọi `GET /notifications` (throttle `55s`) | Lớp `UPCOMING`/`ACTIVE`, HV `ACTIVE`, bài chưa nộp (`NOT_STARTED` hoặc `IN_PROGRESS`), `now < effectiveDueAt <= now + 24h`. | Chèn với `dedupKey: due_soon:<assignmentId>:<effectiveDueAtMs>` + `skipDuplicates: true` nhờ Partial Unique Index `idx_notifications_recipient_dedup_key`. | Không bắn lặp khi đã gửi cùng mốc hạn; tự gửi lại nếu GV gia hạn `dueAtOverride` mới rơi vào cửa sổ 24h. |
| **9.3 Polling & Hiển thị Chuông** | `ADMIN`, `TEACHER`, `STUDENT` *(ẩn với thuần `SUPERADMIN`)* | `NotificationBellPopover` trên `PortalTopbar`<br>`GET /notifications/unread-count`, `GET /notifications` | `GET /unread-count` gắn **`@SkipActivityTouch()`** để không làm mới `lastActivityAt` (bảo toàn Idle Timeout 60p). Polling **60s** chỉ chạy khi tab hiển thị (`visibilityState === 'visible'`) & không mở `IdleTimeoutWarningModal`. `page <= 10000`, `limit <= 50`. | Kiểm tra quyền, lọc đúng `recipientId = actor.id`. Popover hiển thị tab `Tất cả` / `Chưa đọc`, nút `Tải thêm` (20 mục/trang). | Khi `unreadCount` tăng hoặc click thông báo trùng trang đang mở → phát `webedu:notifications-changed` làm mới ngay bảng dữ liệu trên 7 trang đang mở mà không cần F5. |
| **9.4 Đánh dấu Đã đọc & An toàn Điều hướng** | `ADMIN`, `TEACHER`, `STUDENT` | Click dòng thông báo / `Đánh dấu tất cả đã đọc`<br>`PATCH /notifications/:id/read`, `POST /notifications/read-all` | `markAsRead` bắt buộc `where: { id, recipientId: actor.id }` → nếu thuộc user khác trả `404` (chống IDOR). DB `CHECK` constraint `notifications_link_path_safe_check` chặn `//`, `/\`, control chars chống Open Redirect. | Cập nhật nguyên tử `isRead = true, readAt = now` (ràng buộc `notifications_read_consistency_check`). | Popover đóng, giảm badge ngay (optimistic UI + abort stale request), `router.push(linkPath)`. |
| **9.5 Dọn lưu trữ tự động (`Retention`)** | Hệ thống tự động | Scheduler mỗi **1 giờ** (`.unref()`) | Đã đọc (`isRead = true`): quá **90 ngày**.<br>Chưa đọc (`isRead = false`): quá **180 ngày**. | Xóa theo batch `LIMIT 1000` để không lock bảng `notifications`. | Giữ bảng gọn nhẹ khi chạy lâu dài. |

---

## 4. Phần III — Bộ Kịch Bản Kiểm Thử Đầy Đủ Theo Module (M1 → M10)

> Dùng bảng dưới đây để test lần lượt theo từng module hoặc kiểm thử hồi quy sau thay đổi. Các nhóm kịch bản `M1–M5` tiếp nối bộ test đã liệt kê trong [`TEST_SCENARIOS_COMPREHENSIVE.md`](./TEST_SCENARIOS_COMPREHENSIVE.md) và mở rộng trọn vẹn `M6–M10`.

| Mã | Module | Kịch bản kiểm thử trọng tâm | Kết quả kỳ vọng chuẩn |
| :--- | :--- | :--- | :--- |
| **M1-01** | Auth & Profile | Đăng ký `<12` tuổi / `12–15` tuổi (cần checkbox cha mẹ + OTP SMTP) / `>=16` tuổi | `<12` chặn cứng; `12–15` lưu `GuardianConsent` bất biến; redirect `/login?registered=1` |
| **M1-02** | Auth & Profile | Nhập sai pass 5 lần → Khóa 15p; Quên & Reset pass; Idle timeout phút 55/60 | Lần 5/6 khóa `403`; token reset dùng 1 lần; phút 55 hiện modal, phút 60 đá về `/login?reason=idle_timeout` |
| **M1-03** | Auth & Profile | HV `<16` tự đổi email ở `/profile`; HV `>=16` đổi email qua OTP; đổi `fullName` | `<16` khóa đổi email (`403`); `>=16` cần pass + OTP; đổi tên cập nhật ngay lên Topbar & Sidebar |
| **M2-01** | Admin & SA | `SUPERADMIN` thuần truy cập hệ thống & cấu hình Brand / AI / User / Role | Không thấy chuông, không có `403` ngầm, chặn `403` khi mở URL học vụ; khóa SA cuối bị chặn `409`; đổi Brand đồng bộ SPA; AI Key bị mask |
| **M2-02** | Nhân sự & HV | Vô hiệu hóa GV đang dạy lớp active; vô hiệu hóa HV `PENDING_CLASS` | GV bị chặn `409` kèm modal danh sách lớp (`Esc` đóng được); HV `PENDING_CLASS` cập nhật ngay badge Sidebar `Chờ xếp lớp` |
| **M3-01** | Khóa & Lớp | Sửa tỷ trọng khóa học (`!= 100%` vs `= 100%`); Preview & Tạo lớp; Đổi GV; Kết thúc & Mở lại lớp | Tổng `!= 100%` bị chặn; tạo lớp sinh đủ buổi & cảnh báo trùng lịch GV; `startDate` khóa sau khi điểm danh; Mở lại `<= 7 ngày` khôi phục lớp & buổi tự hủy |
| **M3-02** | Ghi danh | Xếp lớp song song 2 tab cho 1 HV; Chuyển lớp; Rút lớp | Partial Unique Index chỉ cho 1 lớp `ACTIVE` (`409` request thứ 2); Chuyển/Rút bảo toàn lịch sử; HV `DROPPED` mất quyền xem lịch/bài tập lớp |
| **M4-01** | Lịch & Điểm danh | Đổi lịch, Hủy buổi không/có bù, Tạo bù; Điểm danh thiếu HV; Sửa điểm danh trong & sau $T+2$ GMT+7 | Đánh lại `sessionNumber` & `expectedEndDate`; Điểm danh đủ 100% mới chuyển `COMPLETED`; quá $T+2$ GV bị `403`, Admin override cần lý do; vắng $\ge 30\%$ bật cờ cảnh báo |
| **M5-01** | Ngân hàng Đề | Import `.docx`/`.pdf` (thử `.doc`/ảnh giả); Biên tập 7 dạng câu hỏi; Xem thử; Phát hành; Nhân bản | File giả bị chặn `400`; còn `needsReview` khóa nút Phát hành; `PUBLISHED` chặn sửa (`409`), `Duplicate` tạo bản `DRAFT` mới nguyên vẹn media |
| **M6-01** | Phòng thi | Giao bài; Làm bài + Autosave + F5 sau khi nghe hết lượt Audio + Sync 2 tab + Nộp 1 lượt; GV Mở lại (`Reopen`) | F5 không reset `audioPlayCount`; đồng hồ chạy chuẩn wall-clock; nộp song song trả `409`; Mở lại tạo `Lần làm 2` mang sẵn đáp án cũ & gia hạn `dueAtOverride` |
| **M7-01** | Chấm điểm | Chấm tự động; Gợi ý AI (kiểm tra Zero-PII chặn tên/SĐT); Chấm tay bước `0.25`; Ghi 0đ quá hạn | Đáp án sai câu multi-select bị trừ theo `P/K`; nội dung chứa PII bị chặn `400`; điểm không bội `0.25` bị chặn `400`; chốt 0đ chỉ cho bài quá hạn chưa bắt đầu |
| **M7-02** | Công bố 2 Bước | Xác nhận điểm (`GRADED`) → Kiểm tra phía HV → Công bố (`RETURNED`) → Sửa điểm sau công bố | **Zero-Leak:** ở `GRADED`, HV không thấy điểm, `/student/results` & chuông im lặng; sau `RETURNED`, HV thấy full review + audio/ảnh; sửa sau công bố ghi `GradeAuditLog` + `"Đã cập nhật"` |
| **M8-01** | Tiến độ 4 chiều | Kiểm chứng tính `finalScore` động (BTVN 0đ, thiếu thành phần >0%, thành phần 0%) & đối chiếu 4 màn hình | BTVN tách biệt hoàn toàn; thiếu Giữa/Cuối kỳ trả `Chưa đủ dữ liệu`; trọng số `0%` không chặn xét Đạt; số liệu 4 màn hình (`/student/overview`, `/student/results`, Tab lớp GV, `/admin/overview`) khớp 100% |
| **M9-01** | Thông báo In-App | Kiểm đủ 14 loại sự kiện; 2 HV nộp trùng lúc kiểm tra cộng dồn; Click thông báo trùng route đang mở; Polling phút 55 | GV nhận đúng 1 dòng cộng dồn `"2 bài nộp..."`; click thông báo tự refresh bảng đang mở; `@SkipActivityTouch` giữ nguyên Idle Timeout 60p; `markAsRead` IDOR trả `404` |
| **M10-01** | SEO & Bảo mật | Quét `robots.txt`, `sitemap.xml`, meta `noindex` trang portal, responsive `1440×900` / `1366×768` / `375×812`, `0` console error | `/robots.txt` & `/sitemap.xml` chỉ expose `/login` & `/register`; trang portal khóa `X-Robots-Tag: noindex`; `scrollWidth - innerWidth <= 2px` trên mọi màn hình |
