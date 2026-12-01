'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  QUESTION_TYPE_LABELS,
  type QuestionType,
} from '@/features/assessments/api/assessments.api';
import { emptyPayload } from '@/features/assessments/utils/question-payload';
import type { MediaItem } from '@/features/assessments/components/MediaAttach';
import { QuestionTypeFields } from '@/features/assessments/components/QuestionTypeFields';

const FIELD =
  'min-w-0 max-w-full rounded-lg border border-[var(--line-2)] bg-white px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--blue)] focus:outline-none disabled:bg-[var(--surface-2)]';

const TEXT_TYPES: QuestionType[] = [
  'SINGLE_CHOICE',
  'MULTIPLE_CHOICE',
  'FILL_BLANK',
  'ORDERING',
  'ESSAY',
];
const MEDIA_TYPES: QuestionType[] = ['LISTENING', 'IMAGE_BASED'];

const PROMPT_HINT: Record<QuestionType, string> = {
  SINGLE_CHOICE: 'Ví dụ: 你好吗？',
  MULTIPLE_CHOICE: 'Ví dụ: 玛丽会说哪些语言？',
  FILL_BLANK: 'Dùng ____ cho chỗ trống. Ví dụ: 老师，____！',
  ORDERING: 'Ví dụ: Sắp xếp thành câu',
  ESSAY: 'Ví dụ: Dịch sang tiếng Trung: ...',
  LISTENING: 'Câu hỏi phần nghe',
  IMAGE_BASED: 'Câu hỏi kèm hình',
};

const CHIP =
  'rounded-lg border px-2.5 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50';

export function NewQuestionComposer({
  assessmentId,
  sectionId,
  mediaLibrary,
  hasSectionAudio = false,
  onUploadMedia,
  onAdd,
  onDirtyChange,
  disabled = false,
  saving = false,
}: {
  assessmentId: string;
  sectionId?: string | null;
  mediaLibrary: MediaItem[];
  hasSectionAudio?: boolean;
  onUploadMedia?: (file: File) => Promise<string>;
  onAdd: (input: {
    type: QuestionType;
    prompt: string;
    payload: Record<string, unknown>;
    points: number;
    sectionId?: string | null;
  }) => Promise<string | null>;
  onDirtyChange: (dirty: boolean) => void;
  disabled?: boolean;
  saving?: boolean;
}) {
  const [qType, setQType] = useState<QuestionType>('SINGLE_CHOICE');
  const [prompt, setPrompt] = useState('');
  const [points, setPoints] = useState('1');
  const [payload, setPayload] = useState<Record<string, unknown>>(() => emptyPayload('SINGLE_CHOICE'));
  const [promptError, setPromptError] = useState<string | null>(null);
  const [pointsError, setPointsError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const promptRef = useRef<HTMLTextAreaElement | null>(null);
  const pointsRef = useRef<HTMLInputElement | null>(null);

  const locked = disabled || saving;
  const dirty = Boolean(prompt.trim() || points !== '1' || JSON.stringify(payload) !== JSON.stringify(emptyPayload(qType)));
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);

  const handleAdd = async () => {
    setPromptError(null);
    setPointsError(null);
    setSubmitError(null);

    const trimmedPrompt = prompt.trim();
    if (!trimmedPrompt) {
      setPromptError('Nội dung câu hỏi không được để trống');
      promptRef.current?.focus();
      promptRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const parsedPoints = Number(points);
    if (
      !Number.isFinite(parsedPoints) ||
      parsedPoints < 0.25 ||
      parsedPoints > 1000 ||
      Math.abs(parsedPoints * 4 - Math.round(parsedPoints * 4)) >= 1e-6
    ) {
      setPointsError('Điểm câu hỏi phải từ 0.25 đến 1000 và chia hết cho 0.25');
      pointsRef.current?.focus();
      pointsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const errMsg = await onAdd({
      type: qType,
      prompt: trimmedPrompt,
      payload,
      points: parsedPoints,
      ...(sectionId !== undefined ? { sectionId } : {}),
    });
    if (errMsg === null) {
      setPrompt('');
      setPoints('1');
      setPayload(emptyPayload(qType));
    } else {
      setSubmitError(errMsg);
    }
  };

  const pickType = (next: QuestionType) => {
    setQType(next);
    setPayload(emptyPayload(next));
    setSubmitError(null);
  };

  const renderChips = (types: QuestionType[]) =>
    types.map((t) => (
      <button
        key={t}
        type="button"
        role="radio"
        aria-checked={qType === t}
        disabled={locked}
        onClick={() => pickType(t)}
        className={`${CHIP} ${
          qType === t
            ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--blue)]'
            : 'border-[var(--line)] bg-white text-[var(--ink)] hover:bg-[var(--hover)]'
        }`}
      >
        {QUESTION_TYPE_LABELS[t]}
      </button>
    ));

  return (
    <section aria-label="Thêm câu hỏi mới" className="min-w-0 space-y-2.5 border-t border-[var(--line)] pt-3">
      <div role="radiogroup" aria-label="Dạng câu" className="space-y-1.5">
        <div className="flex flex-wrap gap-1.5">{renderChips(TEXT_TYPES)}</div>
        <div className="flex flex-wrap gap-1.5">{renderChips(MEDIA_TYPES)}</div>
      </div>
      <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--ink-2)]">
        <span>Điểm</span>
        <input
          ref={pointsRef}
          type="number"
          min="0.25"
          step="0.25"
          className={`${FIELD} w-24 ${pointsError ? 'border-[var(--red)] focus:border-[var(--red)]' : ''}`}
          value={points}
          onChange={(e) => {
            setPointsError(null);
            setSubmitError(null);
            setPoints(e.target.value);
          }}
          aria-label="Điểm"
          aria-invalid={Boolean(pointsError)}
          disabled={locked}
        />
      </label>
      {pointsError ? (
        <p role="alert" className="text-xs font-medium text-[var(--red-ink)]">
          {pointsError}
        </p>
      ) : null}
      <div className="space-y-1">
        <textarea
          ref={promptRef}
          className={`${FIELD} w-full ${promptError ? 'border-[var(--red)] focus:border-[var(--red)]' : ''}`}
          rows={2}
          value={prompt}
          onChange={(e) => {
            setPromptError(null);
            setSubmitError(null);
            setPrompt(e.target.value);
          }}
          placeholder={PROMPT_HINT[qType]}
          aria-label="Nội dung câu hỏi"
          aria-invalid={Boolean(promptError)}
          disabled={locked}
        />
        {promptError ? (
          <p role="alert" className="text-xs font-medium text-[var(--red-ink)]">
            {promptError}
          </p>
        ) : null}
      </div>
      <QuestionTypeFields
        type={qType}
        payload={payload}
        onChange={(next) => {
          setSubmitError(null);
          setPayload(next);
        }}
        disabled={locked}
        onUploadMedia={onUploadMedia}
        assessmentId={assessmentId}
        mediaLibrary={mediaLibrary}
        hasSectionAudio={hasSectionAudio}
      />
      {submitError ? (
        <div
          role="alert"
          className="rounded-lg border border-[var(--red)]/30 bg-[var(--red-soft)] px-3 py-2 text-xs font-medium text-[var(--red-ink)]"
        >
          {submitError}
        </div>
      ) : null}
      <button
        type="button"
        disabled={locked}
        onClick={() => void handleAdd()}
        className="rounded-lg bg-[var(--red)] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        Thêm câu
      </button>
    </section>
  );
}
