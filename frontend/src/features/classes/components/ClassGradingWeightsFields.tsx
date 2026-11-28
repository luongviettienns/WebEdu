'use client';

import React from 'react';
import {
  DIALOG_INPUT_CLS,
  DIALOG_LABEL_CLS,
  DialogFieldError,
  dialogFieldProps,
  type DialogFieldIssue,
} from '@/features/common/components/BaseDialog';
import {
  summarizeClassWeights,
  type ClassGradingFormValues,
} from '@/features/classes/utils/class-grading.util';

export interface ClassGradingWeightsFieldsProps {
  fieldIssue: DialogFieldIssue | null;
  values: ClassGradingFormValues;
  onChange: (patch: Partial<ClassGradingFormValues>) => void;
}

export function ClassGradingWeightsFields({
  fieldIssue,
  values,
  onChange,
}: ClassGradingWeightsFieldsProps) {
  const { sum, isValid } = summarizeClassWeights(values);

  return (
    <div className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-2)]">
          Công thức điểm tổng kết
        </span>
        <span
          {...dialogFieldProps('class-weight-total', fieldIssue)}
          tabIndex={-1}
          data-testid="class-weights-sum"
          className={`num inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${
            isValid
              ? 'border-[var(--jade)]/30 bg-[var(--jade-soft)] text-[var(--jade)]'
              : 'border-[var(--red)]/30 bg-[var(--red-soft)] text-[var(--red-ink)]'
          }`}
        >
          Tổng tỷ trọng: {sum ?? 0}% / 100%
        </span>
      </div>

      <DialogFieldError field="class-weight-total" issue={fieldIssue} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <div className="space-y-1.5">
          <label htmlFor="class-mini-test-weight" className={DIALOG_LABEL_CLS}>
            Mini-test (%) <span className="text-[var(--red)]">*</span>
          </label>
          <input
            {...dialogFieldProps('class-mini-test-weight', fieldIssue)}
            type="text"
            inputMode="numeric"
            maxLength={3}
            required
            value={values.miniTestWeight}
            onChange={(e) => {
              if (/^\d*$/.test(e.target.value)) onChange({ miniTestWeight: e.target.value });
            }}
            className={`${DIALOG_INPUT_CLS} num`}
          />
          <DialogFieldError field="class-mini-test-weight" issue={fieldIssue} />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="class-midterm-weight" className={DIALOG_LABEL_CLS}>
            Giữa kỳ (%) <span className="text-[var(--red)]">*</span>
          </label>
          <input
            {...dialogFieldProps('class-midterm-weight', fieldIssue)}
            type="text"
            inputMode="numeric"
            maxLength={3}
            required
            value={values.midtermWeight}
            onChange={(e) => {
              if (/^\d*$/.test(e.target.value)) onChange({ midtermWeight: e.target.value });
            }}
            className={`${DIALOG_INPUT_CLS} num`}
          />
          <DialogFieldError field="class-midterm-weight" issue={fieldIssue} />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="class-final-weight" className={DIALOG_LABEL_CLS}>
            Cuối kỳ (%) <span className="text-[var(--red)]">*</span>
          </label>
          <input
            {...dialogFieldProps('class-final-weight', fieldIssue)}
            type="text"
            inputMode="numeric"
            maxLength={3}
            required
            value={values.finalWeight}
            onChange={(e) => {
              if (/^\d*$/.test(e.target.value)) onChange({ finalWeight: e.target.value });
            }}
            className={`${DIALOG_INPUT_CLS} num`}
          />
          <DialogFieldError field="class-final-weight" issue={fieldIssue} />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="class-passing-score" className={DIALOG_LABEL_CLS}>
            Điểm Đạt (/10) <span className="text-[var(--red)]">*</span>
          </label>
          <input
            {...dialogFieldProps('class-passing-score', fieldIssue)}
            type="text"
            inputMode="decimal"
            required
            value={values.passingScore}
            onChange={(e) => {
              if (/^\d*(?:[.,]\d{0,2})?$/.test(e.target.value)) onChange({ passingScore: e.target.value });
            }}
            className={`${DIALOG_INPUT_CLS} num`}
          />
          <DialogFieldError field="class-passing-score" issue={fieldIssue} />
        </div>
      </div>

      <p className="text-[11px] text-[var(--ink-3)]">
        BTVN được thống kê tách biệt để theo dõi chuyên cần nộp bài, không tính vào điểm tổng kết.
      </p>
    </div>
  );
}
