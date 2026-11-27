'use client';

import React from 'react';
import { PaginationBar } from '@/features/common/components/PaginationBar';
import { TableSkeletonRows } from '@/features/common/components/TableSkeletonRows';
import { type AuditLogItemDto } from '@/features/system-settings/api/system-settings.api';
import { formatDateTimeVn } from '@/lib/utils/date';
import { ROLE_LABELS } from '@/types/user';

const AUDIT_ACTION_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'UPDATE_MY_PROFILE', label: 'Cập nhật hồ sơ cá nhân' },
  { value: 'CHANGE_PASSWORD', label: 'Đổi mật khẩu' },
  { value: 'UPDATE_SYSTEM_CONFIG', label: 'Cập nhật cấu hình hệ thống' },
  { value: 'CREATE_SYSTEM_USER', label: 'Tạo tài khoản nhân sự' },
  { value: 'UPDATE_USER_ROLES_STATUS', label: 'Cập nhật phân quyền & trạng thái' },
  { value: 'CREATE_TEACHER', label: 'Tạo tài khoản giáo viên' },
  { value: 'UPDATE_TEACHER', label: 'Cập nhật hồ sơ giáo viên' },
  { value: 'UPDATE_STUDENT', label: 'Cập nhật hồ sơ học viên' },
  { value: 'ASSIGN_INITIAL_CLASS', label: 'Xếp lớp ban đầu cho học viên' },
  { value: 'COURSE_CREATED', label: 'Tạo khóa học' },
  { value: 'COURSE_UPDATED', label: 'Cập nhật khóa học' },
  { value: 'CLASS_CREATED', label: 'Tạo lớp học' },
  { value: 'CLASS_UPDATED', label: 'Cập nhật lớp học' },
  { value: 'CLASS_TEACHER_CHANGED', label: 'Thay đổi giáo viên phụ trách lớp' },
  { value: 'CLASS_COMPLETED', label: 'Kết thúc lớp học' },
  { value: 'CLASS_REOPENED', label: 'Mở lại lớp học' },
  { value: 'CLASS_STUDENTS_ENROLLED', label: 'Ghi danh học viên vào lớp' },
  { value: 'CLASS_STUDENT_TRANSFERRED', label: 'Chuyển lớp cho học viên' },
  { value: 'CLASS_STUDENT_DROPPED', label: 'Rút học viên khỏi lớp' },
];

const AUDIT_TARGET_TYPES = new Map([
  ['User', 'Tài khoản'],
  ['Class', 'Lớp học'],
  ['Course', 'Khóa học'],
  ['Assessment', 'Đề kiểm tra'],
  ['ClassAssignment', 'Bài được giao'],
  ['Submission', 'Bài nộp'],
  ['SystemSetting', 'Cài đặt hệ thống'],
  ['System', 'Hệ thống'],
]);

interface AuditLogsSectionProps {
  auditLogs: AuditLogItemDto[];
  auditLoading: boolean;
  auditErrorBanner: string;
  auditPage: number;
  auditTotal: number;
  auditActionFilter: string;
  onAuditActionChange: (action: string) => void;
  onRefresh: () => void;
  onPrevPage: () => void;
  onNextPage: () => void;
}

export function AuditLogsSection({
  auditLogs,
  auditLoading,
  auditErrorBanner,
  auditPage,
  auditTotal,
  auditActionFilter,
  onAuditActionChange,
  onRefresh,
  onPrevPage,
  onNextPage,
}: AuditLogsSectionProps) {
  return (
    <section className="rounded-2xl border border-[var(--line)] bg-white p-6 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--line)] pb-4">
        <div>
          <h2 className="text-lg font-bold text-[var(--ink)]">
            4. Nhật ký hệ thống
          </h2>
          <p className="text-xs text-[var(--ink-2)]">
            Lịch sử thao tác quản trị trên hệ thống (sắp xếp theo thời gian mới nhất)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Lọc theo hành động"
            value={auditActionFilter}
            onChange={(e) => onAuditActionChange(e.target.value)}
            className="w-full truncate sm:w-[220px] rounded-lg border border-[var(--line-2)] bg-white px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--blue)] focus:outline-none"
          >
            <option value="">Tất cả hành động</option>
            {AUDIT_ACTION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={auditLoading}
            onClick={onRefresh}
            className="rounded-lg border border-[var(--line-2)] bg-white px-3.5 py-2 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--hover)] disabled:opacity-50 transition-colors"
          >
            {auditLoading ? 'Đang tải...' : 'Làm mới'}
          </button>
        </div>
      </div>

      {auditErrorBanner ? (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-[var(--red)]/30 bg-[var(--red-soft)] p-3.5 text-sm font-medium text-[var(--red-ink)]"
        >
          {auditErrorBanner}
        </div>
      ) : null}

      <div
        className="mt-4 min-h-[280px] overflow-x-auto"
        tabIndex={0}
        role="region"
        aria-label="Bảng nhật ký kiểm toán"
        aria-busy={auditLoading}
      >
        <table className="min-w-full divide-y divide-[var(--line)] text-left text-sm">
          <thead className="bg-[var(--surface-2)] text-xs font-semibold uppercase tracking-wider text-[var(--ink-2)]">
            <tr>
              <th className="w-[155px] px-4 py-3">Thời gian</th>
              <th className="min-w-[180px] px-4 py-3">Người thao tác</th>
              <th className="min-w-[200px] px-4 py-3">Hành động</th>
              <th className="min-w-[160px] px-4 py-3">Đối tượng</th>
            </tr>
          </thead>
          <tbody className={`divide-y divide-[var(--line)] bg-white transition-opacity ${auditLoading && auditLogs.length > 0 ? 'opacity-60' : ''}`}>
            {auditLoading && auditLogs.length === 0 ? (
              <TableSkeletonRows
                statusLabel="Đang tải nhật ký hệ thống..."
                cellClassName="px-4 py-3"
                columnWidths={['w-28', 'w-36', 'w-40', 'w-28']}
              />
            ) : auditLogs.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  className="px-4 py-8 text-center text-sm text-[var(--ink-2)]"
                >
                  {auditActionFilter
                    ? 'Không có bản ghi nhật ký phù hợp với hành động đã chọn.'
                    : 'Chưa có bản ghi nhật ký hệ thống.'}
                </td>
              </tr>
            ) : (
              auditLogs.map((log) => {
                const actorLabel =
                  log.actor?.fullName ||
                  log.actorName ||
                  log.actor?.email ||
                  log.actorEmail ||
                  log.actorId ||
                  'Hệ thống';
                return (
                  <tr key={log.id} className="hover:bg-[var(--hover)] transition-colors">
                    <td className="px-4 py-3 font-num text-xs text-[var(--ink-2)] whitespace-nowrap">
                      {formatDateTimeVn(log.createdAt, true)}
                    </td>
                    <td className="px-4 py-3 font-medium text-[var(--ink)]">
                      {actorLabel}
                      {log.actingRole ? (
                        <span className="ml-1.5 text-xs text-[var(--ink-2)]">
                          ({ROLE_LABELS[log.actingRole] ?? log.actingRole})
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded border border-[var(--line)] bg-[var(--surface-2)] px-2 py-0.5 text-xs font-semibold text-[var(--ink)]">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[var(--ink)]">
                        {log.targetLabel || 'Không rõ đối tượng'}
                      </div>
                      <div className="mt-0.5 text-xs text-[var(--ink-2)]">
                        {AUDIT_TARGET_TYPES.get(log.targetType) ?? log.targetType}
                        {!log.targetLabel && log.targetId ? ` · #${log.targetId.slice(0, 8)}` : ''}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <PaginationBar
        page={auditPage}
        limit={20}
        total={auditTotal}
        loading={auditLoading}
        itemLabel="nhật ký"
        onPageChange={(next) => (next < auditPage ? onPrevPage() : onNextPage())}
      />
    </section>
  );
}
