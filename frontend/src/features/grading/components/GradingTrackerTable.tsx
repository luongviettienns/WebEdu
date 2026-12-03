'use client';

import React from 'react';
import { StatusTag } from '@/features/common/components/StatusTag';
import type {
  GradingTrackerFilter,
  GradingTrackerStudentRowDto,
  GradingTrackerSummaryDto,
} from '@/features/grading/api/grading.api';
import {
  formatUpdatedGradeBadge,
  getTrackerRowBadge,
} from '@/features/grading/utils/grading-status';
import { formatDateTimeVn } from '@/lib/utils/date';

interface GradingTrackerTableProps {
  filter: GradingTrackerFilter;
  students: GradingTrackerStudentRowDto[];
  summary?: GradingTrackerSummaryDto | null;
  hasSubjectiveQuestions?: boolean;
  totalPoints: number;
  loading: boolean;
  busyAction: string | null;
  onFilterChange: (next: GradingTrackerFilter) => void;
  onOpenSubmission: (submissionId: string) => void;
  onQuickConfirm: (submissionId: string) => void;
  onRecordOverdueZeroStudent: (student: GradingTrackerStudentRowDto) => void;
}

export function GradingTrackerTable({
  filter,
  students,
  summary,
  hasSubjectiveQuestions = false,
  totalPoints,
  loading,
  busyAction,
  onFilterChange,
  onOpenSubmission,
  onQuickConfirm,
  onRecordOverdueZeroStudent,
}: GradingTrackerTableProps) {
  const needsGradingCount = summary
    ? summary.submittedWaitingCount + summary.autoGradedPendingReviewCount
    : undefined;

  const filters: readonly { key: GradingTrackerFilter; label: string; count?: number }[] = [
    { key: 'ALL', label: 'Tất cả', count: summary?.totalStudents },
    { key: 'NEEDS_GRADING', label: 'Cần chấm', count: needsGradingCount },
    { key: 'CONFIRMED', label: 'Chờ công bố', count: summary?.gradedConfirmedCount },
    { key: 'PUBLISHED', label: 'Đã công bố', count: summary?.returnedPublishedCount },
    {
      key: 'OVERDUE_NOT_SUBMITTED',
      label: 'Quá hạn chưa nộp',
      count: summary?.overdueNotSubmittedCount,
    },
  ];

  const colSpan = hasSubjectiveQuestions ? 6 : 5;

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Lọc trạng thái chấm bài" className="flex flex-wrap gap-2">
        {filters.map(({ key, label, count }) => {
          const active = filter === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => onFilterChange(key)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? 'border-[var(--red)] bg-[var(--red)] text-white'
                  : 'border-[var(--line-2)] bg-white text-[var(--ink-2)] hover:bg-[var(--hover)]'
              }`}
            >
              <span>{label}</span>
              {count !== undefined ? (
                <span
                  className={`num rounded-full px-1.5 py-0.5 text-[11px] leading-none ${
                    active ? 'bg-white/20 text-white' : 'bg-[var(--surface-2)] text-[var(--ink-2)]'
                  }`}
                >
                  {count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div
        role="region"
        tabIndex={0}
        aria-label="Danh sách bài nộp cần chấm"
        className="overflow-x-auto rounded-2xl border border-[var(--line)] bg-white shadow-xs"
      >
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[var(--line)] bg-[var(--surface-2)] text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-2)]">
            <tr>
              <th scope="col" className="whitespace-nowrap px-5 py-3.5">Học viên</th>
              <th scope="col" className="whitespace-nowrap px-4 py-3.5">Trạng thái</th>
              <th scope="col" className="whitespace-nowrap px-4 py-3.5">Thời gian nộp</th>
              {hasSubjectiveQuestions ? (
                <th scope="col" className="whitespace-nowrap px-4 py-3.5 text-right">Điểm tự động</th>
              ) : null}
              <th scope="col" className="whitespace-nowrap px-4 py-3.5 text-right">Tổng điểm</th>
              <th scope="col" className="whitespace-nowrap px-5 py-3.5 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line)]">
            {loading ? (
              <tr>
                <td colSpan={colSpan} className="px-5 py-10 text-center text-sm text-[var(--ink-3)]">
                  Đang tải danh sách bài làm...
                </td>
              </tr>
            ) : students.length === 0 ? (
              <tr>
                <td colSpan={colSpan} className="px-5 py-10 text-center text-sm text-[var(--ink-3)]">
                  Không có học viên nào thuộc bộ lọc hiện tại.
                </td>
              </tr>
            ) : (
              students.map((row) => {
                const badge = getTrackerRowBadge(row);
                const updatedBadge = formatUpdatedGradeBadge(row.gradeUpdatedAt);
                return (
                  <tr
                    key={row.studentId}
                    data-student-email={row.email}
                    className="transition-colors hover:bg-[var(--hover)]/60"
                  >
                    <td className="px-5 py-4 align-middle">
                      <div className="text-sm font-semibold text-[var(--ink)]">{row.fullName}</div>
                      <div className="mt-0.5 text-[11px] text-[var(--ink-3)]">{row.email}</div>
                    </td>
                    <td className="px-4 py-4 align-middle">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusTag tone={badge.tone}>{badge.label}</StatusTag>
                        {row.isLateSubmission ? (
                          <StatusTag tone="red" dot={false}>
                            Nộp muộn
                          </StatusTag>
                        ) : null}
                        {row.hasAiDraft ? (
                          <StatusTag tone="outline" dot={false}>
                            Có nháp AI
                          </StatusTag>
                        ) : null}
                        {updatedBadge ? (
                          <StatusTag tone="blue" dot={false}>
                            {updatedBadge}
                          </StatusTag>
                        ) : null}
                      </div>
                    </td>
                    <td className="num px-4 py-4 align-middle whitespace-nowrap text-[var(--ink-2)]">
                      {row.submittedAt ? formatDateTimeVn(row.submittedAt) : '—'}
                    </td>
                    {hasSubjectiveQuestions ? (
                      <td className="num px-4 py-4 align-middle text-right whitespace-nowrap text-[var(--ink-2)]">
                        {row.autoScore !== null ? `${row.autoScore} đ` : '—'}
                      </td>
                    ) : null}
                    <td className="num px-4 py-4 align-middle text-right whitespace-nowrap">
                      {row.totalScore !== null ? (
                        row.status === 'RETURNED' ? (
                          <StatusTag tone="jade" dot={false}>
                            {row.totalScore}/{totalPoints}
                          </StatusTag>
                        ) : (
                          <span className="font-semibold text-[var(--ink)]">
                            {row.totalScore}/{totalPoints}
                          </span>
                        )
                      ) : (
                        <span className="text-[var(--ink-3)]">—</span>
                      )}
                    </td>
                    <td className="px-5 py-4 align-middle text-right whitespace-nowrap">
                      <div className="inline-flex flex-wrap justify-end gap-2">
                        {row.submissionId && row.status !== 'IN_PROGRESS' ? (
                          <button
                            type="button"
                            onClick={() => onOpenSubmission(row.submissionId!)}
                            className="rounded-lg border border-[var(--line-2)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--blue)] transition-colors hover:bg-[var(--hover)]"
                          >
                            {row.canGrade ? 'Chấm bài' : 'Xem / Sửa điểm'}
                          </button>
                        ) : null}

                        {row.canConfirm && row.submissionId ? (
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => onQuickConfirm(row.submissionId!)}
                            className="rounded-lg bg-[var(--blue)] px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                          >
                            Xác nhận điểm
                          </button>
                        ) : null}

                        {row.canRecordOverdueZero ? (
                          <button
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => onRecordOverdueZeroStudent(row)}
                            className="rounded-lg border border-[var(--red)]/40 bg-[var(--red-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--red-ink)] transition-colors hover:bg-[var(--red-soft)]/80 disabled:opacity-50"
                          >
                            Ghi 0 điểm
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
