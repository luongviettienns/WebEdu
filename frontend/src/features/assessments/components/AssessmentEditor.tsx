'use client';

import React, { useMemo, useRef, useState } from 'react';
import type { CourseItemDto } from '@/features/courses/api/courses.api';
import {
  ASSESSMENT_TYPE_LABELS,
  type AssessmentType,
} from '@/features/assessments/api/assessments.api';
import { AssessmentQuestionCard } from '@/features/assessments/components/AssessmentQuestionCard';
import { NewQuestionComposer } from '@/features/assessments/components/NewQuestionComposer';
import { DialogFieldError, dialogFieldProps, focusDialogField, type DialogFieldIssue } from '@/features/common/components/BaseDialog';
import { ConfirmDialog } from '@/features/common/components/ConfirmDialog';
import { useConfirmAssessmentLeave } from '@/features/assessments/hooks/useConfirmAssessmentLeave';
import { useAssessmentWorkspace, type AssessmentMetaField } from '@/features/assessments/hooks/useAssessments';
import { ASSESSMENT_TYPE_PRESETS } from '@/features/assessments/utils/assessment-presets';
import { draftFromQuestion } from '@/features/assessments/utils/question-payload';

const FIELD =
  'w-full min-w-0 max-w-full rounded-lg border border-[var(--line-2)] bg-white px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--blue)] focus:outline-none disabled:bg-[var(--surface-2)]';

export function AssessmentEditor({
  assessmentId,
  courses,
  onBack,
}: {
  assessmentId: string | null;
  courses: CourseItemDto[];
  onBack: () => void;
}) {
  const ws = useAssessmentWorkspace(assessmentId, 'edit');
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [composerDirty, setComposerDirty] = useState(false);
  const detailCourseId = ws.detail?.courseId;
  const metaRef = useRef<HTMLDivElement>(null);
  const [fieldIssue, setFieldIssue] = useState<DialogFieldIssue | null>(null);
  const reportMetaIssue = (key: AssessmentMetaField, message: string) => {
    const field = 'assessment-' + key;
    setFieldIssue({ field, message });
    if (metaRef.current) focusDialogField(metaRef.current, field);
  };

  const hasUnsavedChanges = composerDirty || Boolean(
    ws.detail
      ? ws.title !== ws.detail.title ||
          ws.description !== (ws.detail.description ?? '') ||
          ws.durationMinutes !== (ws.detail.durationMinutes ? String(ws.detail.durationMinutes) : '') ||
          Object.keys(ws.drafts).length > 0
      : ws.title.trim() || ws.description.trim() || ws.courseId || ws.type !== 'HOMEWORK',
  );

  useConfirmAssessmentLeave(hasUnsavedChanges);

  const courseOptions = useMemo(() => {
    const active = courses.filter((c) => c.isActive);
    if (detailCourseId && !active.some((c) => c.id === detailCourseId)) {
      const existing = courses.find((c) => c.id === detailCourseId);
      return existing ? [existing, ...active] : active;
    }
    return active;
  }, [courses, detailCourseId]);

  return (
    <div className="min-w-0 space-y-4">
      <button
        type="button"
        className="text-sm font-semibold text-[var(--blue)]"
        onClick={() => (hasUnsavedChanges ? setConfirmLeave(true) : onBack())}
      >
        ← Danh sách đề
      </button>
      {ws.error ? (
        <div role="alert" className="rounded-xl border border-[var(--red)]/30 bg-[var(--red-soft)] px-4 py-3 text-sm text-[var(--red-ink)]">
          {ws.error}
        </div>
      ) : null}
      {ws.saved ? (
        <p role="status" className="text-sm font-medium text-[var(--jade)]">
          {ws.saved}
        </p>
      ) : null}
      {ws.isLocked ? (
        <div className="rounded-xl border border-[var(--amber)]/30 bg-[var(--amber-soft)] px-4 py-2.5 text-sm text-[var(--amber)]">
          Đề đã phát hành hoặc đã khóa, chỉ có thể xem hoặc nhân bản từ danh sách.
        </div>
      ) : null}
      <div ref={metaRef} className="grid min-w-0 gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 md:grid-cols-2">
        <div>
        <input
          {...dialogFieldProps("assessment-title", fieldIssue)}
          className={FIELD}
          value={ws.title}
          disabled={ws.isLocked || ws.saving}
          onChange={(e) => ws.setTitle(e.target.value)}
          placeholder="Tên đề"
          aria-label="Tên đề"
        />
        <DialogFieldError field="assessment-title" issue={fieldIssue} />
        </div>
        <select
          className={FIELD}
          value={ws.type}
          onChange={(e) => ws.setType(e.target.value as AssessmentType)}
          aria-label="Loại đề"
          disabled={Boolean(ws.detail) || ws.saving}
        >
          {Object.entries(ASSESSMENT_TYPE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <div>
        <select
          {...dialogFieldProps("assessment-course", fieldIssue)}
          className={FIELD}
          value={ws.courseId}
          onChange={(e) => ws.setCourseId(e.target.value)}
          aria-label="Khóa HSK"
          disabled={Boolean(ws.detail) || ws.saving}
        >
          <option value="">Chọn khóa HSK</option>
          {courseOptions.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <DialogFieldError field="assessment-course" issue={fieldIssue} />
        </div>
        <div>
        <input
          {...dialogFieldProps("assessment-duration", fieldIssue)}
          className={FIELD}
          value={ws.durationMinutes}
          disabled={ws.isLocked || ws.saving}
          onChange={(e) => ws.setDurationMinutes(e.target.value)}
          placeholder={
            ASSESSMENT_TYPE_PRESETS[ws.type].defaultDurationMinutes === null
              ? 'Không giới hạn (phút, tuỳ chọn)'
              : 'Thời gian (phút)'
          }
          aria-label="Thời gian làm bài"
        />
        <DialogFieldError field="assessment-duration" issue={fieldIssue} />
        </div>
        <textarea
          className={`${FIELD} md:col-span-2`}
          rows={2}
          value={ws.description}
          disabled={ws.isLocked || ws.saving}
          onChange={(e) => ws.setDescription(e.target.value)}
          placeholder="Mô tả đề (tuỳ chọn)"
          aria-label="Mô tả đề"
        />
        {!ws.isLocked ? (
          <div
            data-testid="assessment-type-preset-hint"
            className="rounded-lg border border-[var(--blue)]/20 bg-[var(--blue-soft)] px-3.5 py-2 text-xs text-[var(--blue)] md:col-span-2"
          >
            <span className="font-semibold">
              {ASSESSMENT_TYPE_LABELS[ws.type]} ({ASSESSMENT_TYPE_PRESETS[ws.type].durationLabel}):{' '}
            </span>
            <span>{ASSESSMENT_TYPE_PRESETS[ws.type].sectionHint}</span>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-2 md:col-span-2">
          <button
            type="button"
            disabled={Boolean(assessmentId && !ws.detail) || ws.isLocked || ws.saving}
            onClick={() => { setFieldIssue(null); void ws.saveDraft(reportMetaIssue); }}
            className="rounded-lg bg-[var(--red)] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            Lưu nháp
          </button>
          <button
            type="button"
            disabled={!ws.detail || ws.isLocked || ws.questions.length === 0 || ws.hasNeedsReview || ws.saving}
            onClick={() => { setFieldIssue(null); void ws.publish(undefined, reportMetaIssue); }}
            className="rounded-lg border border-[var(--blue)] bg-white px-4 py-2 text-sm font-semibold text-[var(--blue)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Phát hành
          </button>
        </div>
      </div>

      {!ws.detail ? (
        <div className="rounded-xl border border-dashed border-[var(--line-2)] bg-[var(--surface)]/80 px-4 py-3 text-xs leading-relaxed text-[var(--ink-2)]">
          <strong className="font-semibold text-[var(--ink)]">Bước tiếp theo:</strong> Chọn Khóa HSK và bấm{' '}
          <strong className="font-semibold text-[var(--ink)]">Lưu nháp</strong> để mở khu vực thêm câu hỏi (gồm câu{' '}
          <strong>Nghe</strong> / <strong>Hình ảnh</strong> và khung tải file MP3, ảnh). Nếu đã có đề trên Word, quay
          lại danh sách chọn <strong>Tải đề Word</strong> để import cả đề kèm file nghe/ảnh một lượt.
        </div>
      ) : null}

      {ws.detail ? (
        <div className="min-w-0 space-y-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Câu hỏi ({ws.questions.length})</h2>
            <button type="button" className="text-xs font-semibold text-[var(--blue)]" onClick={() => ws.setPreview((v) => !v)}>
              {ws.preview ? 'Đang xem trước như HV' : 'Xem trước như HV'}
            </button>
          </div>
          {ws.questions.map((q, index) => (
            <AssessmentQuestionCard
              key={q.id}
              question={q}
              draft={ws.drafts[q.id] ?? draftFromQuestion(q)}
              index={index}
              total={ws.questions.length}
              preview={ws.preview}
              disabled={ws.isLocked || ws.preview}
              saving={ws.saving}
              assessmentId={ws.detail!.id}
              mediaLibrary={ws.library}
              onUploadMedia={ws.handleUpload}
              onDraftChange={ws.setQuestionDraft}
              onSave={(row, patch) => void ws.handlePatchQuestion(row, patch, 'Đã lưu câu hỏi')}
              onConfirm={(row, patch) => void ws.handlePatchQuestion(row, patch)}
              onMove={(idx, delta) => void ws.handleMove(idx, delta)}
              onDelete={(row) => void ws.handleDelete(row)}
              onValidationError={ws.setError}
            />
          ))}
          {!ws.preview ? (
            <NewQuestionComposer
              assessmentId={ws.detail.id}
              mediaLibrary={ws.library}
              onUploadMedia={ws.handleUpload}
              onAdd={ws.handleAddQuestion}
              onDirtyChange={setComposerDirty}
              disabled={ws.isLocked}
              saving={ws.saving}
            />
          ) : null}
        </div>
      ) : null}

      {confirmLeave ? (
        <ConfirmDialog
          title="Rời trang khi chưa lưu?"
          confirmLabel="Rời trang"
          onCancel={() => setConfirmLeave(false)}
          onConfirm={() => {
            setConfirmLeave(false);
            onBack();
          }}
        >
          Bạn có thay đổi chưa lưu nháp. Nếu quay lại danh sách đề lúc này, các chỉnh sửa chưa lưu sẽ bị mất.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
