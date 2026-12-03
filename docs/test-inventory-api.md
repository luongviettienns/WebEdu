# Kho Lưu Trữ Bề Mặt API Backend (Backend API Surface Inventory)

> **Đồng bộ gần nhất:** 2026-12-01 (Bổ sung `POST /assessments/:id/questions/distribute-points`)
> **Phạm vi kiểm chứng hiện tại:** **107 HTTP Endpoints** trên **15 Controllers**, đối chiếu khớp 100% với `DECLARED_PHASE2_API_INVENTORY` trong [`backend/test/api-inventory-and-rbac-matrix.e2e-spec.ts`](file:///c:/Users/ASUS/Desktop/WebEdu/backend/test/api-inventory-and-rbac-matrix.e2e-spec.ts).

---

## 1. Quy Ước Nền Tảng (API Contract & Security Invariants)

- **Prefix & Tài liệu:** Toàn bộ API nghiệp vụ dùng prefix `/api/v1` (Swagger UI tại `/api/docs`). Múi giờ chuẩn hệ thống: `Asia/Ho_Chi_Minh`.
- **Rule 1 — RFC 7807 Problem Details:** `AllExceptionsFilter` ([`all-exceptions.filter.ts`](file:///c:/Users/ASUS/Desktop/WebEdu/backend/src/common/filters/all-exceptions.filter.ts)) chuẩn hóa mọi lỗi HTTP / Prisma `P2002` / body parser (`413`, `400`) với `Content-Type: application/problem+json` gồm: `type`, `title`, `status`, `detail`, `instance`, `timestamp`, **`requestId`** (`x-request-id` hoặc UUID sinh mới, đồng thời trả qua response header `x-request-id`), và `invalidParams` (tùy chọn khi lỗi `ValidationPipe`).
- **Rule 2 — Global Strict Validation:** `ValidationPipe` toàn cục cấu hình `whitelist: true`, `forbidNonWhitelisted: true`, `transform: true` — từ chối thuộc tính lạ với `400 Bad Request` + `invalidParams`. Giới hạn JSON mặc định toàn cục là `100kb`; riêng `PUT /api/v1/system-settings/config` dùng route-scoped JSON parser `4mb` (`413 Payload Too Large` nếu vượt ngưỡng).
- **Rule 3 — Default-Deny RBAC & Auth:** Toàn bộ endpoint chạy qua Global `JwtAuthGuard` và `RolesGuard` (cookie HttpOnly `webedu_access_token` hoặc Bearer JWT, kiểm tra Origin CSRF cho mutating requests dùng cookie). Mọi endpoint không gắn `@Public()` yêu cầu JWT hợp lệ (`401`). `@AuthenticatedOnly()` cho phép mọi vai trò đã đăng nhập; `@Roles(...)` kiểm tra vai trò được phép (pure `SUPERADMIN` bị chặn khỏi dữ liệu học vụ nếu endpoint không khai báo `Role.SUPERADMIN`).
- **Rule 4 — Chống BOLA / IDOR & Concurrency:** Mọi endpoint thao tác theo `:id` / `:studentId` / `:qid` đều kiểm tra quyền sở hữu/phạm vi lớp theo vai trò (`ClassAccessService`, `ScheduleAccessPolicy`, `AttendancePolicy`, `AssessmentAccessPolicy`); các thao tác ghi danh/xếp lớp/sửa buổi học dùng PostgreSQL transaction (`FOR UPDATE` / partial unique index) để tránh deadlock/race condition.

---

## 2. Danh Sách 107 API Endpoints Theo Controller

### A. Hạ Tầng & Xác Thực (Phases 1–2 — `develop`)

#### 2.1 `HealthController` (`/api/v1/health` — 1 endpoint)

| STT | Method | Đường dẫn (`/api/v1/...`) | Phân quyền | Input / Query / Params | Output & Mã trạng thái chính |
| :---: | :---: | :--- | :--- | :--- | :--- |
| 1 | `GET` | `/health` | `@Public()` | Không | `200 OK` `{ status: 'ok', service: 'webedu-backend', database: 'ok', timezone: 'Asia/Ho_Chi_Minh', timestamp }` hoặc `503` khi DB lỗi |

#### 2.2 `AuthController` (`/api/v1/auth` — 8 endpoints)

| STT | Method | Đường dẫn (`/api/v1/...`) | Phân quyền | Input / DTO (`forbidNonWhitelisted`) | Output & Ghi chú nghiệp vụ |
| :---: | :---: | :--- | :--- | :--- | :--- |
| 2 | `POST` | `/auth/send-verification-code` | `@Public()` | `SendVerificationCodeDto`: `{ email }` | `200 OK` — Gửi mã OTP 6 số qua SMTP; áp rate-limit / cooldown (`429`) |
| 3 | `POST` | `/auth/register` | `@Public()` | `RegisterDto`: `{ fullName, dateOfBirth, phone, email, password, confirmPassword?, verificationCode?, guardianEmail?, guardianConsent? }` | `201 Created` — HV tự đăng ký ($\ge 12$ tuổi, $< 16$ bắt buộc `guardianConsent = true`, `DEC-001`), trạng thái `PENDING_CLASS`; trùng SĐT/email $\rightarrow$ `409` |
| 4 | `POST` | `/auth/register/student` | `@Public()` | Alias của `/auth/register` (`RegisterDto`) | `201 Created` — Tương đương `#3` (Express đăng ký 2 route riêng) |
| 5 | `POST` | `/auth/login` | `@Public()` | `LoginDto`: `{ email, password, rememberMe? }` | `200 OK` — Set cookie `webedu_access_token` luôn có `maxAge` (**7 ngày** khi `rememberMe=true`, **`3600s` (1 giờ)** khi `rememberMe=false`); sai 5 lần khóa tài khoản 15 phút trên `users` trả **`403 Forbidden`** (`AuthRateLimit` theo IP 15 lần/60s trả **`429`**) |
| 6 | `GET` | `/auth/me` | `@AuthenticatedOnly()` | Cookie / Bearer JWT | `200 OK` — Hồ sơ xác thực, `roles`, trạng thái tài khoản |
| 7 | `POST` | `/auth/logout` | `@AuthenticatedOnly()` | Cookie / Bearer JWT | `200 OK` — Thu hồi `tokenVersion` phiên hiện tại & xóa cookie |
| 8 | `POST` | `/auth/forgot-password` | `@Public()` | `ForgotPasswordDto`: `{ email }` | `200 OK` (generic không lộ tồn tại email); gửi link khôi phục; cooldown 60s (`429`) |
| 9 | `POST` | `/auth/reset-password` | `@Public()` | `ResetPasswordDto`: `{ token, newPassword, confirmPassword? }` | `200 OK` — Đặt lại mật khẩu và thu hồi các phiên cũ |

#### 2.3 `ProfileController` (`/api/v1/profile` — 4 endpoints)

| STT | Method | Đường dẫn (`/api/v1/...`) | Phân quyền | Input / DTO (`forbidNonWhitelisted`) | Output & Ghi chú nghiệp vụ |
| :---: | :---: | :--- | :--- | :--- | :--- |
| 10 | `GET` | `/profile/me` | `@AuthenticatedOnly()` | JWT | `200 OK` — Thông tin hồ sơ cá nhân theo vai trò + cờ `canSelfChangeEmail` (`false` đối với HV `<16` tuổi GMT+7) |
| 11 | `PATCH` | `/profile/me` | `@AuthenticatedOnly()` | `UpdateProfileDto`: `{ fullName?, phone?, email?, currentPassword?, verificationCode?, dateOfBirth? }` | `200 OK` — Cập nhật hồ sơ; khóa tự sửa `dateOfBirth` đối với HV; khóa tự đổi email đối với HV `<16` (`403`, `FUNC-078`); đổi email yêu cầu `currentPassword` + OTP `verificationCode` 6 số; tăng `tokenVersion` & xoay cookie khi đổi email |
| 12 | `POST` | `/profile/me/send-email-change-code` | `@AuthenticatedOnly()` | `SendEmailChangeCodeDto`: `{ newEmail }` | `200 OK` — Gửi mã OTP 6 số qua SMTP (`purpose: 'email_change'`, dùng chung `email_verifications`); khóa HV `<16` (`403`); cooldown 60s (`429`); từ chối email trùng (`409`) |
| 13 | `POST` | `/profile/change-password` | `@AuthenticatedOnly()` | `ChangePasswordDto`: `{ currentPassword, newPassword, confirmPassword? }` | `200 OK` — Đổi mật khẩu, tăng `tokenVersion` & cấp cookie phiên mới |

### B. Quản Lý Nhân Sự, Học Viên & Hệ Thống (Phase 2 — `develop`)

#### 2.4 `TeachersController` (`/api/v1/teachers` — 3 endpoints)

| STT | Method | Đường dẫn (`/api/v1/...`) | Phân quyền | Input / Query / DTO | Output & Ghi chú nghiệp vụ |
| :---: | :---: | :--- | :--- | :--- | :--- |
| 14 | `GET` | `/teachers` | `ADMIN`, `SUPERADMIN` | `ListTeachersQueryDto`: `{ search?, status?, page?, limit? }` | `200 OK` — Danh sách giáo viên phân trang (kèm tag vai trò `ADMIN` nếu kiêm nhiệm) |
| 15 | `POST` | `/teachers` | `ADMIN`, `SUPERADMIN` | `CreateTeacherDto`: `{ fullName, phone, email, initialPassword, notes? }` | `201 Created` — Tạo tài khoản `TEACHER` + `TeacherProfile` |
| 16 | `PATCH` | `/teachers/:id` | `ADMIN`, `SUPERADMIN` | `UpdateTeacherDto`: `{ fullName?, phone?, email?, notes?, status? }` (`ACTIVE` \| `INACTIVE`) | `200 OK` — Chặn vô hiệu hóa (`INACTIVE`) nếu GV đang phụ trách lớp chưa kết thúc (`409` kèm danh sách lớp ràng buộc) |

#### 2.5 `StudentsController` (`/api/v1/students` — 8 endpoints)

| STT | Method | Đường dẫn (`/api/v1/...`) | Phân quyền | Input / Query / DTO | Output & Ghi chú nghiệp vụ |
| :---: | :---: | :--- | :--- | :--- | :--- |
| 17 | `GET` | `/students` | `ADMIN`, `SUPERADMIN` | `ListStudentsQueryDto`: `{ search?, status?, className?, page?, limit? }` | `200 OK` — `SUPERADMIN` không nhận dữ liệu học vụ `currentClassId`/`assignedClass` (khắc phục `F6`) |
| 18 | `GET` | `/students/pending-enrollment` | `ADMIN` | `ListPendingEnrollmentQueryDto`: `{ search?, page?, limit? }` | `200 OK` — Danh sách HV trạng thái `PENDING_CLASS` chờ xếp lớp |
| 19 | `GET` | `/students/available-classes` | `ADMIN` | Không | `200 OK` — Danh sách lớp `UPCOMING` / `ACTIVE` phục vụ xếp lớp ban đầu |
| 20 | `GET` | `/students/:id` | `STUDENT`, `ADMIN`, `SUPERADMIN` | `:id` (Student User ID) | `200 OK` — `STUDENT` chỉ xem chính mình (`403` nếu ID khác); `SUPERADMIN` bị ẩn `currentClassId`/`assignedClass` |
| 21 | `PATCH` | `/students/:id` | `ADMIN`, `SUPERADMIN` | `UpdateStudentDto`: `{ fullName?, phone?, email?, dateOfBirth?, status?, internalNotes? }` | `200 OK` — Cập nhật thông tin/trạng thái HV (`INACTIVE` thu hồi phiên) |
| 22 | `POST` | `/students/:id/assign-initial-class` | `ADMIN` | `AssignInitialClassDto`: `{ classNameOrId, enrolledAt? }` | `200 OK` — Xếp lớp ban đầu trong DB transaction & kích hoạt `ACTIVE`; chặn race-condition nhờ Partial Unique Index (`400`/`409`) |
| 23 | `GET` | `/students/:id/learning-records` | `STUDENT`, `TEACHER`, `ADMIN` | `:id` | `200 OK` — Dữ liệu học tập theo phạm vi lớp được phép (pure `SUPERADMIN` $\rightarrow$ `403`) |
| 24 | `GET` | `/students/:id/class-history` | `STUDENT`, `TEACHER`, `ADMIN` (Guard) — **`ADMIN` & chính `STUDENT` (`200`), `TEACHER` $\rightarrow$ `403`** | `:id` | `200 OK` — Lịch sử các lớp đã học; `StudentAccessService.assertCanViewClassHistory` chặn `TEACHER` bằng `403 Forbidden` (chỉ `ADMIN` hoặc chính `STUDENT` được xem) |

#### 2.6 `SystemSettingsController` (`/api/v1/system-settings` — 6 endpoints)

| STT | Method | Đường dẫn (`/api/v1/...`) | Phân quyền | Input / Query / DTO | Output & Ghi chú nghiệp vụ |
| :---: | :---: | :--- | :--- | :--- | :--- |
| 25 | `GET` | `/system-settings/users` | `SUPERADMIN` | `ListSystemUsersQueryDto`: `{ search?, role?, status?, page?, limit? }` | `200 OK` — Danh sách tài khoản hệ thống phân trang, hỗ trợ lọc chính xác `role` (`roles: { has }`) & `status` |
| 26 | `POST` | `/system-settings/users` | `SUPERADMIN` | `CreateSystemUserDto`: `{ fullName, phone, email, initialPassword, roles, status? }` | `201 Created` — Tạo tài khoản nhân sự/quản trị đa vai trò |
| 27 | `PATCH` | `/system-settings/users/:id/roles` | `SUPERADMIN` | `UpdateUserRolesStatusDto`: `{ roles?, status? }` | `200 OK` — Cập nhật vai trò/trạng thái; bảo vệ chống tự hạ cấp hoặc mất `SUPERADMIN` hoạt động cuối cùng |
| 28 | `GET` | `/system-settings/config` | `@Public()` | Không | `200 OK` — Trả cấu hình tên trung tâm & logo (`Cache-Control: public, max-age=300, stale-while-revalidate=600`) |
| 29 | `PUT` | `/system-settings/config` | `SUPERADMIN` | `UpdateSystemConfigDto`: `{ centerName, centerLogoUrl?, centerLogoBase64?, updatedAt?, timezone? }` | `200 OK` — Parser riêng `4mb`; kiểm tra magic-bytes PNG/JPG tối đa 2MB *(trường `timezone` không còn tác dụng)* |
| 30 | `GET` | `/system-settings/audit-logs` | `SUPERADMIN` | `ListAuditLogsQueryDto`: `{ action?, page?, limit? }` | `200 OK` — Nhật ký vận hành hệ thống phân trang, hỗ trợ lọc chính xác theo mã `action` |

### C. Quản Lý Lớp Học Theo Cấp Độ (Phase 3 + Refactor AcademicLevel — `develop`)

#### 2.7 `ClassesController` (`/api/v1/classes` — 10 endpoints)

| STT | Method | Đường dẫn (`/api/v1/...`) | Phân quyền | Input / Query / DTO | Output & Ghi chú nghiệp vụ |
| :---: | :---: | :--- | :--- | :--- | :--- |
| 31 | `GET` | `/classes` | `ADMIN`, `TEACHER` | `ListClassesQueryDto`: `{ search?, level?, teacherId?, excludeClassId?, status?, includeEnded?, page?, limit? }` | `200 OK` — `TEACHER` chỉ thấy lớp đang phụ trách hoặc lớp đã kết thúc/lưu trữ của chính mình (`DEC-025`); trả kèm `level`, `levelLabel`, công thức điểm & `completedSessionsCount` (batched) |
| 32 | `POST` | `/classes/preview-schedule` | `ADMIN` | `PreviewClassScheduleDto`: `{ scheduleDays, scheduleStartTime, scheduleEndTime, startDate, totalSessions, teacherId?, excludeClassId? }` | `200 OK` — Tính trước ngày dự kiến kết thúc & cảnh báo trùng lịch GV |
| 33 | `GET` | `/classes/:id` | `ADMIN`, `TEACHER` | `GetClassDetailQueryDto`: `{ includeInactiveEnrollments? }` | `200 OK` — Chi tiết lớp (`level`, `levelLabel`, công thức điểm, `completedSessionsCount`, `scheduledSessionsCount`, `isStartDateLocked`), danh sách HV kèm `absencesCount`, lịch sử thay đổi GV |
| 34 | `POST` | `/classes` | `ADMIN` | `CreateClassDto`: `{ code, level, teacherId, scheduleDays, scheduleStartTime, scheduleEndTime, startDate, totalSessions?, miniTestWeight?, midtermWeight?, finalWeight?, passingScore?, status?, notes? }` | `201 Created` — Tạo lớp mới (`AcademicLevel`, tỷ trọng mặc định `20/30/50%`, tổng $= 100\%$, điểm đạt `5.0`) + tự động sinh các `LessonSession` ban đầu |
| 35 | `PATCH` | `/classes/:id` | `ADMIN` | `UpdateClassDto`: `{ code?, level?, teacherId?, teacherChangeReason?, teacherAssignedFrom?, scheduleDays?, scheduleStartTime?, scheduleEndTime?, startDate?, totalSessions?, miniTestWeight?, midtermWeight?, finalWeight?, passingScore?, status?, notes? }` | `200 OK` — Cập nhật lớp, tỷ trọng điểm tổng kết, thay đổi GV (`ClassTeacherAssignment`) hoặc điều chỉnh lịch; chặn đổi `startDate` (`400`) khi lớp đã có buổi `COMPLETED` hoặc `AttendanceRecord` |
| 36 | `POST` | `/classes/:id/enrollments` | `ADMIN` | `EnrollStudentsDto`: `{ studentIds, enrolledDate? }` | `200 OK` — Thêm nhiều HV vào lớp (tối đa 100 HV/lần); thực thi 1 HV tối đa 1 lớp `ACTIVE` (`DEC-007`) |
| 37 | `POST` | `/classes/:id/enrollments/:studentId/transfer` | `ADMIN` | `TransferStudentClassDto`: `{ targetClassId, transferDate?, reason? }` | `200 OK` — Chuyển lớp trong DB transaction, đánh dấu `TRANSFERRED` ở lớp cũ & tạo `ACTIVE` ở lớp mới (`DEC-008`) |
| 38 | `POST` | `/classes/:id/enrollments/:studentId/drop` | `ADMIN` | `DropStudentClassDto`: `{ leftDate?, reason? }` | `200 OK` — Rút/bảo lưu HV khỏi lớp (`DROPPED`), giữ nguyên lịch sử |
| 39 | `POST` | `/classes/:id/complete` | `ADMIN` | `CompleteClassDto`: `{ actualEndDate?, reason? }` | `200 OK` — Kết thúc lớp (`COMPLETED`, `DEC-019`) & tự động hủy các buổi `SCHEDULED` còn lại (`cancelReason: 'Tự động hủy khi kết thúc lớp'`) |
| 40 | `POST` | `/classes/:id/reopen` | `ADMIN` | `ReopenClassDto`: `{ reason? }` | `200 OK` — Mở lại lớp trong 7 ngày, khôi phục HV hợp lệ & khôi phục các buổi bị tự hủy về `SCHEDULED` (`SessionGeneratorService` đánh số lại + đồng bộ `expectedEndDate`) |

### D. Lịch Học, Buổi Học & Điểm Danh (Phase 4 — `develop`)

#### 2.8 `SchedulesController` (8 endpoints)

| STT | Method | Đường dẫn (`/api/v1/...`) | Phân quyền | Input / Query / DTO | Output & Ghi chú nghiệp vụ |
| :---: | :---: | :--- | :--- | :--- | :--- |
| 41 | `GET` | `/classes/:id/sessions` | `ADMIN`, assigned `TEACHER`, enrolled `STUDENT` | `ListClassSessionsQueryDto`: `{ status?, from?, to? }` | `200 OK` — Danh sách buổi học + `summary`; thuần `SUPERADMIN` $\rightarrow$ `403`; HV `DROPPED` không được xem |
| 42 | `POST` | `/classes/:id/sessions` | `ADMIN` | `AddManualSessionDto`: `{ sessionDate, startTime, endTime, topic?, reason? }` | `201 Created` — Thêm buổi thủ công (`MANUAL`), tự đồng bộ đánh số buổi active & `expectedEndDate`, kiểm tra cảnh báo trùng lịch GV |
| 43 | `GET` | `/schedules/calendar` | `ADMIN`, `TEACHER`, `STUDENT` | `ListCalendarSessionsQueryDto`: `{ from?, to?, classId?, teacherId?, status? }` | `200 OK` — Khung lịch toàn hệ thống theo phạm vi role (`from..to` tối đa 93 ngày; pure `SUPERADMIN` $\rightarrow$ `403`) |
| 44 | `GET` | `/schedules/change-logs` | `ADMIN`, `SUPERADMIN` | `ListSessionChangeLogsQueryDto`: `{ classId?, action?, from?, to?, page?, limit? }` | `200 OK` — Nhật ký thay đổi lịch (`GENERATE`, `UPDATE_RECURRING_RULE`, `ADD_MANUAL`, `RESCHEDULE`, `CANCEL`, `ADD_MAKEUP`) |
| 45 | `GET` | `/sessions/:id` | `ADMIN`, assigned `TEACHER`, enrolled `STUDENT` | `:id` (Session ID) | `200 OK` — Chi tiết buổi học (`attendanceSummary` bị mask thành `null` đối với `STUDENT`) |
| 46 | `PATCH` | `/sessions/:id/reschedule` | `ADMIN` | `RescheduleSessionDto`: `{ sessionDate, startTime, endTime, reason, topic? }` | `200 OK` — Đổi lịch 1 buổi (`reason` bắt buộc, từ chối khoảng trắng), lưu `previousScheduleText` & `SessionChangeLog` |
| 47 | `POST` | `/sessions/:id/cancel` | `ADMIN` | `CancelSessionDto`: `{ reason, makeup?: { sessionDate, startTime, endTime, topic? } }` | `201 Created` — Hủy buổi (`sessionNumber = null`); không tự sinh buổi bù nếu không truyền `makeup` (`DEC-009`) |
| 48 | `POST` | `/sessions/:id/makeup` | `ADMIN` | `CreateMakeupSessionDto`: `{ sessionDate, startTime, endTime, topic?, reason? }` | `201 Created` — Tạo buổi học bù gắn `makeupForSessionId` mà không cộng trùng tổng buổi (`DEC-009`) |

#### 2.9 `AttendanceController` (4 endpoints)

| STT | Method | Đường dẫn (`/api/v1/...`) | Phân quyền | Input / Query / DTO | Output & Ghi chú nghiệp vụ |
| :---: | :---: | :--- | :--- | :--- | :--- |
| 49 | `GET` | `/sessions/:id/attendance` | `ADMIN`, assigned `TEACHER` | `:id` (Session ID) | `200 OK` — Danh sách HV đủ điều kiện điểm danh của buổi (`roster`), tổng hợp & `auditLogs` |
| 50 | `PUT` | `/sessions/:id/attendance` | `ADMIN`, assigned `TEACHER` | `SaveSessionAttendanceDto`: `{ records: [{ studentId, status, note? }], reason? }` | `200 OK` — Lưu điểm danh chuyển buổi thành `COMPLETED` (`DEC-009`); GV bị chặn sau cửa sổ T+2 ngày GMT+7 (`403`, `DEC-032`); `ADMIN` sửa sau T+2 bắt buộc `reason` & ghi `AttendanceAuditLog` (`isAdminOverride=true`) |
| 51 | `GET` | `/classes/:id/attendance/matrix` | `ADMIN`, assigned `TEACHER` | `:id` (Class ID) | `200 OK` — Ma trận điểm danh HV × buổi học kèm chỉ số chuyên cần, cờ cảnh báo vắng $\ge 30\%$ (`DEC-033`) & `editedRecordKeys` (`${studentId}:${sessionId}`) |
| 52 | `GET` | `/attendance/me` | `STUDENT` | `GetMyAttendanceQueryDto`: `{ classId? }` | `200 OK` — Chuyên cần cá nhân & danh sách buổi học của HV đang theo học (`warningThresholdPercent: 30`) |

### E. Ngân Hàng Câu Hỏi & Import Đề Word `.docx` (Phase 5 + Wave 1 Remediation)

#### 2.10 `AssessmentsController` (`/api/v1/assessments` — 18 endpoints)

Toàn bộ endpoints dưới đây áp dụng `@Roles(Role.ADMIN, Role.TEACHER)` và `ParseUUIDPipe` cho `:id`, `:qid`, `:mediaId`. Tài liệu Zero-Leak: chưa mở route `STUDENT` ở Phase 5; mọi ngoại lệ sở hữu bởi `TEACHER` khác trả `403 Forbidden`, khóa chỉnh sửa khi `isLocked || status === 'PUBLISHED'` trả `409 Conflict`.

| STT | Method | Đường dẫn (`/api/v1/...`) | Input / Params / Multipart | Output & Ghi chú nghiệp vụ |
| :---: | :---: | :--- | :--- | :--- |
| 53 | `POST` | `/assessments/import` | `multipart/form-data`: `file` (`.docx` $\le 20\text{MB}$, chặn `.doc`/`.pdf`) + `ImportAssessmentDto { level, type, title? }` | `201 Created` — Kiểm tra `level` thuộc `AcademicLevel`, kiểm tra magic bytes ảnh nhúng `.docx` (`PNG`/`JPEG` $\le 5\text{MB}$, bỏ qua EMF/WMF nội bộ Word, từ chối giả mạo `400`), parse thành đề `DRAFT` + `needsReview` |
| 54 | `GET` | `/assessments/:id/review` | `:id` (UUID) | `200 OK` — Trả dữ liệu đề + câu hỏi + `recognizedCount` + `needsReviewCount` + `summary` phục vụ duyệt 2 cột |
| 55 | `GET` | `/assessments/:id/original` | `:id` (UUID) | `200 OK` — Tải/stream file gốc `.docx` lưu trên đĩa (`404` nếu đề tạo thủ công) |
| 56 | `GET` | `/assessments/:id/media` | `:id` (UUID) | `200 OK` — Liệt kê `MediaAsset` thuộc đề thi |
| 57 | `POST` | `/assessments/:id/media` | `:id` (UUID) + `multipart/form-data` `file` ($\le 20\text{MB}$; PNG/JPG $\le 5\text{MB}$; MP3/WAV/M4A $\le 20\text{MB}$) | `201 Created` — Kiểm tra magic bytes theo MIME cho media tải lên |
| 58 | `GET` | `/assessments/:id/media/:mediaId` | `:id` (UUID), `:mediaId` (UUID) | `200 OK` — Stream an toàn file audio/image gắn với đề |
| 59 | `POST` | `/assessments` | `CreateAssessmentDto { title, type, level, description?, durationMinutes? }` | `201 Created` — Tạo đề thủ công trạng thái `DRAFT` theo `AcademicLevel` |
| 60 | `GET` | `/assessments` | `ListAssessmentsQueryDto { type?, level?, status?, search?, page?, limit? }` | `200 OK` — Danh sách ngân hàng đề phân trang (trả số đếm thực tế `assignedClassCount` ở Phase 6) |
| 61 | `GET` | `/assessments/:id` | `:id` (UUID) | `200 OK` — Chi tiết đề và mảng `questions` |
| 62 | `PATCH` | `/assessments/:id` | `:id` (UUID) + `UpdateAssessmentDto { title?, description?, durationMinutes? }` | `200 OK` — `409 Conflict` nếu `isLocked \|\| status === 'PUBLISHED'`; `403` nếu GV không phải chủ sở hữu |
| 63 | `DELETE` | `/assessments/:id` | `:id` (UUID) | `200 OK` — Chỉ xóa được khi `DRAFT` và `!isLocked` (`409` nếu đã phát hành/khóa) |
| 64 | `POST` | `/assessments/:id/duplicate` | `:id` (UUID) | `201 Created` — Nhân bản sâu (`DRAFT`) gồm câu hỏi, file gốc và media |
| 65 | `POST` | `/assessments/:id/publish` | `:id` (UUID) | **`201 Created`** — Chuyển sang `PUBLISHED` nếu có $\ge 1$ câu hỏi và không còn `needsReview = true` (`400`/`409`) |
| 66 | `POST` | `/assessments/:id/questions` | `:id` (UUID) + `CreateQuestionDto { type, prompt, payload, points (\le 1000) }` *(bắt buộc `points`, không có `position`)* | `201 Created` — Tạo câu hỏi theo `QuestionSchemaPolicy` (7 dạng `FUNC-044..050`, siết chặt boolean `pinyinSensitive`) |
| 67 | `POST` | `/assessments/:id/questions/distribute-points` | `:id` (UUID) + `DistributePointsDto { totalPoints, sectionId? }` | `201 Created` — Chia đều điểm toàn đề hoặc từng bài theo bước `0.25` trong transaction |
| 68 | `PUT` | `/assessments/:id/questions/reorder` | `:id` (UUID) + `ReorderQuestionsDto { questionIds }` | `200 OK` — Sắp xếp lại `position` câu hỏi trong transaction |
| 69 | `PATCH` | `/assessments/:id/questions/:qid` | `:id` (UUID), `:qid` (UUID) + `UpdateQuestionDto { prompt?, payload?, points?, needsReview? }` | `200 OK` — Cập nhật câu hỏi; giữ nguyên `needsReview` nếu chỉ sửa `prompt`/`points`, chỉ xóa khi `needsReview: false` hoặc cập nhật `payload` |
| 70 | `DELETE` | `/assessments/:id/questions/:qid` | `:id` (UUID), `:qid` (UUID) | `200 OK` — Xóa câu hỏi trong đề `DRAFT` & `!isLocked` |

#### 2.10b `AssessmentSectionsController` (`backend/src/modules/assessments/assessment-sections.controller.ts` — 4 endpoints)

Áp dụng `@Roles(Role.ADMIN, Role.TEACHER)` và `ParseUUIDPipe` cho `:assessmentId`, `:sectionId`; quản lý cấu trúc `1 Đề → Nhiều Bài → Nhiều Câu Hỏi Con` kèm media chung cấp Bài (`mediaAssetId`, `maxListens`).

| STT | Method | Đường dẫn (`/api/v1/...`) | Input / Params / DTO | Output & Ghi chú nghiệp vụ |
| :---: | :---: | :--- | :--- | :--- |
| 71 | `POST` | `/assessments/:assessmentId/sections` | `:assessmentId` (UUID) + `CreateSectionDto { title, instructions?, mediaAssetId?, maxListens? }` | `201 Created` — Tạo Bài (`AssessmentSection`) mới trong đề `DRAFT` & `!isLocked` |
| 72 | `PATCH` | `/assessments/:assessmentId/sections/:sectionId` | `:assessmentId`, `:sectionId` (UUID) + `UpdateSectionDto { title?, instructions?, mediaAssetId?, maxListens? }` | `200 OK` — Cập nhật tiêu đề, hướng dẫn hoặc media chung của Bài |
| 73 | `DELETE` | `/assessments/:assessmentId/sections/:sectionId` | `:assessmentId`, `:sectionId` (UUID) | `200 OK` — Xóa Bài (câu hỏi con giữ an toàn với `sectionId = null` hoặc xóa theo cấu trúc `DRAFT`) |
| 74 | `PUT` | `/assessments/:assessmentId/sections/reorder` | `:assessmentId` (UUID) + `ReorderSectionsDto { sectionIds }` | `200 OK` — Sắp xếp lại `position` các Bài trong transaction |

### 2.11 `AssignmentsController` (`backend/src/modules/assignments/assignments.controller.ts` — Phase 6)
> **Kiểm chứng E2E:** `backend/test/phase06-assignments-submissions.e2e-spec.ts` & `backend/test/api-inventory-and-rbac-matrix.e2e-spec.ts`.

| STT | Method | Path (`/api/v1/...`) | Params / Body / Headers | Phản hồi & Hành vi xác thực |
|---:|:---:|---|---|---|
| 75 | `POST` | `/assessments/:assessmentId/assign` | `:assessmentId` (UUID) + `AssignAssessmentDto { classIds, dueAt, instructions?, sessionId? }` (`ADMIN`, `TEACHER`) | `201 Created` — Giao đề `PUBLISHED` cho một hoặc nhiều lớp cùng `AcademicLevel` (`ClassAssignmentSummaryDto[]`) |
| 76 | `GET` | `/classes/:classId/assignments` | `:classId` (UUID) (`ADMIN`, `TEACHER`, `STUDENT`) | `200 OK` — Danh sách bài giao của lớp (`items`; trả `stats` cho `ADMIN`/`TEACHER`, ẩn với `STUDENT`; chặn `DROPPED` 403) |
| 77 | `GET` | `/assignments/me` | JWT (`STUDENT`) | `200 OK` — Danh sách bài được giao cho học viên (`StudentAssignmentListItemDto[]` kèm `displayStatusLabel`) |
| 78 | `GET` | `/assignments/:assignmentId/submissions` | `:assignmentId` (UUID) (`ADMIN`, `TEACHER`) | `200 OK` — Ma trận theo dõi bài nộp của lớp (`TeacherAssignmentSubmissionsDto`, gồm `students[]` cả `NOT_STARTED` và `supersededAttempts`) |
| 79 | `POST` | `/assignments/:assignmentId/submissions/start` | `:assignmentId` (UUID) (`STUDENT`) | `200 OK` — Khởi tạo/mở lại phiên làm bài (`StudentExamSessionDto`), Zero-Leak `sections[]` & `questions[]`, đảo vị trí `ORDERING` tất định |
| 80 | `PATCH` | `/assignments/:assignmentId/submissions/autosave` | `:assignmentId` (UUID) + `AutosaveSubmissionDto { answers, elapsedSeconds, remainingSeconds? }` (`STUDENT`) | `200 OK` — Khóa dòng `FOR UPDATE`, kiểm tra `maxListens` & đồng hồ đơn điệu, tự nộp khi hết giờ |
| 81 | `POST` | `/assignments/:assignmentId/submissions/submit` | `:assignmentId` (UUID) + `SubmitSubmissionDto { answers?, elapsedSeconds?, remainingSeconds?, autoSubmitted? }` (`STUDENT`) | `200 OK` — Nộp bài chính thức 1 lượt (`SUBMITTED_WAITING`), `409 Conflict` nếu đã nộp, hỗ trợ ân hạn `60s` |
| 82 | `GET` | `/assignments/:assignmentId/submissions/me` | `:assignmentId` (UUID) (`STUDENT`) | `200 OK` — Xem lại bài đã nộp chế độ chỉ đọc Zero-Leak (`StudentExamSessionDto`); `400` nếu đang `IN_PROGRESS` |
| 83 | `GET` | `/assignments/:assignmentId/media/:mediaId` | `:assignmentId` (UUID), `:mediaId` (UUID) (`ADMIN`, `TEACHER`, `STUDENT`) | `200 OK` — Phát tệp media đính kèm (`StreamableFile`) kèm header `X-Content-Type-Options: nosniff` |
| 84 | `POST` | `/submissions/:submissionId/reopen` | `:submissionId` (UUID) + `ReopenSubmissionDto { reason, newDueAt? }` (`ADMIN`, `TEACHER`) | `200 OK` — Đánh dấu lượt cũ `SUPERSEDED`, ghi `SubmissionReopenLog`, nhân bản đáp án sang `Attempt #N+1` (`IN_PROGRESS`) |

### 2.12 `SystemSettingsController` (AI Grading — Phase 7) & `GradingController` (`backend/src/modules/grading/grading.controller.ts`)
> **Kiểm chứng E2E:** `backend/test/phase07-grading-and-publication.e2e-spec.ts` & `backend/test/api-inventory-and-rbac-matrix.e2e-spec.ts`.

| STT | Method | Path (`/api/v1/...`) | Phân quyền / Params / Body | Phản hồi & Hành vi xác thực |
|---:|:---:|---|---|---|
| 85 | `GET` | `/system-settings/ai-grading` | `SUPERADMIN` | `200 OK` — Trạng thái & cấu hình AI grading (mask `apiKey`) |
| 86 | `PUT` | `/system-settings/ai-grading` | `SUPERADMIN` | `200 OK` — Lưu cấu hình AI grading (SSRF guard, mã hóa API key) |
| 87 | `POST` | `/system-settings/ai-grading/test` | `SUPERADMIN` | `200 OK` — Kiểm tra kết nối AI provider |
| 88 | `GET` | `/assignments/:assignmentId/grading-tracker` | `ADMIN`, `TEACHER` | `200 OK` — Bảng theo dõi chấm điểm và danh sách quá hạn |
| 89 | `POST` | `/assignments/:assignmentId/overdue-zero` | `ADMIN`, `TEACHER` | `200 OK` — Ghi 0 cho học viên thuộc phạm vi giao bài và chưa bắt đầu làm. Chốt bản nháp quá hạn thành bài nộp trước khi xét |
| 90 | `POST` | `/assignments/:assignmentId/ai-grade` | `ADMIN`, `TEACHER` | `200 OK` — Chỉ gửi nội dung trong `reviews` đã qua duyệt từng câu, trả lỗi theo bài nếu thiếu review |
| 91 | `POST` | `/assignments/:assignmentId/confirm-grades` | `ADMIN`, `TEACHER` | `200 OK` — Xác nhận hàng loạt sang `GRADED` |
| 92 | `POST` | `/assignments/:assignmentId/publish-grades` | `ADMIN`, `TEACHER` | `200 OK` — Công bố điểm hàng loạt `GRADED -> RETURNED` |
| 93 | `GET` | `/assignments/:assignmentId/published-result` | `STUDENT` | `200 OK` — Kết quả đã công bố của học viên (Zero-Leak) |
| 94 | `GET` | `/submissions/:submissionId/grading-detail` | `ADMIN`, `TEACHER` | `200 OK` — Chi tiết chấm bài, gợi ý AI & lịch sử sửa điểm |
| 95 | `POST` | `/submissions/:submissionId/auto-grade` | `ADMIN`, `TEACHER` | `200 OK` — Chấm tự động câu hỏi khách quan |
| 96 | `POST` | `/submissions/:submissionId/ai-grade` | `ADMIN`, `TEACHER` | `200 OK` — Gợi ý nháp cho câu tự luận có `questionId` và `reviewedInput` đã bỏ thông tin định danh |
| 97 | `PATCH` | `/submissions/:submissionId/manual-grade` | `ADMIN`, `TEACHER` | `200 OK` — Chấm thủ công câu tự luận & nhận xét |
| 98 | `POST` | `/submissions/:submissionId/confirm-grade` | `ADMIN`, `TEACHER` | `200 OK` — Xác nhận 1 bài sang `GRADED` |
| 99 | `PATCH` | `/submissions/:submissionId/adjust-grade` | `ADMIN`, `TEACHER` | `200 OK` — Điều chỉnh điểm sau xác nhận/công bố kèm lý do |

### 2.13 `ProgressController` (Phase 8 + Wave 3 Teacher Overview — `backend/src/modules/progress/progress.controller.ts` — 4 endpoints)
> **Kiểm chứng E2E:** `backend/test/phase08-exams-and-progress.e2e-spec.ts` & `backend/test/api-inventory-and-rbac-matrix.e2e-spec.ts`.

| STT | Method | Path (`/api/v1/...`) | Phân quyền / Query / Params | Phản hồi & Hành vi xác thực |
|---:|:---:|---|---|---|
| 100 | `GET` | `/progress/me` | `STUDENT` · Query: `GetStudentProgressQueryDto { classId? }` | `200 OK` — Tiến độ buổi học, chuyên cần, thống kê BTVN tách biệt, điểm tổng kết theo công thức trên lớp học (`miniTestWeight`, `midtermWeight`, `finalWeight`, `passingScore`), `publishedResults` (chỉ `RETURNED` — Zero-Leak) & `classHistory`; `403` nếu truyền `classId` không thuộc ghi danh của HV |
| 101 | `GET` | `/classes/:classId/progress` | `ADMIN`, `TEACHER` (chủ nhiệm lớp) · Param: `:classId` (UUID) | `200 OK` — Tóm tắt lớp, công thức điểm trên lớp học & bảng tiến độ từng HV (`absencesCount`, `attendanceRatePercent`, `homeworkSubmittedCount`/`GivenCount`, `miniTestAvg`, `midtermAvg`, `finalAvg`, `finalScore`, `passStatus`, `isAtRisk`), cô lập lịch sử lớp cũ (`DEC-024`/`DEC-025`) |
| 102 | `GET` | `/progress/admin-overview` | `ADMIN` · Query: `AdminOverviewQueryDto { level?, teacherId?, status?, includeEnded? }` | `200 OK` — 5 chỉ số KPI hệ thống, danh sách lớp kèm tiến độ & chuyên cần TB tính theo lô, danh sách buổi học `Hôm nay` & `5 ngày tới` (GMT+7), bộ lọc cấp độ/giáo viên |
| 103 | `GET` | `/progress/teacher-overview` | `TEACHER` | `200 OK` — KPI cá nhân của giáo viên (`actor.id`), lớp đang phụ trách, buổi dạy hôm nay & sắp tới (GMT+7), cùng việc cần làm (`unmarkedAttendanceCount`, bài chờ chấm) |

### 2.14 `NotificationsController` (Phase 9 — `backend/src/modules/notifications/notifications.controller.ts` — 4 endpoints)
> **Kiểm chứng E2E:** `backend/test/phase09-notifications.e2e-spec.ts` & `backend/test/api-inventory-and-rbac-matrix.e2e-spec.ts`.

| STT | Method | Path (`/api/v1/...`) | Phân quyền / Query / Params | Phản hồi & Hành vi xác thực |
|---:|:---:|---|---|---|
| 104 | `GET` | `/notifications` | `ADMIN`, `TEACHER`, `STUDENT` · Query: `ListNotificationsQueryDto { status?: 'all' \| 'unread', page?, limit? (<=50) }` | `200 OK` — Danh sách thông báo In-App của người dùng hiện tại (`items`, `unreadCount`, `total`, `page`, `limit`, `hasMore`); kích hoạt kiểm tra nhắc hạn 24h cho `STUDENT`; thuần `SUPERADMIN` nhận `403` |
| 105 | `GET` | `/notifications/unread-count` | `ADMIN`, `TEACHER`, `STUDENT` | `200 OK` — Trả `{ unreadCount }` cho badge chuông trên Topbar; thuần `SUPERADMIN` nhận `403` |
| 106 | `PATCH` | `/notifications/:id/read` | `ADMIN`, `TEACHER`, `STUDENT` · Param: `:id` (UUID) | `200 OK` — Đánh dấu thông báo thuộc người dùng hiện tại đã đọc (`{ id, isRead: true, readAt }`); trả `404` nếu thông báo thuộc người khác (chống IDOR) |
| 107 | `POST` | `/notifications/read-all` | `ADMIN`, `TEACHER`, `STUDENT` | `200 OK` — Đánh dấu toàn bộ thông báo chưa đọc của người dùng hiện tại là đã đọc (`{ markedCount, unreadCount: 0 }`) |
| 108 | `DELETE` | `/notifications/read` | `ADMIN`, `TEACHER`, `STUDENT` | `200 OK` — Xóa toàn bộ thông báo đã đọc của người dùng hiện tại (`{ deletedCount }`) |

### 2.15 `SupportController` (`backend/src/modules/support/support.controller.ts` — 6 endpoints)

| STT | Method | Path (`/api/v1/...`) | Phân quyền / Query / Params | Phản hồi & Hành vi xác thực |
|---:|:---:|---|---|---|
| 109 | `POST` | `/support/tickets` | `STUDENT`, `TEACHER` · `multipart/form-data` hoặc JSON: `CreateSupportTicketDto { subject, body }` + tối đa 4 ảnh `images` ($\le 5\text{MB}$/ảnh, PNG/JPEG magic bytes) | `201 Created` — Giới hạn tối đa 10 thư đang `OPEN`, tạo thư hỗ trợ mới, ghi audit log & gửi thông báo In-App tới `ADMIN` |
| 110 | `GET` | `/support/tickets` | `SUPERADMIN`, `ADMIN`, `TEACHER`, `STUDENT` · Query: `ListSupportTicketsQueryDto { scope?, status?, search?, page?, limit? }` | `200 OK` — Danh sách thư của tôi (`scope=mine`) hoặc hộp thư quản trị (`scope=inbox` chỉ `ADMIN`/`SUPERADMIN`, chặn `403` cho role khác) kèm `openCount` |
| 111 | `GET` | `/support/tickets/:id` | `SUPERADMIN`, `ADMIN`, `TEACHER`, `STUDENT` · Param: `:id` (UUID) | `200 OK` — Chi tiết thư kèm mảng `messages` & `attachments` (`403` nếu không phải chủ thư hoặc quản trị) |
| 112 | `GET` | `/support/tickets/:id/attachments/:attachmentId` | `SUPERADMIN`, `ADMIN`, `TEACHER`, `STUDENT` · Params: `:id`, `:attachmentId` (UUID) | `200 OK` — Stream ảnh đính kèm qua kiểm tra ownership/staff + header `nosniff`, `private, no-store`, `CSP sandbox` |
| 113 | `POST` | `/support/tickets/:id/messages` | `SUPERADMIN`, `ADMIN`, `TEACHER`, `STUDENT` · `multipart/form-data` hoặc JSON: `CreateSupportMessageDto { body? }` + tối đa 4 ảnh `images` | `201 Created` — Gửi phản hồi 2 chiều (tối đa 30 ảnh/thư); nếu chủ thư nhắn thêm khi đang `RESOLVED` tự mở lại `OPEN` |
| 114 | `PATCH` | `/support/tickets/:id/status` | `SUPERADMIN`, `ADMIN` · Body: `UpdateSupportTicketStatusDto { status }` | `200 OK` — Chuyển trạng thái `OPEN` / `RESOLVED` kèm `resolvedAt`, `resolvedBy` và audit log |
