'use client';

import React, { useState } from 'react';
import type { ClassItem } from '@/features/classes/api/classes.api';
import { ClassGradingWeightsFields } from '@/features/classes/components/ClassGradingWeightsFields';
import { ClassScheduleFields } from '@/features/classes/components/ClassScheduleFields';
import { TeacherPicker } from '@/features/classes/components/TeacherPicker';
import { useClassForm } from '@/features/classes/hooks/useClassForm';
import { formatClassStatusLabel } from '@/features/classes/utils/schedule.util';
import { ACADEMIC_LEVEL_OPTIONS, type AcademicLevel } from '@/lib/academic-level';
import { formatDateDdMmYyyy } from '@/lib/utils/date';
import { ConfirmDialog } from '@/features/common/components/ConfirmDialog';
import { StatusTag } from '@/features/common/components/StatusTag';
import {
  BaseDialog,
  DIALOG_INPUT_CLS as INPUT_CLS,
  DIALOG_LABEL_CLS as LABEL_CLS,
  DialogActions,
  DialogError,
  DialogFieldError,
  dialogFieldProps,
} from '@/features/common/components/BaseDialog';

export interface ClassFormModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initialData?: ClassItem | null;
  onClose: () => void;
  onSuccess: (saved: ClassItem) => void;
}

export function ClassFormModal(props: ClassFormModalProps) {
  if (!props.isOpen) return null;
  return <ClassFormModalContent key={`${props.mode}-${props.initialData?.id ?? 'new'}`} {...props} />;
}

function ClassFormModalContent({ mode, initialData, onClose, onSuccess }: ClassFormModalProps) {
  const form = useClassForm({ mode, initialData, onSuccess });
  const { values, set, derived, fieldIssue } = form;
  const [dirty, setDirty] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const requestClose = () => (dirty ? setConfirmClose(true) : onClose());

  return (
    <>
      <div inert={confirmClose}>
        <BaseDialog
          title={mode === 'create' ? 'Mở Lớp Học HSK Mới' : `Cập Nhật Lớp ${initialData?.code ?? ''}`}
          onClose={requestClose}
          busy={form.submitting}
          maxWidthClass="max-w-2xl"
        >
          <form
            onSubmit={(e) => void form.submit(e)}
            onChange={(event) => {
              if (event.target instanceof HTMLElement && !event.target.matches('input[type="search"]')) {
                setDirty(true);
              }
            }}
            noValidate
            className="mt-4 space-y-4"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="class-code" className={LABEL_CLS}>
                  Mã lớp học <span className="text-[var(--red)]">*</span>
                </label>
                <input
                  {...dialogFieldProps('class-code', fieldIssue)}
                  type="text"
                  maxLength={20}
                  required
                  placeholder="VD: 26H1.1"
                  value={values.code}
                  onChange={(e) => {
                    const value = e.target.value.toUpperCase();
                    if (/^[A-Z0-9_.-]*$/.test(value)) set.code(value);
                  }}
                  className={`${INPUT_CLS} font-semibold num`}
                />
                <DialogFieldError field="class-code" issue={fieldIssue} />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="class-level" className={LABEL_CLS}>
                  Cấp độ <span className="text-[var(--red)]">*</span>
                </label>
                <select
                  {...dialogFieldProps('class-level', fieldIssue)}
                  value={values.level}
                  disabled={derived.isLevelLocked}
                  onChange={(e) => set.level(e.target.value as AcademicLevel | '')}
                  className={INPUT_CLS}
                >
                  <option value="">-- Chọn cấp độ --</option>
                  {ACADEMIC_LEVEL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <DialogFieldError field="class-level" issue={fieldIssue} />
                {derived.isLevelLocked ? (
                  <p className="text-xs font-medium text-[var(--amber)]">
                    Lớp đã có học viên hoặc đang học nên không thể đổi cấp độ
                  </p>
                ) : null}
              </div>
            </div>

            <ClassGradingWeightsFields
              fieldIssue={fieldIssue}
              values={values.grading}
              onChange={set.grading}
            />

            <ClassScheduleFields
              fieldIssue={fieldIssue}
              scheduleDays={values.scheduleDays}
              scheduleStartTime={values.scheduleStartTime}
              scheduleEndTime={values.scheduleEndTime}
              scheduleTextPreview={derived.scheduleTextPreview}
              onSetScheduleDays={(days) => {
                setDirty(true);
                set.scheduleDays(days);
              }}
              onToggleDay={(day) => {
                setDirty(true);
                form.toggleDay(day);
              }}
              onChangeStartTime={set.scheduleStartTime}
              onChangeEndTime={set.scheduleEndTime}
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="class-start-date" className={LABEL_CLS}>
                  Ngày khai giảng <span className="text-[var(--red)]">*</span>
                </label>
                <input
                  {...dialogFieldProps(
                    'class-start-date',
                    fieldIssue,
                    derived.isStartDateLocked ? 'class-start-date-lock-hint' : undefined,
                  )}
                  type="date"
                  disabled={derived.isStartDateLocked}
                  value={values.startDate}
                  onChange={(e) => set.startDate(e.target.value)}
                  className={`${INPUT_CLS} num`}
                />
                <DialogFieldError field="class-start-date" issue={fieldIssue} />
                {derived.isStartDateLocked ? (
                  <p id="class-start-date-lock-hint" className="text-xs font-medium text-[var(--amber)]">
                    Không thể đổi ngày khai giảng khi lớp đã có buổi hoàn thành hoặc dữ liệu điểm danh.
                  </p>
                ) : null}
              </div>
              <div className="space-y-1.5">
                <label htmlFor="class-total-sessions" className={LABEL_CLS}>
                  Tổng số buổi <span className="text-[var(--red)]">*</span>
                </label>
                <input
                  {...dialogFieldProps('class-total-sessions', fieldIssue)}
                  type="text"
                  inputMode="numeric"
                  maxLength={3}
                  value={values.totalSessions}
                  onChange={(e) => {
                    if (/^\d*$/.test(e.target.value)) set.totalSessions(e.target.value);
                  }}
                  className={`${INPUT_CLS} num`}
                />
                <DialogFieldError field="class-total-sessions" issue={fieldIssue} />
              </div>
              <div className="space-y-1.5">
                <span className={LABEL_CLS}>Ngày kết thúc dự kiến</span>
                <div
                  data-testid="expected-end-date"
                  className="rounded-lg border border-[var(--line)] bg-[var(--jade-soft)] px-3.5 py-2 text-sm font-semibold text-[var(--jade)] num"
                >
                  {derived.expectedEndDatePreview
                    ? formatDateDdMmYyyy(derived.expectedEndDatePreview)
                    : 'Chưa đủ dữ liệu'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <TeacherPicker
                  selected={values.teacher}
                  fieldIssue={fieldIssue}
                  onSelect={(teacher) => {
                    setDirty(true);
                    set.teacher(teacher);
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <span className={LABEL_CLS}>Trạng thái lớp</span>
                <div
                  data-testid="class-auto-status"
                  className="flex min-h-[38px] items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]/70 px-3 py-1.5"
                >
                  <StatusTag tone={derived.autoStatus === 'UPCOMING' ? 'amber' : 'jade'}>
                    {formatClassStatusLabel(derived.autoStatus)}
                  </StatusTag>
                  <span className="text-[11px] text-[var(--ink-2)]">Theo ngày khai giảng</span>
                </div>
              </div>
            </div>

            {derived.isTeacherChanged ? (
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--amber)]/30 bg-[var(--amber-soft)] p-3.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="teacher-assigned-from" className={LABEL_CLS}>
                    Ngày bắt đầu nhận lớp của GV mới
                  </label>
                  <input
                    {...dialogFieldProps('teacher-assigned-from', fieldIssue)}
                    type="date"
                    max={form.todayIso}
                    value={values.teacherAssignedFrom}
                    onChange={(e) => set.teacherAssignedFrom(e.target.value)}
                    className={`${INPUT_CLS} num`}
                  />
                  <DialogFieldError field="teacher-assigned-from" issue={fieldIssue} />
                  <p className="text-xs text-[var(--ink-2)]">
                    Quyền phụ trách chuyển ngay khi lưu; chưa hỗ trợ đặt lịch bàn giao vào ngày tương lai.
                  </p>
                </div>
                <div className="space-y-1">
                  <label htmlFor="teacher-change-reason" className={LABEL_CLS}>
                    Lý do đổi giáo viên
                  </label>
                  <input
                    id="teacher-change-reason"
                    type="text"
                    maxLength={255}
                    value={values.teacherChangeReason}
                    onChange={(e) => set.teacherChangeReason(e.target.value)}
                    className={INPUT_CLS}
                  />
                </div>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label htmlFor="class-notes" className={LABEL_CLS}>
                Ghi chú lớp học
              </label>
              <textarea
                id="class-notes"
                rows={2}
                maxLength={1000}
                value={values.notes}
                onChange={(e) => set.notes(e.target.value)}
                className={INPUT_CLS}
              />
            </div>

            <DialogError message={form.formError} />
            <DialogActions
              onCancel={requestClose}
              submitLabel={mode === 'create' ? 'Tạo lớp học' : 'Lưu thay đổi'}
              submittingLabel="Đang lưu..."
              submitting={form.submitting}
            />
          </form>
        </BaseDialog>
      </div>
      {confirmClose ? (
        <ConfirmDialog
          title="Đóng biểu mẫu khi chưa lưu?"
          confirmLabel="Bỏ thay đổi"
          onCancel={() => setConfirmClose(false)}
          onConfirm={onClose}
        >
          Thông tin lớp bạn vừa nhập sẽ bị mất.
        </ConfirmDialog>
      ) : null}
    </>
  );
}
