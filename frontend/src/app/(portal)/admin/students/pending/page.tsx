'use client';

import React, { useEffect, useState } from 'react';
import { PortalGuardView } from '@/features/auth/components/AccessDeniedState';
import { usePortalSession } from '@/features/auth/hooks/usePortalSession';
import { type AuthUserDto } from '@/features/auth/api/auth.api';
import { useWindowEventRefreshTick } from '@/features/common/hooks/useWindowEventRefreshTick';
import { NOTIFICATIONS_CHANGED_EVENT } from '@/features/notifications/utils/notification-time.util';
import {
  listAvailableClasses,
  listPendingEnrollmentStudents,
  type AvailableClassDto,
  type PendingStudentDto,
} from '@/features/students/api/students.api';
import { AssignInitialClassModal } from '@/features/students/components/AssignInitialClassModal';
import { PendingStudentListTable } from '@/features/students/components/PendingStudentListTable';
import { PENDING_ENROLLMENT_UPDATED_EVENT } from '@/features/students/hooks/usePendingEnrollmentCount';
import { extractErrorMessage, peekPortalCache } from '@/lib/api-client';
import { type Role } from '@/types/user';

const ALLOWED_ROLES: readonly Role[] = ['ADMIN'];
const PENDING_REFRESH_EVENTS = [
  NOTIFICATIONS_CHANGED_EVENT,
  PENDING_ENROLLMENT_UPDATED_EVENT,
] as const;

interface PendingEnrollmentStudentsContentProps {
  currentUser: AuthUserDto;
  onAuthError: (error: unknown) => boolean;
}

function PendingEnrollmentStudentsContent({
  onAuthError,
}: PendingEnrollmentStudentsContentProps) {
  const [pendingStudents, setPendingStudents] = useState<PendingStudentDto[]>(
    () => peekPortalCache<{ items: PendingStudentDto[] }>('/students/pending-enrollment')?.items ?? [],
  );
  const [availableClasses, setAvailableClasses] = useState<AvailableClassDto[]>(
    () => peekPortalCache<{ items: AvailableClassDto[] }>('/students/available-classes')?.items ?? [],
  );
  const [totalPending, setTotalPending] = useState<number>(() => {
    const cached = peekPortalCache<{ items: PendingStudentDto[]; totalPending: number }>(
      '/students/pending-enrollment',
    );
    return cached?.totalPending ?? cached?.items?.length ?? 0;
  });
  const [loading, setLoading] = useState<boolean>(
    () =>
      !(
        peekPortalCache('/students/pending-enrollment') &&
        peekPortalCache('/students/available-classes')
      ),
  );
  const [errorBanner, setErrorBanner] = useState<string>('');
  const [successBanner, setSuccessBanner] = useState<string>('');
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const syncTick = useWindowEventRefreshTick(PENDING_REFRESH_EVENTS);
  const [targetStudent, setTargetStudent] = useState<PendingStudentDto | null>(
    null,
  );

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const [queueResp, classesResp] = await Promise.all([
          listPendingEnrollmentStudents(undefined, {
            signal: controller.signal,
          }),
          listAvailableClasses({ signal: controller.signal }),
        ]);
        if (controller.signal.aborted) return;
        const items = queueResp.items ?? [];
        const classes = classesResp.items ?? [];
        setPendingStudents(items);
        setAvailableClasses(classes);
        setTotalPending(queueResp.totalPending ?? items.length);
        setErrorBanner('');
      } catch (error) {
        if (controller.signal.aborted) return;
        if (onAuthError(error)) return;
        setErrorBanner(
          extractErrorMessage(
            error,
            'Không thể tải danh sách tài khoản chờ xếp lớp',
          ),
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    })();

    return () => {
      controller.abort();
    };
  }, [refreshTick, syncTick, onAuthError]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--line)] pb-4 sm:items-end">
        <div>
          <div className="font-han text-xs tracking-widest text-[var(--red)] uppercase mb-1">
            待分班 · HÀNG ĐỢI XẾP LỚP
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--ink)]">
            Tài Khoản Chờ Xếp Lớp
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-2)] font-normal">
            Tài khoản học viên tự đăng ký đang chờ quản trị viên phân công lớp học ban đầu.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink-2)] num">
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${
              totalPending > 0 ? 'bg-[var(--amber)]' : 'bg-[var(--line-2)]'
            }`}
          />
          <span>
            Chờ xử lý:{' '}
            <strong className="font-semibold text-[var(--ink)]">
              {loading ? '—' : totalPending}
            </strong>{' '}
            tài khoản
          </span>
        </div>
      </div>

      {successBanner && (
        <div
          role="status"
          className="rounded-xl border border-[var(--jade)]/30 bg-[var(--jade-soft)] p-3.5 text-sm font-medium text-[var(--jade)]"
        >
          {successBanner}
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--red)]/30 bg-[var(--red-soft)] p-3.5 text-sm font-medium text-[var(--red-ink)]"
        >
          {errorBanner}
        </div>
      )}

      <PendingStudentListTable
        students={pendingStudents}
        loading={loading}
        onAssignClass={setTargetStudent}
      />

      {targetStudent && (
        <AssignInitialClassModal
          targetStudent={targetStudent}
          availableClasses={availableClasses}
          onClose={() => setTargetStudent(null)}
          onSuccess={(studentFullName, assignedClassCode) => {
            setTargetStudent(null);
            setSuccessBanner(
              `Đã xếp học viên ${studentFullName} vào lớp ${assignedClassCode} thành công.`,
            );
            setLoading(true);
            setRefreshTick((t) => t + 1);
          }}
          onAuthError={onAuthError}
        />
      )}
    </div>
  );
}

export default function PendingStudentsPage() {
  const { status, user, errorMessage, handleApiAuthError } =
    usePortalSession(ALLOWED_ROLES);

  if (status !== 'authorized' || !user) {
    return (
      <PortalGuardView
        status={status === 'authorized' ? 'checking' : status}
        currentUser={user}
        errorMessage={errorMessage}
      />
    );
  }

  return (
    <PendingEnrollmentStudentsContent
      currentUser={user}
      onAuthError={handleApiAuthError}
    />
  );
}
