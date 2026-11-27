'use client';

import React, { useState } from 'react';
import {
  COURSE_LEVEL_OPTIONS,
  createCourse,
  updateCourse,
  type CourseItemDto,
  type CourseLevel,
} from '@/features/courses/api/courses.api';
import { CourseGradingWeightsFields } from '@/features/courses/components/CourseGradingWeightsFields';
import { validateCourseGradingInputs } from '@/features/courses/utils/course-grading.util';
import {
  BaseDialog,
  DIALOG_INPUT_CLS,
  DIALOG_LABEL_CLS,
  DialogActions,
  DialogError,
  DialogFieldError,
  dialogFieldProps,
  focusDialogField,
  type DialogFieldIssue,
} from '@/features/common/components/BaseDialog';
import { extractErrorMessage, isUnauthorizedError } from '@/lib/api-client';

interface CourseFormModalProps {
  mode: 'create' | 'edit';
  selectedCourse: CourseItemDto | null;
  onClose: () => void;
  onSuccess: (bannerMessage: string) => void;
  onAuthError: (error: unknown) => boolean;
}

export function CourseFormModal({
  mode,
  selectedCourse,
  onClose,
  onSuccess,
  onAuthError,
}: CourseFormModalProps) {
  const [code, setCode] = useState<string>(selectedCourse?.code ?? '');
  const [name, setName] = useState<string>(selectedCourse?.name ?? '');
  const [level, setLevel] = useState<CourseLevel>(selectedCourse?.level ?? 'HSK1');
  const [defaultSessions, setDefaultSessions] = useState<string>(
    selectedCourse?.defaultSessions !== null && selectedCourse?.defaultSessions !== undefined
      ? String(selectedCourse.defaultSessions)
      : '24',
  );
  const [miniTestWeight, setMiniTestWeight] = useState<string>(
    String(selectedCourse?.miniTestWeight ?? 20),
  );
  const [midtermWeight, setMidtermWeight] = useState<string>(
    String(selectedCourse?.midtermWeight ?? 30),
  );
  const [finalWeight, setFinalWeight] = useState<string>(
    String(selectedCourse?.finalWeight ?? 50),
  );
  const [passingScore, setPassingScore] = useState<string>(
    String(selectedCourse?.passingScore ?? 5),
  );
  const [description, setDescription] = useState<string>(selectedCourse?.description ?? '');
  const [isActive, setIsActive] = useState<boolean>(selectedCourse?.isActive ?? true);
  const [formError, setFormError] = useState<string>('');
  const [fieldIssue, setFieldIssue] = useState<DialogFieldIssue | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const showFieldError = (field: string, message: string) => {
      setFieldIssue({ field, message });
      focusDialogField(form, field);
    };
    setFormError('');
    setFieldIssue(null);

    const normalizedCode = code.trim().toUpperCase();
    const trimmedName = name.trim();
    const trimmedSessions = defaultSessions.trim();

    if (
      normalizedCode.length < 2 ||
      normalizedCode.length > 30 ||
      !/^[A-Z0-9_-]+$/.test(normalizedCode)
    ) {
      showFieldError(
        'course-code',
        'Mã khóa học phải từ 2 đến 30 ký tự (chữ in hoa, chữ số, gạch ngang hoặc gạch dưới)',
      );
      return;
    }
    if (trimmedName.length < 2 || trimmedName.length > 150) {
      showFieldError('course-name', 'Tên khóa học bắt buộc từ 2 đến 150 ký tự');
      return;
    }

    let parsedSessions: number | null = null;
    if (trimmedSessions !== '') {
      const numeric = Number(trimmedSessions);
      if (!Number.isInteger(numeric) || numeric < 1 || numeric > 200) {
        showFieldError('course-sessions', 'Số buổi mặc định phải là số nguyên từ 1 đến 200 buổi');
        return;
      }
      parsedSessions = numeric;
    }

    const gradingValidation = validateCourseGradingInputs({
      miniTestWeight,
      midtermWeight,
      finalWeight,
      passingScore,
    });
    if (!gradingValidation.ok) {
      showFieldError(gradingValidation.field, gradingValidation.error);
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        code: normalizedCode,
        name: trimmedName,
        level,
        defaultSessions: parsedSessions,
        ...gradingValidation.data,
        description: description.trim() || null,
        isActive,
      };
      if (mode === 'create') {
        const created = await createCourse(payload);
        onSuccess(`Đã thêm khóa học ${created.code} (${created.name}) thành công.`);
      } else if (selectedCourse) {
        const updated = await updateCourse(selectedCourse.id, payload);
        onSuccess(`Đã cập nhật khóa học ${updated.code} thành công.`);
      }
    } catch (error) {
      if (isUnauthorizedError(error)) {
        onAuthError(error);
        return;
      }
      const message = extractErrorMessage(error, 'Không thể lưu thông tin khóa học');
      if (message.startsWith('Mã khóa học')) {
        showFieldError('course-code', message);
      } else {
        setFormError(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BaseDialog
      title={mode === 'create' ? 'Thêm Khóa Học HSK Mới' : 'Chỉnh Sửa Thông Tin Khóa Học'}
      onClose={onClose}
      busy={submitting}
    >

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="course-code" className={DIALOG_LABEL_CLS}>
                Mã khóa học <span className="text-[var(--red)]">*</span>
              </label>
              <input
                {...dialogFieldProps("course-code", fieldIssue)}
                type="text"
                maxLength={30}
                required
                placeholder="VD: HSK1, HSK3-TC, GT-CB"
                value={code}
                onChange={(e) => {
                  const value = e.target.value.toUpperCase();
                  if (/^[A-Z0-9_-]*$/.test(value)) setCode(value);
                }}
                className={`${DIALOG_INPUT_CLS} font-semibold num`}
              />
              <DialogFieldError field="course-code" issue={fieldIssue} />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="course-level" className={DIALOG_LABEL_CLS}>
                Cấp độ đào tạo <span className="text-[var(--red)]">*</span>
              </label>
              <select
                id="course-level"
                value={level}
                onChange={(e) => setLevel(e.target.value as CourseLevel)}
                className={DIALOG_INPUT_CLS}
              >
                {COURSE_LEVEL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="course-name" className={DIALOG_LABEL_CLS}>
              Tên khóa học <span className="text-[var(--red)]">*</span>
            </label>
            <input
              {...dialogFieldProps("course-name", fieldIssue)}
              type="text"
              maxLength={150}
              required
              placeholder="VD: Tiếng Trung HSK 1 — 汉语水平考试一级"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={DIALOG_INPUT_CLS}
            />
            <DialogFieldError field="course-name" issue={fieldIssue} />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="course-sessions" className={DIALOG_LABEL_CLS}>
                Số buổi mặc định
              </label>
              <input
                {...dialogFieldProps("course-sessions", fieldIssue)}
                type="text"
                inputMode="numeric"
                maxLength={3}
                value={defaultSessions}
                onChange={(e) => {
                  if (/^\d*$/.test(e.target.value)) setDefaultSessions(e.target.value);
                }}
                className={`${DIALOG_INPUT_CLS} num`}
              />
              <DialogFieldError field="course-sessions" issue={fieldIssue} />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="course-active" className={DIALOG_LABEL_CLS}>Trạng thái áp dụng</label>
              <select
                id="course-active"
                value={isActive ? 'ACTIVE' : 'INACTIVE'}
                onChange={(e) => setIsActive(e.target.value === 'ACTIVE')}
                className={DIALOG_INPUT_CLS}
              >
                <option value="ACTIVE">Đang sử dụng</option>
                <option value="INACTIVE">Ngừng sử dụng</option>
              </select>
            </div>
          </div>

          <CourseGradingWeightsFields
            fieldIssue={fieldIssue}
            miniTestWeight={miniTestWeight}
            midtermWeight={midtermWeight}
            finalWeight={finalWeight}
            passingScore={passingScore}
            onChangeMiniTestWeight={setMiniTestWeight}
            onChangeMidtermWeight={setMidtermWeight}
            onChangeFinalWeight={setFinalWeight}
            onChangePassingScore={setPassingScore}
          />

          <div className="space-y-1.5">
            <label htmlFor="course-description" className={DIALOG_LABEL_CLS}>Mô tả / Giáo trình áp dụng</label>
            <textarea
              id="course-description"
              rows={3}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={DIALOG_INPUT_CLS}
            />
          </div>

          <DialogError message={formError} />
          <DialogActions
            onCancel={onClose}
            submitLabel="Lưu khóa học"
            submittingLabel="Đang lưu..."
            submitting={submitting}
          />
        </form>
    </BaseDialog>
  );
}
