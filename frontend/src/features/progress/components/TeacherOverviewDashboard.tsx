'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { ClassStatusBadge } from '@/features/classes/components/ClassesTableSection';
import { useWindowEventRefreshTick } from '@/features/common/hooks/useWindowEventRefreshTick';
import { NOTIFICATIONS_CHANGED_EVENT } from '@/features/notifications/utils/notification-time.util';
import { getTeacherOverview } from '@/features/progress/api/progress.api';
import { TeacherOverviewActionColumn } from '@/features/progress/components/TeacherOverviewActionColumn';
import type { TeacherOverviewResponseDto } from '@/features/progress/types/progress.types';
import { extractErrorMessage, peekPortalCache } from '@/lib/api-client';
import { formatDateDdMmYyyy } from '@/lib/utils/date';

const REFRESH_EVENTS = [NOTIFICATIONS_CHANGED_EVENT] as const;

export function TeacherOverviewDashboard({
  onAuthError,
}: {
  onAuthError?: (error: unknown) => boolean;
}) {
  const [data, setData] = useState<TeacherOverviewResponseDto | null>(
    () => peekPortalCache<TeacherOverviewResponseDto>('/progress/teacher-overview') ?? null,
  );
  const [loading, setLoading] = useState(() => !peekPortalCache('/progress/teacher-overview'));
  const [error, setError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const syncTick = useWindowEventRefreshTick(REFRESH_EVENTS);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      if (reloadTick > 0 || !peekPortalCache('/progress/teacher-overview')) {
        setLoading(true);
      }
      setError('');
      try {
        const res = await getTeacherOverview({ signal: controller.signal });
        if (controller.signal.aborted) return;
        setData(res);
      } catch (err) {
        if (controller.signal.aborted || onAuthError?.(err)) return;
        setError(extractErrorMessage(err, 'Không thể tải tổng quan giảng dạy lúc này.'));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [reloadTick, syncTick, onAuthError]);

  if (!data && loading) {
    return (
      <div
        role="status"
        className="rounded-2xl border border-[var(--line)] bg-white p-10 text-center text-sm text-[var(--ink-2)]"
      >
        Đang tải dữ liệu giảng dạy...
      </div>
    );
  }

  if (!data && error) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--red)]/30 bg-[var(--red-soft)] p-5 text-sm font-medium text-[var(--red-ink)]"
      >
        <span>{error}</span>
        <button
          type="button"
          onClick={() => setReloadTick((t) => t + 1)}
          className="rounded-lg border border-[var(--red)]/40 bg-white px-3.5 py-1.5 text-xs font-semibold hover:bg-[var(--hover)]"
        >
          Thử lại
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { kpis, classes, actionItems, todaySessions, upcomingSessions } = data;

  return (
    <div className="space-y-6">
      <section
        aria-label="Chỉ số giảng dạy"
        data-testid="teacher-overview-kpis"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <Link
          href="/teacher/schedules"
          className="rounded-2xl border border-[var(--line)] bg-white p-5 shadow-xs transition-colors hover:bg-[var(--hover)]/50"
        >
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-2)]">
            Buổi dạy hôm nay
          </div>
          <div className="font-num mt-2 text-2xl font-bold text-[var(--blue)]">
            {kpis.todaySessionsCount}
          </div>
        </Link>

        <div className="rounded-2xl border border-[var(--line)] bg-white p-5 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-2)]">
            Chưa điểm danh
          </div>
          <div
            className={`font-num mt-2 text-2xl font-bold ${
              kpis.missedAttendanceCount > 0 ? 'text-[var(--red)]' : 'text-[var(--ink)]'
            }`}
          >
            {kpis.missedAttendanceCount}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-white p-5 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-2)]">
            Bài chờ chấm
          </div>
          <div
            className={`font-num mt-2 text-2xl font-bold ${
              kpis.pendingGradingCount > 0 ? 'text-[var(--amber)]' : 'text-[var(--ink)]'
            }`}
          >
            {kpis.pendingGradingCount}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-white p-5 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-2)]">
            Buổi đã dạy tháng này
          </div>
          <div className="font-num mt-2 text-2xl font-bold text-[var(--jade)]">
            {kpis.completedSessionsThisMonth}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section
          aria-label="Lớp đang phụ trách"
          data-testid="teacher-overview-classes"
          className="min-w-0 rounded-2xl border border-[var(--line)] bg-white p-5 shadow-xs xl:col-span-8"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
            <h2 className="text-base font-bold text-[var(--ink)]">Lớp đang phụ trách</h2>
            <Link
              href="/teacher/classes"
              className="text-xs font-semibold text-[var(--blue)] hover:underline"
            >
              Xem tất cả ({classes.length})
            </Link>
          </div>

          {classes.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--ink-3)]">
              Hiện chưa có lớp đang học hoặc sắp mở được phân công cho bạn.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--line)] text-xs uppercase text-[var(--ink-3)]">
                    <th className="py-2.5 pr-3 font-semibold">Lớp</th>
                    <th className="py-2.5 pr-3 font-semibold">Trạng thái</th>
                    <th className="py-2.5 pr-3 font-semibold">Học viên</th>
                    <th className="py-2.5 pr-3 font-semibold">Tiến độ</th>
                    <th className="py-2.5 pr-3 font-semibold">Cần xử lý</th>
                    <th className="py-2.5 font-semibold">Buổi tiếp theo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {classes.map((cls) => (
                    <tr key={cls.classId} className="hover:bg-[var(--hover)]/50">
                      <td className="py-3 pr-3">
                        <Link
                          href={`/teacher/classes/${cls.classId}`}
                          className="num font-bold text-[var(--ink)] hover:text-[var(--blue)] hover:underline"
                        >
                          {cls.classCode}
                        </Link>
                        <div className="text-xs text-[var(--ink-3)]">{cls.levelLabel}</div>
                      </td>
                      <td className="py-3 pr-3">
                        <ClassStatusBadge status={cls.status} />
                      </td>
                      <td className="num py-3 pr-3 text-[var(--ink-2)]">{cls.enrolledCount}</td>
                      <td className="num py-3 pr-3 text-xs text-[var(--ink-2)]">
                        <div>
                          {cls.completedSessionsCount}/{cls.totalSessions} buổi ({cls.progressPercent}%)
                        </div>
                      </td>
                      <td className="py-3 pr-3 text-xs">
                        {cls.missedAttendanceCount === 0 && cls.pendingGradingCount === 0 ? (
                          <span className="text-[var(--ink-3)]">—</span>
                        ) : (
                          <div className="space-y-0.5">
                            {cls.missedAttendanceCount > 0 ? (
                              <div className="font-semibold text-[var(--red)]">
                                {cls.missedAttendanceCount} chưa điểm danh
                              </div>
                            ) : null}
                            {cls.pendingGradingCount > 0 ? (
                              <div className="font-semibold text-[var(--amber)]">
                                {cls.pendingGradingCount} bài chờ chấm
                              </div>
                            ) : null}
                          </div>
                        )}
                      </td>
                      <td className="num py-3 text-xs text-[var(--ink-2)]">
                        {cls.nextSession
                          ? `${formatDateDdMmYyyy(cls.nextSession.sessionDate)} · ${cls.nextSession.startTime}`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <TeacherOverviewActionColumn
          actionItems={actionItems}
          todaySessions={todaySessions}
          upcomingSessions={upcomingSessions}
        />
      </div>
    </div>
  );
}
