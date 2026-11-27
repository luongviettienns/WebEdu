'use client';

import React, { useCallback, useRef, useState } from 'react';
import type { TeacherOptionItem } from '@/features/classes/api/classes.api';
import {
  DIALOG_INPUT_CLS,
  DIALOG_LABEL_CLS,
  DialogFieldError,
  dialogFieldProps,
  type DialogFieldIssue,
} from '@/features/common/components/BaseDialog';
import { useDebounce } from '@/features/common/hooks/useDebounce';
import { usePagedOptions, type PagedOptionsFetcher } from '@/features/common/hooks/usePagedOptions';
import { listTeachers } from '@/features/teachers/api/teachers.api';

export interface TeacherPickerProps {
  selected: TeacherOptionItem | null;
  onSelect: (teacher: TeacherOptionItem) => void;
  fieldIssue: DialogFieldIssue | null;
}

export function TeacherPicker({ selected, onSelect, fieldIssue }: TeacherPickerProps) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div
      className="space-y-1.5"
      data-testid="teacher-picker"
      data-handles-dialog-escape={open ? '' : undefined}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }}
    >
      <label id="class-teacher-label" htmlFor="class-teacher" className={DIALOG_LABEL_CLS}>
        Giáo viên phụ trách <span aria-hidden="true" className="text-[var(--red)]">*</span>
      </label>
      <button
        {...dialogFieldProps('class-teacher', fieldIssue)}
        ref={trigger}
        type="button"
        aria-labelledby="class-teacher-label class-teacher-value"
        aria-expanded={open}
        aria-controls={open ? 'class-teacher-options' : undefined}
        onClick={() => setOpen(!open)}
        className={DIALOG_INPUT_CLS + ' flex items-center justify-between gap-2 text-left'}
      >
        <span id="class-teacher-value">{selected?.fullName ?? 'Chọn giáo viên'}</span>
        <span aria-hidden="true">▾</span>
      </button>
      <DialogFieldError field="class-teacher" issue={fieldIssue} />
      {open ? <TeacherOptions onSelect={(teacher) => {
        onSelect(teacher);
        setOpen(false);
        trigger.current?.focus();
      }} /> : null}
    </div>
  );
}

function TeacherOptions({ onSelect }: Pick<TeacherPickerProps, 'onSelect'>) {
  const [search, setSearch] = useState('');
  const fetchPage = useCallback<PagedOptionsFetcher<TeacherOptionItem>>(
    async ({ page, limit, search }, signal) => {
      const res = await listTeachers(
        { status: 'ACTIVE', search: search || undefined, page, limit },
        { signal },
      );
      return {
        total: res.total,
        items: (res.items ?? []).map((t) => ({
          id: t.id,
          fullName: t.fullName,
          email: t.email,
          activeClassesCount: t.activeClassesCount,
        })),
      };
    },
    [],
  );
  const { items, total, loading, loadingMore, error, hasMore, loadMore, retry } = usePagedOptions(
    fetchPage, useDebounce(search, 300), { limit: 8, errorFallback: 'Không thể tải danh sách giáo viên' },
  );

  return (
    <div id="class-teacher-options" className="space-y-2 rounded-lg border border-[var(--line)] p-2">
      <input
        type="search"
        aria-label="Tìm giáo viên phụ trách"
        placeholder="Tên, email hoặc số điện thoại"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        className={DIALOG_INPUT_CLS}
      />
      {error ? (
        <div role="alert" className="text-xs text-[var(--red-ink)]">
          {error}{' '}
          <button type="button" onClick={retry} className="font-semibold underline">Thử lại</button>
        </div>
      ) : null}
      <div aria-busy={loading} className="max-h-48 divide-y divide-[var(--line)] overflow-y-auto">
        {loading ? <p role="status" className="p-2 text-xs">Đang tải danh sách...</p> : null}
        {!loading && !error && !items.length ? <p className="p-2 text-xs">Không tìm thấy giáo viên đang hoạt động phù hợp.</p> : null}
        {items.map((teacher) => (
          <button
            key={teacher.id}
            type="button"
            onClick={() => onSelect(teacher)}
            className="block w-full break-words p-2 text-left text-sm hover:bg-[var(--hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px]"
          >
            <span className="font-semibold">{teacher.fullName}</span>{' '}
            <span className="text-xs text-[var(--ink-2)]">({teacher.email})</span>
            {typeof teacher.activeClassesCount === 'number' ? (
              <span className="ml-1 text-xs text-[var(--ink-3)]">· {teacher.activeClassesCount} lớp đang dạy</span>
            ) : null}
          </button>
        ))}
      </div>
      {!loading && items.length > 0 ? (
        <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-2)]">
          <span>Đang hiển thị {items.length} / {total}</span>
          {hasMore ? <button type="button" disabled={loadingMore} onClick={() => void loadMore()} className="font-semibold text-[var(--red-ink)] underline">
            {loadingMore ? 'Đang tải...' : 'Tải thêm'}
          </button> : null}
        </div>
      ) : null}
    </div>
  );
}
