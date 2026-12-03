'use client';

import Link from 'next/link';
import React from 'react';
import { ASSESSMENT_TYPE_LABELS } from '@/features/assessments/api/assessments.api';
import { BaseDialog, DialogActions } from '@/features/common/components/BaseDialog';
import { StatusTag } from '@/features/common/components/StatusTag';
import type {
  GradingTrackerAssignmentDto,
  GradingTrackerStudentRowDto,
  GradingTrackerSummaryDto,
} from '@/features/grading/api/grading.api';
import { formatDateTimeVn } from '@/lib/utils/date';

export type PendingOverdueZeroTarget =
  | { mode: 'ALL'; count: number }
  | { mode: 'STUDENT'; student: GradingTrackerStudentRowDto };

interface GradingTrackerHeaderProps {
  assignment: GradingTrackerAssignmentDto;
  summary: GradingTrackerSummaryDto;
  isAdminView?: boolean;
  busyAction: string | null;
  pendingOverdueZero: PendingOverdueZeroTarget | null;
  onConfirmAll: () => void;
  onPublishAllConfirmed: () => void;
  onOpenBatchAi: () => void;
  onRecordOverdueZeroAll: () => void;
  onCancelOverdueZero: () => void;
  onConfirmOverdueZero: () => void;
}

export function GradingTrackerHeader({
  assignment,
  summary,
  isAdminView = false,
  busyAction,
  pendingOverdueZero,
  onConfirmAll,
  onPublishAllConfirmed,
  onOpenBatchAi,
  onRecordOverdueZeroAll,
  onCancelOverdueZero,
  onConfirmOverdueZero,
}: GradingTrackerHeaderProps) {
  const overdueBusy =
    pendingOverdueZero?.mode === 'ALL'
      ? busyAction === 'overdue-all'
      : pendingOverdueZero?.mode === 'STUDENT'
        ? busyAction === `overdue-${pendingOverdueZero.student.studentId}`
        : false;
  const needsGradingTotal =
    summary.submittedWaitingCount + summary.autoGradedPendingReviewCount;
  const backHref = isAdminView
    ? `/admin/classes/${assignment.classId}`
    : `/teacher/classes/${assignment.classId}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--line)] pb-5">
        <div className="space-y-1.5">
          <Link
            href={backHref}
            className="inline-flex text-xs font-medium text-[var(--blue)] hover:underline"
          >
            ← Quay lại lớp học {assignment.classCode}
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--ink)]">
              {assignment.assessmentTitle}
            </h1>
            <StatusTag tone="outline" dot={false}>
              {ASSESSMENT_TYPE_LABELS[assignment.assessmentType]}
            </StatusTag>
          </div>
          <div className="num flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ink-2)]">
            <span>Lớp {assignment.className}</span>
            <span aria-hidden="true" className="text-[var(--ink-3)]">·</span>
            <span>Hạn nộp: {formatDateTimeVn(assignment.dueAt)}</span>
            <span aria-hidden="true" className="text-[var(--ink-3)]">·</span>
            <span>Tối đa {assignment.totalPoints} điểm</span>
          </div>
        </div>

        {assignment.canMutate ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {assignment.hasSubjectiveQuestions ? (
              <button
                id="btn-batch-ai-grade"
                type="button"
                disabled={Boolean(busyAction) || needsGradingTotal === 0}
                onClick={onOpenBatchAi}
                className="rounded-lg border border-[var(--blue)]/40 bg-[var(--blue-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--blue)] transition-colors hover:bg-white disabled:opacity-50"
              >
                Gợi ý AI tự luận
              </button>
            ) : null}

            <button
              id="btn-confirm-all-grades"
              type="button"
              disabled={Boolean(busyAction) || needsGradingTotal === 0}
              onClick={onConfirmAll}
              title="Xác nhận các bài đã chấm xong (học viên chỉ xem được sau khi bấm Công bố)"
              className="rounded-lg border border-[var(--blue)] bg-white px-3.5 py-2 text-xs font-semibold text-[var(--blue)] transition-colors hover:bg-[var(--blue-soft)] disabled:opacity-50"
            >
              {busyAction === 'confirm-all'
                ? 'Đang xác nhận...'
                : needsGradingTotal > 0
                  ? `Xác nhận điểm (${needsGradingTotal})`
                  : 'Xác nhận điểm'}
            </button>

            <button
              id="btn-publish-confirmed-grades"
              type="button"
              disabled={Boolean(busyAction) || summary.readyToPublishCount === 0}
              onClick={onPublishAllConfirmed}
              className="rounded-lg bg-[var(--red)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--red-ink)] disabled:opacity-50"
            >
              {busyAction === 'publish-all'
                ? 'Đang công bố...'
                : summary.readyToPublishCount > 0
                  ? `Công bố điểm (${summary.readyToPublishCount})`
                  : 'Công bố điểm'}
            </button>

            {summary.overdueNotSubmittedCount > 0 ? (
              <button
                id="btn-record-overdue-zero"
                type="button"
                disabled={Boolean(busyAction)}
                onClick={onRecordOverdueZeroAll}
                className="rounded-lg border border-[var(--red)]/40 bg-[var(--red-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--red-ink)] transition-colors hover:bg-[var(--red-soft)]/80 disabled:opacity-50"
              >
                {busyAction === 'overdue-all'
                  ? 'Đang ghi nhận...'
                  : `Ghi 0 điểm quá hạn (${summary.overdueNotSubmittedCount})`}
              </button>
            ) : null}
          </div>
        ) : (
          <StatusTag tone="outline" dot={false}>
            Lớp đã đóng · Chỉ xem
          </StatusTag>
        )}
      </div>

      {pendingOverdueZero ? (
        <BaseDialog
          title="Xác nhận ghi nhận 0 điểm quá hạn"
          onClose={onCancelOverdueZero}
          busy={overdueBusy}
          maxWidthClass="max-w-md"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onConfirmOverdueZero();
            }}
            className="mt-4 space-y-4"
          >
            <p className="text-sm text-[var(--ink)]">
              {pendingOverdueZero.mode === 'ALL'
                ? `Bạn sắp ghi nhận 0 điểm cho toàn bộ ${pendingOverdueZero.count} học viên quá hạn chưa nộp bài.`
                : `Bạn sắp ghi nhận 0 điểm cho học viên ${pendingOverdueZero.student.fullName} (${pendingOverdueZero.student.email}).`}
            </p>
            <p className="text-xs text-[var(--ink-2)]">
              Thao tác này chốt điểm 0 cho bài quá hạn và lưu vào nhật ký kiểm toán. Học viên sẽ
              không thể tiếp tục nộp bài trừ khi giáo viên mở lại lượt làm bài.
            </p>
            <DialogActions
              onCancel={onCancelOverdueZero}
              submitLabel="Xác nhận ghi 0 điểm"
              submittingLabel="Đang ghi nhận..."
              submitting={overdueBusy}
              tone="danger"
            />
          </form>
        </BaseDialog>
      ) : null}
    </div>
  );
}
