'use client';

import React, { useEffect, useState } from 'react';
import { listClasses, type ClassItem } from '@/features/classes/api/classes.api';
import { PaginationBar } from '@/features/common/components/PaginationBar';
import { TableSkeletonRows } from '@/features/common/components/TableSkeletonRows';
import {
  listScheduleChangeLogs,
  type SessionChangeAction,
  type SessionChangeLogItem,
} from '@/features/schedules/api/schedules.api';
import { extractErrorMessage, peekPortalCache } from '@/lib/api-client';
import { formatDateTimeVn } from '@/lib/utils/date';

const ACTION_OPTIONS: Array<{ value: '' | SessionChangeAction; label: string }> = [
  { value: '', label: 'Tất cả hành động' },
  { value: 'GENERATE', label: 'Sinh lịch tự động' },
  { value: 'UPDATE_RECURRING_RULE', label: 'Cập nhật lịch cố định' },
  { value: 'ADD_MANUAL', label: 'Thêm buổi thủ công' },
  { value: 'RESCHEDULE', label: 'Đổi lịch buổi học' },
  { value: 'CANCEL', label: 'Hủy buổi học' },
  { value: 'ADD_MAKEUP', label: 'Tạo buổi học bù' },
];

interface ScheduleChangeLogsViewProps {
  canFilterByClass?: boolean;
}

export function ScheduleChangeLogsView({
  canFilterByClass = true,
}: ScheduleChangeLogsViewProps) {
  const [classes, setClasses] = useState<ClassItem[]>(
    () => peekPortalCache<{ items: ClassItem[] }>('/classes?includeEnded=true&limit=100')?.items ?? [],
  );
  const [classId, setClassId] = useState('');
  const [action, setAction] = useState<'' | SessionChangeAction>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<SessionChangeLogItem[]>(
    () => peekPortalCache<{ items: SessionChangeLogItem[] }>('/schedules/change-logs?page=1&limit=20')?.items ?? [],
  );
  const [total, setTotal] = useState(
    () => peekPortalCache<{ total: number }>('/schedules/change-logs?page=1&limit=20')?.total ?? 0,
  );
  const [loading, setLoading] = useState(() => !peekPortalCache('/schedules/change-logs?page=1&limit=20'));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!canFilterByClass) return;
    const controller = new AbortController();
    listClasses({ includeEnded: true, limit: 100 }, controller.signal)
      .then((res) => setClasses(res.items))
      .catch(() => {});
    return () => controller.abort();
  }, [canFilterByClass]);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      if (classId || action || from || to || page > 1 || !peekPortalCache('/schedules/change-logs?page=1&limit=20')) {
        setLoading(true);
      }
      setError('');
      try {
        const res = await listScheduleChangeLogs(
          {
            classId: classId || undefined,
            action: action || undefined,
            from: from || undefined,
            to: to || undefined,
            page,
            limit: 20,
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setItems(res.items);
        setTotal(res.total);
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(extractErrorMessage(err, 'Không thể tải lịch sử thay đổi lịch học.'));
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [classId, action, from, to, page]);

  return (
    <div className="space-y-5">
      <div
        className={`grid grid-cols-1 gap-3 rounded-xl border border-[var(--line)] bg-white p-4 shadow-xs ${
          canFilterByClass ? 'sm:grid-cols-4' : 'sm:grid-cols-3'
        }`}
      >
        {canFilterByClass ? (
          <select
            aria-label="Lọc theo lớp học"
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value);
              setPage(1);
            }}
            className="w-full min-w-0 truncate rounded-lg border border-[var(--line-2)] bg-white px-3 py-2 text-xs font-medium text-[var(--ink)]"
          >
            <option value="">Tất cả lớp học</option>
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.code} · {cls.levelLabel}
              </option>
            ))}
          </select>
        ) : null}

        <select
          aria-label="Lọc theo hành động"
          value={action}
          onChange={(e) => {
            setAction(e.target.value as '' | SessionChangeAction);
            setPage(1);
          }}
          className="w-full min-w-0 truncate rounded-lg border border-[var(--line-2)] bg-white px-3 py-2 text-xs font-medium text-[var(--ink)]"
        >
          {ACTION_OPTIONS.map((opt) => (
            <option key={opt.value || 'all'} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <input
          type="date"
          aria-label="Từ ngày"
          value={from}
          onChange={(e) => {
            setFrom(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-[var(--line-2)] bg-white px-3 py-2 text-xs text-[var(--ink)]"
        />

        <input
          type="date"
          aria-label="Đến ngày"
          value={to}
          onChange={(e) => {
            setTo(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-[var(--line-2)] bg-white px-3 py-2 text-xs text-[var(--ink)]"
        />
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-[var(--red)]/30 bg-[var(--red-soft)] p-4 text-xs text-[var(--red-ink)]">
          {error}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-[var(--line)] bg-white shadow-xs" aria-busy={loading}>
        <div tabIndex={0} role="region" aria-label="Bảng nhật ký thay đổi lịch học" className="min-h-[280px] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--line)] bg-[var(--surface)] text-[11px] uppercase tracking-wider text-[var(--ink-2)]">
              <tr>
                <th className="w-[136px] px-4 py-3">Thời gian</th>
                <th className="w-[128px] px-4 py-3">Lớp</th>
                <th className="w-[164px] px-4 py-3">Hành động</th>
                <th className="min-w-[190px] px-4 py-3">Trước → Sau</th>
                <th className="min-w-[160px] px-4 py-3">Lý do</th>
                <th className="w-[150px] px-4 py-3">Người thực hiện</th>
              </tr>
            </thead>
            <tbody className={`divide-y divide-[var(--line)] transition-opacity ${loading && items.length > 0 ? 'opacity-60' : ''}`}>
              {loading && items.length === 0 ? (
                <TableSkeletonRows
                  statusLabel="Đang tải dữ liệu nhật ký..."
                  cellClassName="px-4 py-3"
                  columnWidths={['w-24', 'w-20', 'w-28', 'w-36', 'w-32', 'w-28']}
                />
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[var(--ink-2)]">
                    Chưa có bản ghi thay đổi lịch học nào khớp bộ lọc.
                  </td>
                </tr>
              ) : (
                items.map((log) => (
                  <tr key={log.id} className="hover:bg-[var(--hover)]">
                    <td className="num px-4 py-3 text-[var(--ink-2)]">{formatDateTimeVn(log.createdAt)}</td>
                    <td className="px-4 py-3 font-semibold text-[var(--red)]">
                      {log.classCode}
                      {log.sessionNumber ? ` · B${log.sessionNumber}` : ''}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[var(--ink)]">{log.actionLabel}</td>
                    <td className="num px-4 py-3 text-[var(--ink-2)]">
                      {log.previousText ? `${log.previousText} → ` : ''}
                      {log.newText ?? '—'}
                    </td>
                    <td className="px-4 py-3">{log.reason}</td>
                    <td className="px-4 py-3 font-medium">{log.actorName}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <PaginationBar page={page} limit={20} total={total} loading={loading} itemLabel="bản ghi" onPageChange={setPage} />
      </div>
    </div>
  );
}
