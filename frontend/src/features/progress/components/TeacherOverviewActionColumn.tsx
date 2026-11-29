'use client';

import Link from 'next/link';
import React from 'react';
import type {
  AdminOverviewSessionDto,
  TeacherOverviewActionItemDto,
} from '@/features/progress/types/progress.types';
import { formatDateDdMmYyyy } from '@/lib/utils/date';

function TeacherSessionCard({
  title,
  sessions,
  emptyMessage,
  testId,
  showDate = false,
}: {
  title: string;
  sessions: AdminOverviewSessionDto[];
  emptyMessage: string;
  testId: string;
  showDate?: boolean;
}) {
  return (
    <section
      data-testid={testId}
      className="rounded-2xl border border-[var(--line)] bg-white p-5 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
        <h2 className="text-base font-bold text-[var(--ink)]">{title}</h2>
        <span className="num rounded-md bg-[var(--surface-2)] px-2 py-0.5 text-xs font-semibold text-[var(--ink-2)]">
          {sessions.length} buổi
        </span>
      </div>

      {sessions.length === 0 ? (
        <p className="py-5 text-center text-xs text-[var(--ink-3)]">{emptyMessage}</p>
      ) : (
        <ul className="mt-3 divide-y divide-[var(--line)]">
          {sessions.map((session) => (
            <li key={session.id}>
              <Link
                href={`/teacher/classes/${session.classId}`}
                className="-mx-2 block rounded-lg px-2 py-2.5 transition-colors hover:bg-[var(--hover)]/70"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="num text-xs font-bold text-[var(--red)]">
                    {session.classCode}
                  </span>
                  <span className="num text-xs font-semibold text-[var(--ink)]">
                    {showDate
                      ? `${session.weekdayLabel} ${formatDateDdMmYyyy(session.sessionDate)} · `
                      : ''}
                    {session.startTime}–{session.endTime}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[var(--ink-2)]">
                  <span>{session.levelLabel}</span>
                  <span className="num text-[11px] font-medium text-[var(--ink-3)]">
                    {session.sessionNumber ? `Buổi ${session.sessionNumber}` : 'Buổi bổ sung'}
                    {session.isMakeup ? ' · Học bù' : ''}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function TeacherOverviewActionColumn({
  actionItems,
  todaySessions,
  upcomingSessions,
}: {
  actionItems: TeacherOverviewActionItemDto[];
  todaySessions: AdminOverviewSessionDto[];
  upcomingSessions: AdminOverviewSessionDto[];
}) {
  return (
    <div className="min-w-0 space-y-6 xl:col-span-4">
      <section
        data-testid="teacher-overview-actions"
        className="rounded-2xl border border-[var(--line)] bg-white p-5 shadow-xs"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
          <h2 className="text-base font-bold text-[var(--ink)]">Cần xử lý ngay</h2>
          <span className="num rounded-md bg-[var(--surface-2)] px-2 py-0.5 text-xs font-semibold text-[var(--ink-2)]">
            {actionItems.length}
          </span>
        </div>

        {actionItems.length === 0 ? (
          <p className="py-5 text-center text-xs text-[var(--ink-3)]">
            Không có buổi chưa điểm danh hay bài chờ chấm.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--line)]">
            {actionItems.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  className="-mx-2 flex items-start justify-between gap-2 rounded-lg px-2 py-2.5 transition-colors hover:bg-[var(--hover)]/70"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          item.kind === 'MISSED_ATTENDANCE' ? 'bg-[var(--red)]' : 'bg-[var(--amber)]'
                        }`}
                      />
                      <span className="num text-xs font-bold text-[var(--ink)]">
                        {item.classCode}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-xs font-medium text-[var(--ink)]">
                      {item.title}
                    </div>
                    <div className="num text-[11px] text-[var(--ink-2)]">{item.subtitle}</div>
                  </div>
                  <span className="shrink-0 text-xs font-semibold text-[var(--blue)]">Mở</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <TeacherSessionCard
        title="Hôm nay"
        sessions={todaySessions}
        emptyMessage="Không có buổi dạy nào trong ngày hôm nay."
        testId="teacher-overview-today-sessions"
      />

      <TeacherSessionCard
        title="Lịch dạy 5 ngày tới"
        sessions={upcomingSessions}
        emptyMessage="Chưa có buổi dạy trong 5 ngày tới."
        testId="teacher-overview-upcoming-sessions"
        showDate
      />
    </div>
  );
}
