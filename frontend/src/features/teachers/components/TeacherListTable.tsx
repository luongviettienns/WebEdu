'use client';

import React from 'react';
import { PaginationBar } from '@/features/common/components/PaginationBar';
import { StatusTag, getUserStatusTone } from '@/features/common/components/StatusTag';
import { TableSkeletonRows } from '@/features/common/components/TableSkeletonRows';
import { type TeacherItemDto } from '../api/teachers.api';
import { STATUS_LABELS } from '@/types/user';

interface TeacherListTableProps {
  teachers: TeacherItemDto[];
  loading: boolean;
  page: number;
  total: number;
  pageLimit: number;
  isSuperAdmin?: boolean;
  onPageChange: (newPage: number) => void;
  onView: (teacher: TeacherItemDto) => void;
  onEdit: (teacher: TeacherItemDto) => void;
  onToggleStatus: (teacher: TeacherItemDto) => void;
}

export function TeacherListTable({
  teachers,
  loading,
  page,
  total,
  pageLimit,
  isSuperAdmin = false,
  onPageChange,
  onView,
  onEdit,
  onToggleStatus,
}: TeacherListTableProps) {
  const isInitialLoading = loading && teachers.length === 0;
  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-xs" aria-busy={loading}>
      <div
        className="min-h-[300px] overflow-x-auto"
        tabIndex={0}
        role="region"
        aria-label="Bảng danh sách giáo viên"
      >
        <table className="min-w-full divide-y divide-[var(--line)] text-left text-sm">
          <thead className="bg-[var(--surface-2)] text-xs font-semibold uppercase tracking-wider text-[var(--ink-2)]">
            <tr>
              <th className="w-[56px] px-4 py-3.5">STT</th>
              <th className="min-w-[180px] px-4 py-3.5">Họ và tên</th>
              <th className="w-[130px] px-4 py-3.5">Số điện thoại</th>
              <th className="min-w-[195px] px-4 py-3.5">Email</th>
              <th className="w-[125px] px-4 py-3.5 text-center">Số lớp đang phụ trách</th>
              <th className="w-[140px] px-4 py-3.5">Trạng thái</th>
              <th className="w-[180px] px-4 py-3.5 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className={`divide-y divide-[var(--line)] bg-white transition-opacity ${loading && !isInitialLoading ? 'opacity-60' : ''}`}>
            {isInitialLoading ? (
              <TableSkeletonRows
                statusLabel="Đang tải danh sách giáo viên..."
                columnWidths={['w-6', 'w-36', 'w-24', 'w-44', 'w-8 mx-auto', 'w-24 rounded-full', 'w-28 ml-auto']}
              />
            ) : teachers.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-10 text-center text-sm text-[var(--ink-2)]"
                >
                  Không tìm thấy giáo viên phù hợp.
                </td>
              </tr>
            ) : (
              teachers.map((teacher, idx) => {
                const isTeacherAdmin =
                  teacher.isAdmin ||
                  (Array.isArray(teacher.roles) &&
                    teacher.roles.includes('ADMIN'));
                return (
                  <tr
                    key={teacher.id}
                    className="hover:bg-[var(--hover)] transition-colors"
                  >
                    <td className="px-4 py-3.5 font-medium text-[var(--ink-2)] font-num">
                      {(page - 1) * pageLimit + idx + 1}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[var(--ink)]">
                          {teacher.fullName}
                        </span>
                        {isTeacherAdmin ? (
                          <span className="inline-flex items-center rounded-md bg-[var(--jade-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--jade)] border border-[var(--jade)]/20">
                            Admin
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-[var(--ink-2)] font-num">
                      {teacher.phone}
                    </td>
                    <td className="px-4 py-3.5 text-[var(--ink-2)]">
                      {teacher.email}
                    </td>
                    <td className="px-4 py-3.5 text-center font-semibold text-[var(--ink)] font-num">
                      {teacher.activeClassesCount ?? 0}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusTag tone={getUserStatusTone(teacher.status)}>
                        {STATUS_LABELS[teacher.status] ?? teacher.status}
                      </StatusTag>
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onView(teacher)}
                          className="rounded-md px-2.5 py-1 text-xs font-semibold text-[var(--ink-2)] hover:bg-[var(--hover)] hover:text-[var(--ink)]"
                        >
                          Xem
                        </button>
                        {(isSuperAdmin ||
                          (!teacher.roles?.includes('ADMIN') &&
                            !teacher.roles?.includes('SUPERADMIN') &&
                            !teacher.isAdmin)) && (
                          <>
                            <button
                              type="button"
                              onClick={() => onEdit(teacher)}
                              className="rounded-md px-2.5 py-1 text-xs font-semibold text-[var(--jade)] hover:bg-[var(--jade-soft)]"
                            >
                              Sửa
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleStatus(teacher)}
                              className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                                teacher.status === 'ACTIVE'
                                  ? 'text-[var(--red)] hover:bg-[var(--red-soft)]'
                                  : 'text-[var(--jade)] hover:bg-[var(--jade-soft)]'
                              }`}
                            >
                              {teacher.status === 'ACTIVE'
                                ? 'Vô hiệu hóa'
                                : 'Kích hoạt'}
                            </button>
                          </>
                        )}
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
        page={page}
        limit={pageLimit}
        total={total}
        loading={loading}
        itemLabel="giáo viên"
        onPageChange={onPageChange}
      />
    </div>
  );
}
