'use client';

import React, { useEffect, useState } from 'react';
import {
  createClass,
  previewClassSchedule,
  updateClass,
  type ClassItem,
  type TeacherOptionItem,
} from '@/features/classes/api/classes.api';
import {
  formatPassingScore,
  validateClassGradingInputs,
  type ClassGradingFormValues,
} from '@/features/classes/utils/class-grading.util';
import {
  MAX_CLASS_TOTAL_SESSIONS,
  getTodayVnIsoDate,
  hasClassScheduleRuleChanged,
  resolveOpenClassStatusByStartDate,
  validateClassFormInput,
} from '@/features/classes/utils/schedule.util';
import { focusDialogField, type DialogFieldIssue } from '@/features/common/components/BaseDialog';
import type { AcademicLevel } from '@/lib/academic-level';
import { extractErrorMessage } from '@/lib/api-client';

export interface UseClassFormArgs {
  mode: 'create' | 'edit';
  initialData?: ClassItem | null;
  onSuccess: (saved: ClassItem) => void;
}

/**
 * Trạng thái + kiểm tra hợp lệ + gửi dữ liệu của form lớp học (tách khỏi phần giao diện).
 * Không tự chọn giáo viên/cấp độ: người dùng phải chọn rõ ràng.
 */
export function useClassForm({ mode, initialData, onSuccess }: UseClassFormArgs) {
  const todayIso = getTodayVnIsoDate();

  const [code, setCode] = useState(initialData?.code ?? '');
  const [level, setLevel] = useState<AcademicLevel | ''>(initialData?.level ?? '');
  const [grading, setGradingState] = useState<ClassGradingFormValues>({
    miniTestWeight: String(initialData?.miniTestWeight ?? 20),
    midtermWeight: String(initialData?.midtermWeight ?? 30),
    finalWeight: String(initialData?.finalWeight ?? 50),
    passingScore: formatPassingScore(initialData?.passingScore ?? 5),
  });
  const [teacher, setTeacher] = useState<TeacherOptionItem | null>(
    initialData
      ? {
          id: initialData.teacherId,
          fullName: initialData.teacher.fullName,
          email: initialData.teacher.email,
        }
      : null,
  );
  const [teacherAssignedFrom, setTeacherAssignedFrom] = useState(todayIso);
  const [teacherChangeReason, setTeacherChangeReason] = useState('');
  const [scheduleDays, setScheduleDays] = useState<number[]>(
    initialData?.scheduleDays?.length ? [...initialData.scheduleDays] : [1, 3, 5],
  );
  const [scheduleStartTime, setScheduleStartTime] = useState(initialData?.scheduleStartTime ?? '18:00');
  const [scheduleEndTime, setScheduleEndTime] = useState(initialData?.scheduleEndTime ?? '19:30');
  const [startDate, setStartDate] = useState(initialData?.startDate ?? todayIso);
  const [totalSessions, setTotalSessions] = useState(String(initialData?.totalSessions ?? 24));
  const [notes, setNotes] = useState(initialData?.notes ?? '');
  const [formError, setFormError] = useState('');
  const [fieldIssue, setFieldIssue] = useState<DialogFieldIssue | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [previewResult, setPreviewResult] = useState<{
    expectedEndDate: string | null;
    scheduleText: string;
  }>({
    expectedEndDate: initialData?.expectedEndDate ?? null,
    scheduleText: initialData?.scheduleText ?? 'Đang tính lịch học...',
  });

  const isLevelLocked =
    mode === 'edit' &&
    Boolean(initialData && (initialData.totalEnrollmentsCount > 0 || initialData.status === 'ACTIVE'));
  const isStartDateLocked =
    mode === 'edit' &&
    Boolean(
      initialData &&
        (initialData.isStartDateLocked ||
          (initialData.completedSessionsCount ?? 0) > 0),
    );
  const isTeacherChanged =
    mode === 'edit' && Boolean(initialData && teacher && teacher.id !== initialData.teacherId);

  const parsedSessions = Number(totalSessions.trim());
  const isScheduleComplete =
    scheduleDays.length > 0 &&
    /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(scheduleStartTime) &&
    /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(scheduleEndTime) &&
    scheduleStartTime < scheduleEndTime &&
    /^\d{4}-\d{2}-\d{2}$/.test(startDate.trim()) &&
    Number.isInteger(parsedSessions) &&
    parsedSessions >= 1 &&
    parsedSessions <= MAX_CLASS_TOTAL_SESSIONS;

  const isUnchangedEditRule =
    mode === 'edit' &&
    Boolean(
      initialData &&
        !hasClassScheduleRuleChanged(initialData, {
          startDate: startDate.trim(),
          parsedSessions,
          scheduleDays,
          scheduleStartTime,
          scheduleEndTime,
        }),
    );

  const expectedEndDatePreview = !isScheduleComplete
    ? null
    : isUnchangedEditRule ? (initialData?.expectedEndDate ?? null) : previewResult.expectedEndDate;
  const scheduleTextPreview = !isScheduleComplete
    ? 'Chưa chọn đầy đủ lịch học'
    : isUnchangedEditRule ? (initialData?.scheduleText ?? previewResult.scheduleText) : previewResult.scheduleText;

  useEffect(() => {
    if (!isScheduleComplete || isUnchangedEditRule) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const preview = await previewClassSchedule(
          {
            scheduleDays,
            scheduleStartTime,
            scheduleEndTime,
            startDate: startDate.trim(),
            totalSessions: parsedSessions,
            ...(teacher?.id ? { teacherId: teacher.id } : {}),
            ...(initialData?.id ? { excludeClassId: initialData.id } : {}),
          },
          { signal: controller.signal },
        );
        if (!controller.signal.aborted) {
          setPreviewResult({ expectedEndDate: preview.expectedEndDate, scheduleText: preview.scheduleText });
        }
      } catch {
        if (!controller.signal.aborted) {
          setPreviewResult({ expectedEndDate: null, scheduleText: 'Không thể tải xem trước lịch học' });
        }
      }
    }, 80);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [isScheduleComplete, isUnchangedEditRule, initialData?.id, parsedSessions, scheduleDays, scheduleStartTime, scheduleEndTime, startDate, teacher?.id]);

  const setGrading = (patch: Partial<ClassGradingFormValues>) =>
    setGradingState((prev) => ({ ...prev, ...patch }));

  const toggleDay = (dayValue: number) =>
    setScheduleDays((prev) =>
      prev.includes(dayValue)
        ? prev.filter((d) => d !== dayValue)
        : [...prev, dayValue],
    );

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const showFieldError = (issue: DialogFieldIssue) => {
      setFieldIssue(issue);
      focusDialogField(form, issue.field);
    };
    setFormError('');
    setFieldIssue(null);
    const normalizedCode = code.trim().toUpperCase();
    const trimmedStartDate = startDate.trim();
    const parsedTotal = Number(totalSessions.trim());
    const teacherId = teacher?.id ?? '';

    const validationError = validateClassFormInput({
      code: normalizedCode,
      level,
      teacherId,
      scheduleDays,
      scheduleStartTime,
      scheduleEndTime,
      startDate: trimmedStartDate,
      parsedSessions: parsedTotal,
      teacherAssignedFrom: isTeacherChanged ? teacherAssignedFrom : undefined,
      todayIso,
    });
    if (validationError) {
      showFieldError(validationError);
      return;
    }

    const gradingValidation = validateClassGradingInputs(grading);
    if (!gradingValidation.ok) {
      showFieldError({ field: gradingValidation.field, message: gradingValidation.error });
      return;
    }

    setSubmitting(true);
    try {
      const saved =
        mode === 'create'
          ? await createClass({
              code: normalizedCode,
              level: level as AcademicLevel,
              ...gradingValidation.data,
              teacherId,
              scheduleDays,
              scheduleStartTime,
              scheduleEndTime,
              startDate: trimmedStartDate,
              totalSessions: parsedTotal,
              notes: notes.trim() || undefined,
            })
          : await updateClass(initialData!.id, {
              code: normalizedCode,
              level: isLevelLocked ? undefined : (level as AcademicLevel),
              ...gradingValidation.data,
              teacherId,
              teacherAssignedFrom: isTeacherChanged ? teacherAssignedFrom : undefined,
              teacherChangeReason: isTeacherChanged ? teacherChangeReason.trim() || undefined : undefined,
              scheduleDays,
              scheduleStartTime,
              scheduleEndTime,
              startDate: isStartDateLocked ? undefined : trimmedStartDate,
              totalSessions: parsedTotal,
              notes: notes.trim() || null,
            });
      onSuccess(saved);
    } catch (error) {
      const message = extractErrorMessage(error, 'Không thể lưu thông tin lớp học');
      if (message.startsWith('Mã lớp học')) {
        showFieldError({ field: 'class-code', message });
      } else {
        setFormError(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return {
    todayIso,
    values: {
      code,
      level,
      grading,
      teacher,
      teacherAssignedFrom,
      teacherChangeReason,
      scheduleDays,
      scheduleStartTime,
      scheduleEndTime,
      startDate,
      totalSessions,
      notes,
    },
    set: {
      code: setCode,
      level: setLevel,
      grading: setGrading,
      teacher: setTeacher,
      teacherAssignedFrom: setTeacherAssignedFrom,
      teacherChangeReason: setTeacherChangeReason,
      scheduleDays: setScheduleDays,
      scheduleStartTime: setScheduleStartTime,
      scheduleEndTime: setScheduleEndTime,
      startDate: setStartDate,
      totalSessions: setTotalSessions,
      notes: setNotes,
    },
    toggleDay,
    derived: {
      autoStatus: resolveOpenClassStatusByStartDate(startDate, todayIso),
      isLevelLocked,
      isStartDateLocked,
      isTeacherChanged,
      expectedEndDatePreview,
      scheduleTextPreview,
    },
    formError,
    fieldIssue,
    submitting,
    submit,
  };
}
