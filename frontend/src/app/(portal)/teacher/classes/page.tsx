'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import type { AuthUserDto } from '@/features/auth/api/auth.api';
import { PortalGuardView } from '@/features/auth/components/AccessDeniedState';
import { usePortalSession } from '@/features/auth/hooks/usePortalSession';
import { listClasses } from '@/features/classes/api/classes.api';
import { ClassListFilters, ListBanners } from '@/features/classes/components/ClassListFilters';
import { ClassesTableSection } from '@/features/classes/components/ClassesTableSection';
import { useClassList } from '@/features/classes/hooks/useClassList';
import { resolveClassListPermissions } from '@/features/classes/permissions/class-permissions';
import { buildQueryString, clearPortalReadCache, peekPortalCache } from '@/lib/api-client';
import type { Role } from '@/types/user';

const ALLOWED_ROLES: readonly Role[] = ['TEACHER', 'ADMIN'];

/**
 * Số lớp đang phụ trách (Sắp mở + Đang học) — độc lập bộ lọc/phân trang của bảng:
 * luôn đếm trên toàn bộ lớp của giáo viên từ server.
 */
function useResponsibleClassCount(
  teacherId: string | undefined,
  onAuthError: (error: unknown) => boolean,
  refreshKey: number,
) {
  const endpoint = `/classes${buildQueryString({
    teacherId: teacherId || undefined,
    page: 1,
    limit: 1,
  })}`;
  const [count, setCount] = useState<number | null>(
    () => peekPortalCache<{ total: number }>(endpoint)?.total ?? null,
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await listClasses({ teacherId, includeEnded: false, page: 1, limit: 1 }, controller.signal);
        if (controller.signal.aborted) return;
        setCount(res.total);
        setFailed(false);
      } catch (error) {
        if (controller.signal.aborted || onAuthError(error)) return;
        setFailed(true);
      }
    })();
    return () => controller.abort();
  }, [teacherId, onAuthError, refreshKey]);

  return { count, failed };
}

function TeacherClassesContent({
  profile,
  onAuthError,
}: {
  profile: AuthUserDto;
  onAuthError: (error: unknown) => boolean;
}) {
  const hasAdminRole = resolveClassListPermissions(profile.roles).canViewAllClasses;
  // Tài khoản kiêm Admin: API trả toàn bộ lớp nên khóa cứng theo chính mình để xem "lớp của tôi".
  const fixedTeacherId = hasAdminRole ? profile.id : undefined;
  const list = useClassList({
    fixedTeacherId,
    onAuthError,
    errorFallback: 'Không thể tải danh sách lớp học phụ trách',
  });
  const [refreshKey, setRefreshKey] = useState(0);
  const responsible = useResponsibleClassCount(fixedTeacherId, onAuthError, refreshKey);

  const retry = useCallback(() => {
    clearPortalReadCache();
    list.refresh();
    setRefreshKey((k) => k + 1);
  }, [list]);

  const countText =
    responsible.count !== null ? String(responsible.count) : responsible.failed ? '—' : '…';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--line)] pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--ink)]">Lớp Học Phụ Trách</h1>
        <span className="num text-xs font-medium text-[var(--ink-2)]">
          Đang phụ trách:{' '}
          <strong data-testid="responsible-class-count" className="text-[var(--ink)]">
            {countText}
          </strong>{' '}
          lớp
        </span>
      </div>

      <ClassListFilters
        search={list.filters.search}
        onSearchChange={list.setSearch}
        searchPlaceholder="Tìm theo mã lớp học..."
        status={list.filters.status}
        onStatusChange={list.setStatus}
        includeEnded={list.filters.includeEnded}
        onIncludeEndedChange={list.setIncludeEnded}
        includeEndedLabel="Hiện lớp đã kết thúc (Chỉ xem)"
        totalLabel={`Tổng: ${list.total} lớp học`}
      >
        {hasAdminRole ? (
          <Link
            href="/admin/classes"
            className="rounded-lg bg-[var(--red)] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--red-ink)]"
          >
            Quản lý toàn bộ lớp học
          </Link>
        ) : null}
      </ClassListFilters>

      <ListBanners error={list.error} isStale={list.isStale} onRetry={retry} />

      <ClassesTableSection
        classes={list.items}
        loading={list.loading}
        detailBasePath="/teacher/classes"
        showTeacherColumn={false}
        hasActiveFilters={list.hasActiveFilters}
        onClearFilters={list.clearFilters}
        emptyTitle="Hiện chưa có lớp học nào được phân công giảng dạy"
        emptyDescription="Khi bộ phận Giáo vụ mở lớp HSK mới và gán giáo viên phụ trách, thông tin lớp học, danh sách học viên cùng lịch lên lớp sẽ hiển thị đầy đủ tại đây."
        pagination={{ page: list.page, limit: list.pageSize, total: list.total, onPageChange: list.setPage }}
      />
    </div>
  );
}

export default function TeacherClassesPage() {
  const { status, user, errorMessage, handleApiAuthError } = usePortalSession(ALLOWED_ROLES);

  if (status !== 'authorized' || !user) {
    return (
      <PortalGuardView
        status={status === 'authorized' ? 'checking' : status}
        currentUser={user}
        errorMessage={errorMessage}
      />
    );
  }

  return <TeacherClassesContent profile={user} onAuthError={handleApiAuthError} />;
}
