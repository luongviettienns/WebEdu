# Implementation Plan: Sửa Trọn Vẹn Luồng Thay Đổi Phân Quyền (`fix/role-change-flow`)

> **Execution Mode:** Thực thi tuần tự trên nhánh `fix/role-change-flow` (tách từ `develop`) theo quy trình TDD (`RED -> GREEN -> REFACTOR`). Tuyệt đối không merge vào `develop`/`main` và không push remote khi chưa được duyệt.

**Goal:** Khắc phục trọn vẹn 5 lỗ hổng UX/logic trong luồng thay đổi vai trò và trạng thái tài khoản (`PATCH /api/v1/system-settings/users/:id/roles`): thông báo 2 tầng cho người bị đổi quyền (banner tại `/login` + chuông in-app), chống tự đăng xuất khi Superadmin tự sửa vai trò phụ của chính mình, sửa bug dropdown `PENDING_CLASS`, validate `< 16` tuổi sớm ở UI, và cảnh báo kết thúc phiên trên modal.

**Architecture:**
- Tận dụng `SystemAuditLog` (`UPDATE_USER_ROLES_STATUS` kèm `newTokenVersion`) để `SessionValidatorService` nhận biết chính xác JWT bị thu hồi do đổi phân quyền/trạng thái mà không cần thêm cột vào bảng `users`; truyền extension field `code` qua `AllExceptionsFilter` để frontend điều hướng về `/login?reason=role_changed` hoặc `/login?reason=account_locked`.
- Mở rộng `NotificationType` với `USER_ROLES_UPDATED` (1 SQL migration chuẩn Prisma) và bắn thông báo trong transaction của `UserRoleStatusService` qua `NotificationDispatchService` cho người dùng có vai trò học vụ (`ADMIN`/`TEACHER`/`STUDENT`).
- Tái sử dụng pattern `rotatedSession` của `ProfileController` khi `targetUserId === actor.id` để giữ phiên tab hiện tại cho Superadmin tự sửa vai trò phụ, kết hợp sự kiện làm mới `/auth/me` tức thì trên `PortalShell`.
- Bổ sung `hasEnrollmentHistory` vào `SystemUserItemDto` (`listSystemUsers` & `updateUserRolesAndStatus`) để `EditUserRolesModal` hiển thị/đồng bộ đúng `PENDING_CLASS`.

## Global Constraints
- Tuân thủ `scripts/check-loc.js` (Service <= 350 LOC, Controller/Mapper <= 250 LOC, Hook/Component <= 300 LOC).
- Strict TypeScript (`0` `any`), `oxlint` & `eslint` 0 errors/warnings.
- Mọi thao tác giữ nguyên bảo mật hiện tại (`rbac-phase3.audit-spec.ts`: old JWT của user khác hoặc tab khác vẫn phải trả `401`, `purgeLegacyWebStorageTokens()` vẫn dọn sạch storage khi bị đá ra).

## Review Focus
1. Superadmin tự thêm/bớt vai trò phụ (`ADMIN`/`TEACHER`/`STUDENT`) cho chính mình: cookie mới phải được set cho request hiện tại, sidebar/topbar cập nhật ngay, nhưng token cũ trước đó (nếu bị replay) vẫn phải bị từ chối `401`.
2. User bị đổi vai trò trong lúc đang đăng nhập: request tiếp theo gặp `401` kèm `code: 'ROLE_OR_STATUS_CHANGED'`, frontend đẩy về `/login?reason=role_changed` và hiện banner rõ ràng; sau khi đăng nhập lại (nếu có vai trò `ADMIN`/`TEACHER`/`STUDENT`) thấy thông báo chuông `USER_ROLES_UPDATED` trỏ về `/profile`.
3. User bị đổi trạng thái sang `INACTIVE` trong lúc đang đăng nhập: request tiếp theo trả `403` với `code: 'ACCOUNT_INACTIVE'`, cookie bị xóa, frontend đẩy về `/login?reason=account_locked` thay vì kẹt ở màn 403 không nút đăng nhập.
4. User đăng nhập lại sau khi bị đổi vai trò, rồi tự bấm Đăng xuất (hoặc hết 60 phút idle) trên một tab cũ khác: `newTokenVersion` của audit log cũ không được nhận nhầm là `ROLE_OR_STATUS_CHANGED` cho token mới đã cấp sau đó.
5. Học viên `PENDING_CLASS` và tài khoản đa vai trò `[ADMIN, STUDENT]` chưa xếp lớp: mở `EditUserRolesModal` hiển thị đúng `Chờ xếp lớp`; hạ `[ADMIN, STUDENT]` chưa xếp lớp về thuần `[STUDENT]` tự chuyển trạng thái gợi ý sang `PENDING_CLASS`; gỡ `STUDENT` khi đang `PENDING_CLASS` tự chuyển sang `ACTIVE`.

---

### Task 1: Schema & Migration `NotificationType.USER_ROLES_UPDATED` + Notification Copy
**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/20261127224000_user_roles_updated_notification/migration.sql`
- Modify: `backend/src/modules/notifications/utils/notification-message.util.ts`
- Modify: `backend/src/modules/notifications/utils/notification-message.util.spec.ts`
- Modify: `frontend/src/features/notifications/types/notifications.types.ts`
- Modify: `frontend/src/features/notifications/utils/notification-time.util.ts`
- Modify: `frontend/src/features/notifications/utils/notification-time.util.unit.spec.ts`

- [ ] Viết test RED trong `notification-message.util.spec.ts` và `notification-time.util.unit.spec.ts` cho `USER_ROLES_UPDATED`.
- [ ] Thêm `USER_ROLES_UPDATED` vào `NotificationType` (`schema.prisma`), tạo SQL migration (`ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'USER_ROLES_UPDATED';`), chạy `prisma generate` và `prisma migrate deploy` trên DB local/test.
- [ ] Cập nhật `buildNotificationContent`, `NotificationType` (frontend), `getNotificationCategoryMeta` (`label: 'Tài khoản'`). Verify PASS.

### Task 2: `UserRoleStatusService`, `SystemUsersService`, `SystemSettingsController` & `SystemUserMapper`
**Files:**
- Modify: `backend/src/modules/system-settings/mappers/system-user.mapper.ts`
- Modify: `backend/src/modules/system-settings/services/system-users.service.ts`
- Modify: `backend/src/modules/system-settings/services/user-role-status.service.ts`
- Modify: `backend/src/modules/system-settings/system-settings.controller.ts`
- Modify: `backend/src/modules/system-settings/system-settings.services.spec.ts`
- Modify: `backend/test/rbac-phase3.audit-spec.ts` (hoặc E2E spec bổ sung kiểm chứng cookie/notification)

- [ ] Viết test RED trong `system-settings.services.spec.ts`:
  - `listSystemUsers` & `updateUserRolesAndStatus` trả `hasEnrollmentHistory` chính xác (`false` khi chưa xếp lớp, `true` khi có `ACTIVE`/`COMPLETED` enrollment hoặc `currentClassId`).
  - `updateUserRolesAndStatusWithSession`: phát sinh `rotatedSession` (JWT mang `tokenVersion` mới và giữ `rememberMe`) khi `targetUserId === actor.id`; không phát sinh khi sửa người khác.
  - Bắn thông báo `USER_ROLES_UPDATED` vào `NotificationDispatchService` khi `roles` đổi, `targetUserId !== actor.id`, `nextStatus !== INACTIVE`, và `nextRoles` có ít nhất 1 role không phải `SUPERADMIN`; không bắn nếu chỉ đổi `status` hoặc thuần `SUPERADMIN`.
  - Ghi `newTokenVersion: updated.tokenVersion` vào metadata `UPDATE_USER_ROLES_STATUS`.
- [ ] Verify RED, implement minimal code, verify GREEN.

### Task 3: `AllExceptionsFilter` & `SessionValidatorService` (Phân biệt lý do thu hồi phiên)
**Files:**
- Modify: `backend/src/common/filters/all-exceptions.filter.ts`
- Modify: `backend/src/common/filters/all-exceptions.filter.spec.ts`
- Modify: `backend/src/common/guards/session-validator.service.ts`
- Modify: `backend/src/common/guards/jwt-auth.guard.spec.ts`

- [ ] Viết test RED trong `all-exceptions.filter.spec.ts` (forward `code` vào ProblemDetails nếu HttpException trả object có `code`) và `jwt-auth.guard.spec.ts` (`INACTIVE` gắn `code: 'ACCOUNT_INACTIVE'`; `tokenVersion` mismatch có audit log `UPDATE_USER_ROLES_STATUS` với `newTokenVersion > payload.tokenVersion` gắn `code: 'ROLE_OR_STATUS_CHANGED'`; mismatch do logout/idle hoặc audit log cũ `newTokenVersion <= payload.tokenVersion` giữ nguyên thông báo thường không gắn `ROLE_OR_STATUS_CHANGED`).
- [ ] Verify RED, implement minimal code, verify GREEN.

### Task 4: Frontend Modal, Validation Tuổi, Session Redirect & Login Banners
**Files:**
- Modify: `frontend/src/features/system-settings/api/system-settings.api.ts`
- Create (nếu cần helper gọn): `frontend/src/features/system-settings/utils/role-status-form.util.ts` + `.unit.spec.ts`
- Modify: `frontend/src/features/system-settings/components/EditUserRolesModal.tsx`
- Modify: `frontend/src/features/system-settings/components/CreateSystemUserModal.tsx`
- Modify: `frontend/src/features/system-settings/components/SystemUsersSection.tsx`
- Modify: `frontend/src/features/auth/hooks/usePortalSession.ts`
- Modify: `frontend/src/features/auth/components/LoginFormCard.tsx`
- Modify: `frontend/e2e/phase2-edge-cases.spec.ts` (bổ sung E2E test thật trên browser!)

- [ ] Viết unit test RED cho helper xử lý logic form (`resolveStatusOptionsForRoles`, `syncStatusOnRolesChange`, `validateAdultStudentDob`) và test `EditUserRolesModal` / E2E Playwright.
- [ ] Implement:
  - `EditUserRolesModal`: hiển thị `PENDING_CLASS` đúng ngữ cảnh, auto-sync hợp lệ khi chuyển đổi vai trò thuần `STUDENT` / rời `STUDENT`, validate `< 16` tuổi trước khi submit, hiện cảnh báo kết thúc phiên khi sửa người khác, phát event làm mới `/auth/me` khi `isSelf` thành công.
  - `CreateSystemUserModal`: dùng chung helper validate `< 16` tuổi.
  - `usePortalSession`: xử lý `code === 'ROLE_OR_STATUS_CHANGED'` -> `/login?reason=role_changed`, `code === 'ACCOUNT_INACTIVE'` -> clear cache + `/login?reason=account_locked`, lắng nghe event làm mới identity khi Superadmin tự đổi vai trò phụ.
  - `LoginFormCard`: thêm banner cho `reason=role_changed` và `reason=account_locked`.

### Task 5: Full Local Verification & Branch Readiness
- [ ] Chạy `node scripts/check-loc.js`
- [ ] Backend: `prisma:generate`, `typecheck`, `lint`, `build`, `test:cov`, `test:integration`, `test:e2e`
- [ ] Frontend: `typecheck`, `lint`, `test:unit`, `build`, Playwright E2E (`phase2-edge-cases.spec.ts`, `phase09-notifications-and-cleanup.spec.ts` và các spec liên quan)
- [ ] Cập nhật `PROJECT_PROGRESS.md` và commit sạch trên `fix/role-change-flow` (không merge `develop`, không push remote).
