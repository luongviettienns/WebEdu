'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ASSESSMENT_TYPE_LABELS, type AssessmentType } from '@/features/assessments/api/assessments.api';
import {
  getMyAssignments,
  isSubmittedAssignmentStatus,
  type StudentAssignmentListItemDto,
} from '@/features/assignments/api/assignments.api';
import { StudentAssignmentsList } from '@/features/assignments/components/StudentAssignmentsList';
import { useWindowEventRefreshTick } from '@/features/common/hooks/useWindowEventRefreshTick';
import { isStudentScoreVisible } from '@/features/grading/utils/grading-status';
import { NOTIFICATIONS_CHANGED_EVENT } from '@/features/notifications/utils/notification-time.util';
import { extractErrorMessage, peekPortalCache } from '@/lib/api-client';

const REFRESH_EVENTS = [NOTIFICATIONS_CHANGED_EVENT] as const;

type StatusFilter =
  | 'all'
  | 'pending'
  | 'not_started'
  | 'in_progress'
  | 'overdue'
  | 'submitted'
  | 'graded';

function matchesStatusFilter(item: StudentAssignmentListItemDto, statusFilter: StatusFilter): boolean {
  const submitted = isSubmittedAssignmentStatus(item.status);
  switch (statusFilter) {
    case 'all':
      return true;
    case 'pending':
      return !submitted;
    case 'not_started':
      return !submitted && !item.isOverdue && item.status === 'NOT_STARTED';
    case 'in_progress':
      return !submitted && !item.isOverdue && item.status === 'IN_PROGRESS';
    case 'overdue':
      return !submitted && item.isOverdue;
    case 'submitted':
      return submitted;
    case 'graded':
      return isStudentScoreVisible(item.status);
  }
}

function matchesDueDateRange(dueAt: string, fromDate: string, toDate: string): boolean {
  if (!fromDate && !toDate) return true;
  const dueMs = new Date(dueAt).getTime();
  if (Number.isNaN(dueMs)) return false;
  if (fromDate) {
    const fromMs = new Date(`${fromDate}T00:00:00+07:00`).getTime();
    if (!Number.isNaN(fromMs) && dueMs < fromMs) return false;
  }
  if (toDate) {
    const toMs = new Date(`${toDate}T23:59:59.999+07:00`).getTime();
    if (!Number.isNaN(toMs) && dueMs > toMs) return false;
  }
  return true;
}

export function StudentAssignmentsView({ onAuthError }: { onAuthError: (err: unknown) => boolean }) {
  const [items, setItems] = useState<StudentAssignmentListItemDto[]>(
    () => peekPortalCache<{ items: StudentAssignmentListItemDto[] }>('/assignments/me')?.items ?? [],
  );
  const [loading, setLoading] = useState(() => !peekPortalCache('/assignments/me'));
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | AssessmentType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [isDesktop, setIsDesktop] = useState(true);
  const syncTick = useWindowEventRefreshTick(REFRESH_EVENTS);

  useEffect(() => {
    const mql = window.matchMedia('(min-width: 768px)');
    const update = () => setIsDesktop(mql.matches);
    update();
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      if (retry || !peekPortalCache('/assignments/me')) {
        setLoading(true);
      }
      setError('');
      try {
        const res = await getMyAssignments({ signal: controller.signal });
        if (!controller.signal.aborted) setItems(res.items ?? []);
      } catch (err) {
        if (controller.signal.aborted || onAuthError(err)) return;
        setError(extractErrorMessage(err, 'Không thể tải danh sách bài tập'));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [onAuthError, syncTick, retry]);

  const classOptions = useMemo(() => {
    const map = new Map<string, { id: string; code: string; name: string }>();
    for (const item of items) {
      if (!map.has(item.classId)) {
        map.set(item.classId, { id: item.classId, code: item.classCode, name: item.className });
      }
    }
    return Array.from(map.values());
  }, [items]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleItems = items.filter((item) => {
    if (!matchesStatusFilter(item, statusFilter)) return false;
    if (classFilter !== 'all' && item.classId !== classFilter) return false;
    if (typeFilter !== 'all' && item.assessmentType !== typeFilter) return false;
    if (!matchesDueDateRange(item.dueAt, fromDate, toDate)) return false;
    if (
      normalizedQuery &&
      !item.assessmentTitle.toLowerCase().includes(normalizedQuery) &&
      !item.classCode.toLowerCase().includes(normalizedQuery)
    ) {
      return false;
    }
    return true;
  });
  const hasActiveFilter =
    statusFilter !== 'all' ||
    classFilter !== 'all' ||
    typeFilter !== 'all' ||
    normalizedQuery !== '' ||
    fromDate !== '' ||
    toDate !== '';

  const resetFilters = () => {
    setStatusFilter('all');
    setClassFilter('all');
    setTypeFilter('all');
    setSearchQuery('');
    setFromDate('');
    setToDate('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--line)] pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--ink)]">Bài tập &amp; Đề thi</h1>
        <span className="num text-xs font-medium text-[var(--ink-3)]">
          {visibleItems.length}/{items.length} bài
        </span>
      </div>

      <section
        aria-label="Bộ lọc bài tập"
        className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-xs"
      >
        <div className="grid grid-cols-2 gap-2.5 md:flex md:flex-wrap md:items-center md:gap-3">
          <input
            type="search"
            aria-label="Tìm kiếm bài tập"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm theo tên bài, mã lớp..."
            className="col-span-2 h-9 w-full rounded-lg border border-[var(--line-2)] bg-white px-3 text-xs text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:border-[var(--ink-2)] focus:outline-none md:min-w-[200px] md:flex-1"
          />

          <select
            aria-label="Lọc theo lớp"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="h-9 w-full rounded-lg border border-[var(--line-2)] bg-white px-3 text-xs font-medium text-[var(--ink-2)] focus:border-[var(--ink-2)] focus:outline-none md:w-auto"
          >
            <option value="all">Tất cả lớp</option>
            {classOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo loại"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | AssessmentType)}
            className="h-9 w-full rounded-lg border border-[var(--line-2)] bg-white px-3 text-xs font-medium text-[var(--ink-2)] focus:border-[var(--ink-2)] focus:outline-none md:w-auto"
          >
            <option value="all">Tất cả loại</option>
            {Object.entries(ASSESSMENT_TYPE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo trạng thái"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="col-span-2 h-9 w-full rounded-lg border border-[var(--line-2)] bg-white px-3 text-xs font-medium text-[var(--ink-2)] focus:border-[var(--ink-2)] focus:outline-none md:w-auto"
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="pending">Cần làm</option>
            <option value="not_started">Chưa làm</option>
            <option value="in_progress">Đang làm</option>
            <option value="overdue">Đã quá hạn</option>
            <option value="submitted">Đã nộp</option>
            <option value="graded">Đã có điểm</option>
          </select>

          <div className="col-span-2 flex items-center justify-between gap-2 rounded-lg border border-[var(--line-2)] bg-white px-2.5 py-1 md:justify-start">
            <span className="text-[11px] font-medium text-[var(--ink-3)]">Hạn</span>
            <input
              type="date"
              aria-label="Hạn nộp từ ngày"
              value={fromDate}
              max={toDate || undefined}
              onChange={(e) => setFromDate(e.target.value)}
              className="num h-7 min-w-0 flex-1 bg-transparent text-xs text-[var(--ink)] focus:outline-none md:flex-none"
            />
            <span className="text-xs text-[var(--ink-3)]">–</span>
            <input
              type="date"
              aria-label="Hạn nộp đến ngày"
              value={toDate}
              min={fromDate || undefined}
              onChange={(e) => setToDate(e.target.value)}
              className="num h-7 min-w-0 flex-1 bg-transparent text-xs text-[var(--ink)] focus:outline-none md:flex-none"
            />
          </div>

          {hasActiveFilter ? (
            <button
              type="button"
              onClick={resetFilters}
              className="col-span-2 h-9 rounded-lg px-2.5 text-xs font-semibold text-[var(--blue)] transition-colors hover:bg-[var(--blue-soft)] md:w-auto"
            >
              Xóa lọc
            </button>
          ) : null}
        </div>
      </section>

      {error ? (
        <div role="alert" className="rounded-xl border border-[var(--red)]/30 bg-[var(--red-soft)] p-4 text-sm text-[var(--red-ink)]">
          <p>{error}</p>
          <button type="button" className="mt-2 font-semibold underline" onClick={() => setRetry((n) => n + 1)}>Thử lại</button>
        </div>
      ) : loading ? (
        <div role="status" className="rounded-2xl border border-[var(--line)] bg-white p-10 text-center text-sm text-[var(--ink-2)]">
          Đang tải danh sách bài tập...
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="rounded-2xl border border-[var(--line)] bg-white p-10 text-center text-sm text-[var(--ink-2)]">
          {hasActiveFilter ? (
            <div className="space-y-2">
              <p>Không có bài tập nào khớp bộ lọc.</p>
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs font-semibold text-[var(--blue)] underline"
              >
                Xóa bộ lọc
              </button>
            </div>
          ) : (
            'Chưa có bài tập hoặc đề kiểm tra nào được giao.'
          )}
        </div>
      ) : (
        <StudentAssignmentsList items={visibleItems} isDesktop={isDesktop} />
      )}
    </div>
  );
}
