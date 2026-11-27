'use client';

import React, { useState } from 'react';
import { notifyPortalIdentityRefresh } from '@/features/auth/hooks/usePortalSession';
import { BaseDialog } from '@/features/common/components/BaseDialog';
import {
  updateSystemUserRoles,
  type SystemUserDto,
} from '@/features/system-settings/api/system-settings.api';
import {
  resolveStatusOptionsForRoles,
  syncStatusForRoleSelection,
  validateAdultStudentDob,
} from '@/features/system-settings/utils/role-status-form.util';
import { extractErrorMessage } from '@/lib/api-client';
import { ROLE_LABELS, type Role, type UserStatus } from '@/types/user';

const ALL_ROLES: Role[] = ['SUPERADMIN', 'ADMIN', 'TEACHER', 'STUDENT'];

interface EditUserRolesModalProps {
  editingUser: SystemUserDto;
  currentUserId: string;
  onClose: () => void;
  onSuccess: (updatedFullName: string) => void;
  onAuthError: (error: unknown) => boolean;
}

export function EditUserRolesModal({
  editingUser,
  currentUserId,
  onClose,
  onSuccess,
  onAuthError,
}: EditUserRolesModalProps) {
  const isSelf = editingUser.id === currentUserId;
  const hasEnrollmentHistory =
    editingUser.hasEnrollmentHistory ??
    (editingUser.status === 'ACTIVE' &&
      editingUser.roles.length === 1 &&
      editingUser.roles[0] === 'STUDENT');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [editRoles, setEditRoles] = useState<Role[]>([...editingUser.roles]);
  const [editStatus, setEditStatus] = useState<UserStatus>(editingUser.status);
  const [editUserError, setEditUserError] = useState<string>('');
  const [savingUser, setSavingUser] = useState<boolean>(false);

  const needsStudentDate = editRoles.includes('STUDENT') && !editingUser.hasStudentProfile;
  const statusOptions = resolveStatusOptionsForRoles(editRoles, hasEnrollmentHistory);
  const rolesChanged =
    editRoles.length !== editingUser.roles.length ||
    editRoles.some((r) => !editingUser.roles.includes(r));
  const statusChanged = editStatus !== editingUser.status;
  const willRevokeTargetSessions = !isSelf && (rolesChanged || statusChanged);

  const handleToggleRole = (role: Role) => {
    const nextRoles = editRoles.includes(role)
      ? editRoles.filter((r) => r !== role)
      : [...editRoles, role];
    setEditRoles(nextRoles);
    if (!isSelf) {
      setEditStatus((prev) =>
        syncStatusForRoleSelection(nextRoles, prev, hasEnrollmentHistory),
      );
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setEditUserError('');

    if (editRoles.length === 0) {
      setEditUserError('Tài khoản phải có ít nhất một vai trò');
      return;
    }

    if (isSelf && editStatus === 'INACTIVE') {
      setEditUserError('Không thể tự vô hiệu hóa chính mình');
      return;
    }
    if (isSelf && !editRoles.includes('SUPERADMIN')) {
      setEditUserError('Không thể tự gỡ vai trò Superadmin của chính mình');
      return;
    }

    if (!rolesChanged && !statusChanged) {
      onClose();
      return;
    }

    if (needsStudentDate) {
      const dobError = validateAdultStudentDob(dateOfBirth);
      if (dobError) {
        setEditUserError(dobError);
        return;
      }
    }

    setSavingUser(true);
    try {
      await updateSystemUserRoles(editingUser.id, {
        expectedRevision: editingUser.revision,
        ...(needsStudentDate ? { dateOfBirth } : {}),
        ...(rolesChanged ? { roles: editRoles } : {}),
        ...(statusChanged ? { status: editStatus } : {}),
      });
      if (isSelf) {
        notifyPortalIdentityRefresh();
      }
      onSuccess(editingUser.fullName);
    } catch (error) {
      if (onAuthError(error)) {
        return;
      }
      setEditUserError(
        extractErrorMessage(
          error,
          'Không thể cập nhật vai trò (không được gỡ Superadmin cuối cùng)',
        ),
      );
    } finally {
      setSavingUser(false);
    }
  };

  return (
    <BaseDialog
      title="Gán Đa Vai Trò & Trạng Thái"
      onClose={onClose}
      busy={savingUser}
      maxWidthClass="max-w-md"
    >
        <p className="text-xs text-[var(--ink-2)]">
          Tài khoản: <strong>{editingUser.fullName}</strong> (
          {editingUser.email})
        </p>

        {editUserError ? (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-[var(--red)]/30 bg-[var(--red-soft)] p-3 text-xs font-medium text-[var(--red-ink)]"
          >
            {editUserError}
          </div>
        ) : null}

        <form
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          className="mt-4 space-y-4"
        >
          <div className="space-y-1.5">
            <span className="block text-sm font-medium text-[var(--ink)]">
              Vai trò (Chọn một hoặc nhiều vai trò)
            </span>
            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] p-3.5">
              {ALL_ROLES.map((role) => {
                const isSuperadminSelf = isSelf && role === 'SUPERADMIN';
                return (
                  <label
                    key={role}
                    className={`inline-flex items-center gap-2 text-xs font-semibold text-[var(--ink)] ${
                      isSuperadminSelf
                        ? 'cursor-not-allowed opacity-60'
                        : 'cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={editRoles.includes(role)}
                      disabled={isSuperadminSelf}
                      onChange={() => handleToggleRole(role)}
                      className="h-4 w-4 rounded border-[var(--line-2)] accent-[var(--red)] disabled:cursor-not-allowed"
                    />
                    <span>{ROLE_LABELS[role]}</span>
                    {isSuperadminSelf && (
                      <span className="text-[10px] text-[var(--ink-2)] font-normal">
                        (Khóa)
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          </div>

          {needsStudentDate && (
            <div className="space-y-1">
              <label className="block text-sm font-medium text-[var(--ink)]">
                Ngày sinh học viên <span className="text-[var(--red)]">*</span>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-[var(--line-2)] px-3 py-2 text-sm"
                />
              </label>
              <p className="text-[11px] text-[var(--ink-2)]">
                Chỉ gán trực tiếp vai trò Học viên cho người từ 16 tuổi trở lên.
              </p>
            </div>
          )}
          <div className="space-y-1.5">
            <label
              htmlFor="edit-sys-status"
              className="block text-sm font-medium text-[var(--ink)]"
            >
              Trạng thái tài khoản
            </label>
            <select
              id="edit-sys-status"
              value={editStatus}
              disabled={isSelf}
              onChange={(e) => setEditStatus(e.target.value as UserStatus)}
              className="w-full rounded-lg border border-[var(--line-2)] bg-white px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--blue)] focus:outline-none disabled:bg-[var(--surface-2)] disabled:cursor-not-allowed disabled:text-[var(--ink-2)]"
            >
              {statusOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {isSelf ? (
              <p className="text-[11px] text-[var(--ink-2)]">
                Bạn không thể tự vô hiệu hóa tài khoản của chính mình.
              </p>
            ) : editStatus === 'PENDING_CLASS' ? (
              <p className="text-[11px] text-[var(--ink-2)]">
                Học viên chưa xếp lớp sẽ ở trạng thái Chờ xếp lớp cho đến khi được xếp lớp ban đầu.
              </p>
            ) : null}
          </div>

          {willRevokeTargetSessions ? (
            <div
              role="note"
              className="rounded-xl border border-[var(--amber)]/30 bg-[var(--amber-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--amber)]"
            >
              Lưu thay đổi sẽ đăng xuất tài khoản này khỏi phiên đăng nhập hiện tại và yêu cầu đăng nhập lại.
            </div>
          ) : null}

          <div className="flex justify-end gap-2 border-t border-[var(--line)] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--line-2)] bg-white px-4 py-2 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--hover)]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingUser}
              className="rounded-lg bg-[var(--red)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--red-ink)] disabled:opacity-50"
            >
              {savingUser ? 'Đang lưu...' : 'Lưu phân quyền'}
            </button>
          </div>
        </form>
    </BaseDialog>
  );
}
