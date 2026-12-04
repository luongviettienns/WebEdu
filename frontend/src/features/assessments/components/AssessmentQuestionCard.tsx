'use client';

import React, { useRef, useState } from 'react';
import {
  QUESTION_TYPE_LABELS,
  type QuestionType,
  type TeacherQuestionDto,
} from '@/features/assessments/api/assessments.api';
import type { MediaItem } from '@/features/assessments/components/MediaAttach';
import { QuestionTypeFields } from '@/features/assessments/components/QuestionTypeFields';
import { getNeedsReviewHint } from '@/features/assessments/utils/review-hints';
import {
  buildConfirmQuestionPatch,
  buildDirtyQuestionPatch,
  convertPayloadForType,
  type QuestionDraft,
  type QuestionUpdatePatch,
} from '@/features/assessments/utils/question-payload';

const PROMPT_INPUT =
  'w-full min-w-0 max-w-full rounded-lg border border-[var(--line-2)] bg-white px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--blue)] focus:outline-none disabled:bg-[var(--surface-2)]';
const POINTS_INPUT =
  'w-20 rounded-lg border border-[var(--line-2)] bg-white px-2.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--blue)] focus:outline-none disabled:bg-[var(--surface-2)]';

export function AssessmentQuestionCard({
  question,
  draft,
  index,
  total,
  preview,
  disabled,
  saving = false,
  assessmentId,
  mediaLibrary,
  hasSectionAudio = false,
  onUploadMedia,
  onDraftChange,
  onSave,
  onConfirm,
  onMove,
  onDelete,
  onValidationError,
}: {
  question: TeacherQuestionDto;
  draft: QuestionDraft;
  index: number;
  total: number;
  preview: boolean;
  disabled: boolean;
  saving?: boolean;
  assessmentId: string;
  mediaLibrary: MediaItem[];
  hasSectionAudio?: boolean;
  onUploadMedia?: (file: File) => Promise<string>;
  onDraftChange: (questionId: string, next: QuestionDraft) => void;
  onSave: (question: TeacherQuestionDto, patch: QuestionUpdatePatch) => void;
  onConfirm: (question: TeacherQuestionDto, patch: QuestionUpdatePatch) => void;
  onMove: (index: number, delta: -1 | 1) => void;
  onDelete: (question: TeacherQuestionDto) => void;
  onValidationError?: (message: string) => void;
}) {
  const [cardError, setCardError] = useState<string | null>(null);
  const promptRef = useRef<HTMLInputElement | null>(null);
  const pointsRef = useRef<HTMLInputElement | null>(null);

  const isDirty =
    draft.type !== question.type ||
    draft.prompt !== question.prompt ||
    draft.points !== String(question.points) ||
    JSON.stringify(draft.payload) !== JSON.stringify(question.payload);

  const reportCardError = (err: unknown) => {
    const message = err instanceof Error ? err.message : 'Dữ liệu câu hỏi không hợp lệ';
    setCardError(message);
    if (message.toLowerCase().includes('nội dung')) {
      promptRef.current?.focus();
    } else if (message.toLowerCase().includes('điểm')) {
      pointsRef.current?.focus();
    }
    onValidationError?.(message);
  };

  const handleSave = () => {
    setCardError(null);
    try {
      const patch = buildDirtyQuestionPatch(question, draft, true);
      if (patch) onSave(question, patch);
    } catch (err) {
      reportCardError(err);
    }
  };

  const handleConfirm = () => {
    setCardError(null);
    try {
      onConfirm(question, buildConfirmQuestionPatch(draft));
    } catch (err) {
      reportCardError(err);
    }
  };

  return (
    <article
      id={`question-card-${question.id}`}
      data-needs-review={question.needsReview ? 'true' : 'false'}
      aria-label={`Câu ${index + 1}`}
      className={`min-w-0 scroll-mt-32 space-y-2.5 rounded-xl border p-3.5 ${
        question.needsReview ? 'border-[var(--amber)] bg-[var(--amber-soft)]' : 'border-[var(--line)] bg-[var(--surface)]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {preview ? (
          <div className="text-sm font-medium text-[var(--ink)]">
            {index + 1}. {draft.prompt}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-[var(--ink)]">Câu {index + 1}</span>
            <span className="sr-only">
              {index + 1}. {draft.prompt}
            </span>
            <select
              aria-label={`Loại câu hỏi câu ${index + 1}`}
              value={draft.type}
              disabled={disabled || saving}
              onChange={(e) => {
                const nextType = e.target.value as QuestionType;
                setCardError(null);
                onDraftChange(question.id, {
                  ...draft,
                  type: nextType,
                  payload: convertPayloadForType(draft.type, nextType, draft.payload),
                });
              }}
              className="rounded border border-[var(--line-2)] bg-white px-2 py-0.5 text-xs font-medium text-[var(--ink-2)] focus:border-[var(--blue)] focus:outline-none disabled:bg-[var(--surface-2)]"
            >
              {(Object.entries(QUESTION_TYPE_LABELS) as Array<[QuestionType, string]>).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {question.needsReview ? (
              <span className="rounded bg-[var(--surface)] px-2 py-0.5 text-xs font-semibold text-[var(--amber)]">
                Cần kiểm tra
              </span>
            ) : (
              <span className="rounded bg-[var(--jade-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--jade)]">
                Đã khớp
              </span>
            )}
          </div>
        )}
        <div className="flex items-center gap-2 text-xs">
          {preview ? (
            <>
              <span className="rounded bg-[var(--surface-2)] px-2 py-0.5 text-[var(--ink-2)]">
                {QUESTION_TYPE_LABELS[draft.type]}
              </span>
              {question.needsReview ? (
                <span className="rounded bg-[var(--surface)] px-2 py-0.5 font-semibold text-[var(--amber)]">
                  Cần kiểm tra
                </span>
              ) : null}
              <span className="text-[var(--ink-3)]">{question.points} điểm</span>
            </>
          ) : (
            <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--ink-2)]">
              <span>Điểm</span>
              <input
                ref={pointsRef}
                type="number"
                min="0.25"
                step="0.25"
                className={POINTS_INPUT}
                value={draft.points}
                aria-label={`Điểm câu ${index + 1}`}
                disabled={disabled || saving}
                onChange={(e) => {
                  setCardError(null);
                  onDraftChange(question.id, { ...draft, points: e.target.value });
                }}
              />
            </label>
          )}
        </div>
      </div>

      {!preview && question.needsReview ? (
        <div className="rounded-lg border border-[var(--amber)]/40 bg-white/85 px-3 py-1.5 text-xs text-[var(--ink-2)]">
          <strong className="font-semibold text-[var(--amber)]">Hướng dẫn: </strong>
          {getNeedsReviewHint(question, draft, hasSectionAudio)}
        </div>
      ) : null}

      {!preview ? (
        <input
          ref={promptRef}
          className={PROMPT_INPUT}
          value={draft.prompt}
          aria-label={`Nội dung câu ${index + 1}`}
          disabled={disabled || saving}
          onChange={(e) => {
            setCardError(null);
            onDraftChange(question.id, { ...draft, prompt: e.target.value });
          }}
        />
      ) : null}

      <QuestionTypeFields
        type={draft.type}
        payload={draft.payload}
        groupId={question.id}
        hideAnswer={preview}
        disabled={disabled || saving}
        assessmentId={assessmentId}
        mediaLibrary={mediaLibrary}
        hasSectionAudio={hasSectionAudio}
        onUploadMedia={onUploadMedia}
        onChange={(next) => {
          setCardError(null);
          onDraftChange(question.id, { ...draft, payload: next });
        }}
      />

      {!preview && cardError ? (
        <div
          role="alert"
          className="rounded-lg border border-[var(--red)]/30 bg-[var(--red-soft)] px-3 py-2 text-xs font-medium text-[var(--red-ink)]"
        >
          {cardError}
        </div>
      ) : null}

      {!preview ? (
        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-semibold">
          {question.needsReview ? (
            <button
              type="button"
              disabled={disabled || saving}
              className="rounded-md bg-[var(--blue)] px-2.5 py-1 text-white disabled:cursor-not-allowed disabled:opacity-50"
              onClick={handleConfirm}
            >
              Lưu &amp; xác nhận
            </button>
          ) : isDirty ? (
            <button
              type="button"
              disabled={disabled || saving}
              className="rounded-md border border-[var(--blue)] px-2.5 py-1 text-[var(--blue)] disabled:cursor-not-allowed disabled:opacity-50"
              onClick={handleSave}
            >
              Lưu câu
            </button>
          ) : null}
          <button
            type="button"
            disabled={disabled || saving || index === 0}
            className="text-[var(--blue)] disabled:cursor-not-allowed disabled:opacity-40"
            onClick={() => onMove(index, -1)}
          >
            Lên
          </button>
          <button
            type="button"
            disabled={disabled || saving || index === total - 1}
            className="text-[var(--blue)] disabled:cursor-not-allowed disabled:opacity-40"
            onClick={() => onMove(index, 1)}
          >
            Xuống
          </button>
          <button
            type="button"
            disabled={disabled || saving}
            className="text-[var(--red)] disabled:cursor-not-allowed disabled:opacity-40"
            onClick={() => onDelete(question)}
          >
            Xóa câu
          </button>
        </div>
      ) : null}
    </article>
  );
}
