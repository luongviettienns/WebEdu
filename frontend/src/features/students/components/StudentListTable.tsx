'use client';

import React from 'react';
import { PaginationBar } from '@/features/common/components/PaginationBar';
import { StatusTag, getUserStatusTone } from '@/features/common/components/StatusTag';
import { TableSkeletonRows } from '@/features/common/components/TableSkeletonRows';
import { type StudentItemDto } from '../api/students.api';
import { formatDateDdMmYyyy } from '@/lib/utils/date';
import { STATUS_LABELS } from '@/types/user';

interface StudentListTableProps {
  students: StudentItemDto[];
  loading: boolean;
  page: number;
  total: number;
  pageLimit: number;
  onPageChange: (newPage: number) => void;
  onSelectStudent: (student: StudentItemDto) => void;
}

export function StudentListTable({
  students,
  loading,
  page,
  total,
  pageLimit,
  onPageChange,
  onSelectStudent,
}: StudentListTableProps) {
  const isInitialLoading = loading && students.length === 0;
  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-xs" aria-busy={loading}>
      <div
        className="min-h-[300px] overflow-x-auto"
        tabIndex={0}
        role="region"
        aria-label="Bảng danh sách học viên"
      >
        <table className="min-w-full divide-y divide-[var(--line)] text-left text-sm">
          <thead className="bg-[var(--surface-2)] text-xs font-semibold uppercase tracking-wider text-[var(--ink-2)]">
            <tr>
              <th className="w-[56px] px-4 py-3.5">STT</th>
              <th className="min-w-[165px] px-4 py-3.5">Họ và tên</th>
              <th className="w-[116px] px-4 py-3.5">Ngày sinh</th>
              <th className="w-[125px] px-4 py-3.5">Số điện thoại</th>
              <th className="min-w-[190px] px-4 py-3.5">Email</th>
              <th className="w-[130px] px-4 py-3.5">Lớp đang học</th>
              <th className="w-[148px] px-4 py-3.5">Trạng thái tài khoản</th>
              <th className="w-[132px] px-4 py-3.5 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className={`divide-y divide-[var(--line)] bg-white transition-opacity ${loading && !isInitialLoading ? 'opacity-60' : ''}`}>
            {isInitialLoading ? (
              <TableSkeletonRows
                statusLabel="Đang tải danh sách học viên..."
                columnWidths={['w-6', 'w-36', 'w-20', 'w-24', 'w-44', 'w-24', 'w-28 rounded-full', 'w-28 ml-auto']}
              />
            ) : students.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-10 text-center text-sm text-[var(--ink-2)]"
                >
                  Không tìm thấy hồ sơ học viên phù hợp.
                </td>
              </tr>
            ) : (
              students.map((student, idx) => (
                <tr
                  key={student.id}
                  onClick={() => onSelectStudent(student)}
                  className="hover:bg-[var(--hover)] transition-colors cursor-pointer"
                >
                  <td className="px-4 py-3.5 font-medium text-[var(--ink-2)] font-num">
                    {(page - 1) * pageLimit + idx + 1}
                  </td>
                  <td className="px-4 py-3.5 font-semibold text-[var(--ink)]">
                    <div className="max-w-[165px] truncate" title={student.fullName}>
                      {student.fullName}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap text-[var(--ink-2)] font-num">
                    {formatDateDdMmYyyy(student.dateOfBirth)}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap text-[var(--ink-2)] font-num">{student.phone}</td>
                  <td className="px-4 py-3.5 text-[var(--ink-2)]">
                    <div className="max-w-[190px] truncate" title={student.email}>
                      {student.email}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-[var(--ink)] font-medium">
                    <div className="max-w-[130px] truncate" title={student.assignedClass || undefined}>
                      {student.assignedClass || (
                        <span className="text-xs italic text-[var(--ink-3)] font-normal">
                          Chưa xếp lớp
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <StatusTag tone={getUserStatusTone(student.status)}>
                      {STATUS_LABELS[student.status] ?? student.status}
                    </StatusTag>
                  </td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onSelectStudent(student)}
                      className="rounded-md border border-[var(--line-2)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--hover)] transition-colors whitespace-nowrap"
                    >
                      Chi tiết & Sửa
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <PaginationBar
        page={page}
        limit={pageLimit}
        total={total}
        loading={loading}
        itemLabel="học viên"
        onPageChange={onPageChange}
      />
    </div>
  );
}
