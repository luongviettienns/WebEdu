'use client';

import Link from 'next/link';
import React from 'react';
import { ASSESSMENT_TYPE_LABELS } from '@/features/assessments/api/assessments.api';
import {
  getAssignmentStatusTone,
  isSubmittedAssignmentStatus,
  type StudentAssignmentListItemDto,
} from '@/features/assignments/api/assignments.api';
import { StatusTag } from '@/features/common/components/StatusTag';
import { isStudentScoreVisible } from '@/features/grading/utils/grading-status';
import { formatDateDdMmYyyy, formatDateTimeVn } from '@/lib/utils/date';

function renderAssignmentAction(
  item: StudentAssignmentListItemDto,
  submitted: boolean,
  scorePublished: boolean,
) {
  if (submitted) {
    return (
      <Link
        href={`/student/assignments/${item.assignmentId}?mode=review`}
        className="inline-flex whitespace-nowrap rounded-lg border border-[var(--blue)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--blue)] transition-colors hover:bg-[var(--blue-soft)]"
      >
        {scorePublished ? 'Xem kết quả' : 'Xem bài nộp'}
      </Link>
    );
  }
  if (item.isOverdue) {
    return <span className="num text-[var(--ink-3)]">—</span>;
  }
  return (
    <Link
      href={`/student/assignments/${item.assignmentId}`}
      className="inline-flex whitespace-nowrap rounded-lg bg-[var(--red)] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--red-ink)]"
    >
      {item.status === 'IN_PROGRESS' ? 'Tiếp tục' : 'Làm bài'}
    </Link>
  );
}

export function StudentAssignmentsList({
  items,
  isDesktop,
}: {
  items: StudentAssignmentListItemDto[];
  isDesktop: boolean;
}) {
  if (isDesktop) {
    return (
      <div
        tabIndex={0}
        role="region"
        aria-label="Danh sách bài tập và đề thi"
        className="overflow-x-auto rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-xs"
      >
        <table className="w-full min-w-[980px] text-left text-xs">
          <thead className="border-b border-[var(--line)] bg-[var(--surface-2)] text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-2)]">
            <tr>
              <th scope="col" className="whitespace-nowrap px-5 py-3.5">Bài tập / Đề thi</th>
              <th scope="col" className="whitespace-nowrap px-4 py-3.5">Loại</th>
              <th scope="col" className="whitespace-nowrap px-4 py-3.5">Buổi</th>
              <th scope="col" className="whitespace-nowrap px-4 py-3.5">Lớp</th>
              <th scope="col" className="whitespace-nowrap px-4 py-3.5">Thời gian làm bài</th>
              <th scope="col" className="whitespace-nowrap px-4 py-3.5">Hạn nộp</th>
              <th scope="col" className="whitespace-nowrap px-4 py-3.5">Trạng thái</th>
              <th scope="col" className="whitespace-nowrap px-4 py-3.5 text-right">Điểm</th>
              <th scope="col" className="whitespace-nowrap px-5 py-3.5 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line)]">
            {items.map((item) => {
              const submitted = isSubmittedAssignmentStatus(item.status);
              const scorePublished = isStudentScoreVisible(item.status);
              const durationLabel =
                item.effectiveDurationMinutes !== null
                  ? `${item.effectiveDurationMinutes} phút`
                  : 'Không giới hạn';
              return (
                <tr key={item.assignmentId} className="transition-colors hover:bg-[var(--hover)]/60">
                  <td className="px-5 py-4 align-middle">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--ink)]">{item.assessmentTitle}</span>
                      {item.attemptNumber > 1 ? (
                        <StatusTag tone="outline" dot={false}>
                          Lần {item.attemptNumber}
                        </StatusTag>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-4 py-4 align-middle whitespace-nowrap">
                    <StatusTag tone="outline" dot={false}>
                      {ASSESSMENT_TYPE_LABELS[item.assessmentType]}
                    </StatusTag>
                  </td>
                  <td className="px-4 py-4 align-middle whitespace-nowrap">
                    {item.session ? (
                      <div>
                        <div className="font-medium text-[var(--ink)]">
                          {item.session.sessionNumber ? `Buổi ${item.session.sessionNumber}` : 'Buổi học'}
                        </div>
                        <div className="num mt-0.5 text-[11px] text-[var(--ink-3)]">
                          {formatDateDdMmYyyy(item.session.sessionDate)}
                        </div>
                      </div>
                    ) : (
                      <span className="num text-[var(--ink-3)]">—</span>
                    )}
                  </td>
                  <td className="px-4 py-4 align-middle whitespace-nowrap">
                    <span className="num font-semibold text-[var(--ink)]" title={item.className}>
                      {item.classCode}
                    </span>
                  </td>
                  <td className="px-4 py-4 align-middle whitespace-nowrap">
                    <span
                      className={`num ${
                        item.effectiveDurationMinutes !== null ? 'font-medium text-[var(--ink-2)]' : 'text-[var(--ink-3)]'
                      }`}
                    >
                      {durationLabel}
                    </span>
                  </td>
                  <td className="px-4 py-4 align-middle whitespace-nowrap">
                    <span
                      className={`num font-medium ${
                        !submitted && item.isOverdue ? 'text-[var(--red-ink)]' : 'text-[var(--ink-2)]'
                      }`}
                    >
                      {formatDateTimeVn(item.dueAt)}
                    </span>
                  </td>
                  <td className="px-4 py-4 align-middle whitespace-nowrap">
                    {!submitted && item.isOverdue ? (
                      <StatusTag tone="red">Đã quá hạn</StatusTag>
                    ) : (
                      <StatusTag tone={getAssignmentStatusTone(item.status)}>
                        {item.displayStatusLabel}
                      </StatusTag>
                    )}
                  </td>
                  <td className="px-4 py-4 align-middle text-right whitespace-nowrap">
                    {scorePublished && item.totalScore !== null ? (
                      <StatusTag tone="jade" dot={false}>
                        {item.totalScore}/{item.totalPoints}
                      </StatusTag>
                    ) : (
                      <span className="num text-[var(--ink-3)]">—</span>
                    )}
                  </td>
                  <td className="px-5 py-4 align-middle text-right whitespace-nowrap">
                    {renderAssignmentAction(item, submitted, scorePublished)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      {items.map((item) => {
        const submitted = isSubmittedAssignmentStatus(item.status);
        const scorePublished = isStudentScoreVisible(item.status);
        return (
          <article
            key={item.assignmentId}
            className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-xs"
          >
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusTag tone="outline" dot={false}>
                    {ASSESSMENT_TYPE_LABELS[item.assessmentType]}
                  </StatusTag>
                  <span className="num text-xs font-semibold text-[var(--ink-2)]">{item.classCode}</span>
                  {item.attemptNumber > 1 ? (
                    <StatusTag tone="outline" dot={false}>
                      Lần {item.attemptNumber}
                    </StatusTag>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {scorePublished && item.totalScore !== null ? (
                    <StatusTag tone="jade" dot={false}>
                      {item.totalScore}/{item.totalPoints}
                    </StatusTag>
                  ) : null}
                  {!submitted && item.isOverdue ? (
                    <StatusTag tone="red">Đã quá hạn</StatusTag>
                  ) : (
                    <StatusTag tone={getAssignmentStatusTone(item.status)}>
                      {item.displayStatusLabel}
                    </StatusTag>
                  )}
                </div>
              </div>

              <h2 className="text-base font-semibold text-[var(--ink)]">{item.assessmentTitle}</h2>

              <div className="num grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-[var(--ink-2)]">
                <div>
                  <span className="text-[var(--ink-3)]">Buổi: </span>
                  {item.session
                    ? `${item.session.sessionNumber ? `Buổi ${item.session.sessionNumber}` : 'Buổi học'} (${formatDateDdMmYyyy(item.session.sessionDate)})`
                    : '—'}
                </div>
                <div>
                  <span className="text-[var(--ink-3)]">Thời gian: </span>
                  {item.effectiveDurationMinutes !== null
                    ? `${item.effectiveDurationMinutes} phút`
                    : 'Không giới hạn'}
                </div>
                <div className="col-span-2">
                  <span className="text-[var(--ink-3)]">Hạn nộp: </span>
                  <span className={!submitted && item.isOverdue ? 'font-medium text-[var(--red-ink)]' : ''}>
                    {formatDateTimeVn(item.dueAt)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end border-t border-[var(--line)] pt-3">
              {renderAssignmentAction(item, submitted, scorePublished)}
            </div>
          </article>
        );
      })}
    </div>
  );
}
