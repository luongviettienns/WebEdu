'use client';

import React from 'react';
import type { QuestionType } from '@/features/assessments/api/assessments.api';
import { ChoiceOptionsBlock } from '@/features/assessments/components/ChoiceOptionsBlock';
import { LinesTextarea } from '@/features/assessments/components/LinesTextarea';
import { MediaAttach, type MediaItem } from '@/features/assessments/components/MediaAttach';
import { QuestionImageBasedFields } from '@/features/assessments/components/QuestionImageBasedFields';
import { QuestionListeningFields } from '@/features/assessments/components/QuestionListeningFields';
import { QuestionPreviewFields } from '@/features/assessments/components/QuestionPreviewFields';
import {
  asStrings,
  withOptionalPositiveInt,
} from '@/features/assessments/utils/question-payload';

const FIELD =
  'w-full min-w-0 rounded-lg border border-[var(--line-2)] bg-white px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--blue)] focus:outline-none';

export function QuestionTypeFields({
  type,
  payload,
  onChange,
  hideAnswer = false,
  disabled = false,
  groupId = 'new',
  onUploadMedia,
  assessmentId,
  mediaLibrary = [],
  hasSectionAudio = false,
}: {
  type: QuestionType;
  payload: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  hideAnswer?: boolean;
  disabled?: boolean;
  groupId?: string;
  onUploadMedia?: (file: File) => Promise<string>;
  assessmentId?: string;
  mediaLibrary?: MediaItem[];
  hasSectionAudio?: boolean;
}) {
  if (hideAnswer) {
    return (
      <QuestionPreviewFields
        type={type}
        payload={payload}
        groupId={groupId}
        assessmentId={assessmentId}
        hasSectionAudio={hasSectionAudio}
      />
    );
  }

  const explanation = (
    <textarea
      className={FIELD}
      rows={2}
      value={String(payload.explanation ?? '')}
      readOnly={disabled}
      onChange={(e) => onChange({ ...payload, explanation: e.target.value })}
      placeholder="Giải thích (tuỳ chọn)"
      aria-label="Giải thích"
    />
  );

  if (type === 'SINGLE_CHOICE' || type === 'MULTIPLE_CHOICE') {
    return (
      <div className="min-w-0 space-y-2">
        <ChoiceOptionsBlock
          payload={payload}
          onChange={onChange}
          disabled={disabled}
          groupId={groupId}
          multiple={type === 'MULTIPLE_CHOICE'}
        />
        {explanation}
      </div>
    );
  }

  if (type === 'FILL_BLANK') {
    const answers = asStrings(payload, 'acceptedAnswers');
    return (
      <div className="min-w-0 space-y-2">
        <p className="text-xs text-[var(--ink-2)]">
          Mỗi dòng 1 đáp án đúng, hoặc ngăn cách bằng dấu | (ví dụ: 您好 | 你好)
        </p>
        <LinesTextarea
          key="acceptedAnswers"
          className={FIELD}
          rows={3}
          values={answers}
          delim="|"
          readOnly={disabled}
          onValuesChange={(acceptedAnswers) => onChange({ ...payload, acceptedAnswers })}
          placeholder="Mỗi dòng một đáp án chấp nhận"
          aria-label="Đáp án chấp nhận"
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={Boolean(payload.pinyinSensitive)}
            disabled={disabled}
            onChange={(e) => onChange({ ...payload, pinyinSensitive: e.target.checked })}
          />
          Phân biệt pinyin
        </label>
        {explanation}
      </div>
    );
  }

  if (type === 'ORDERING') {
    const tokens = asStrings(payload, 'tokens');
    return (
      <div className="min-w-0 space-y-2">
        <p className="text-xs text-[var(--ink-2)]">
          Mỗi dòng 1 từ/cụm từ, hoặc ngăn cách bằng dấu / (ví dụ: 我 / 姓 / 王)
        </p>
        <LinesTextarea
          key="tokens"
          className={FIELD}
          rows={3}
          values={tokens}
          delim="/"
          onValuesChange={(nextTokens) => onChange({ ...payload, tokens: nextTokens })}
          placeholder="Mỗi dòng một mảnh từ"
          aria-label="Mảnh từ"
          readOnly={disabled}
        />
        <input
          className={FIELD}
          value={String(payload.correctSentence ?? '')}
          readOnly={disabled}
          onChange={(e) => onChange({ ...payload, correctSentence: e.target.value })}
          placeholder="Câu đúng sau khi sắp xếp"
          aria-label="Câu đúng"
        />
        {explanation}
      </div>
    );
  }

  if (type === 'ESSAY') {
    const essayMediaId = String(payload.mediaId ?? '').trim();
    return (
      <div className="min-w-0 space-y-2">
        <div className="space-y-2 rounded-lg border border-[var(--line)] bg-white/80 p-3">
          <span className="block text-xs font-semibold text-[var(--ink)]">
            File nghe đính kèm (tuỳ chọn)
          </span>
          <MediaAttach
            kind="AUDIO"
            value={String(payload.mediaId ?? '')}
            library={mediaLibrary}
            assessmentId={assessmentId}
            onChange={(id) => {
              if (disabled) return;
              if (id.trim()) {
                onChange({ ...payload, mediaId: id });
              } else {
                const next = { ...payload };
                delete next.mediaId;
                delete next.maxListens;
                onChange(next);
              }
            }}
            onUpload={disabled ? undefined : onUploadMedia}
          />
          {essayMediaId ? (
            <input
              type="number"
              min={1}
              max={20}
              className={FIELD}
              value={String(payload.maxListens ?? '')}
              readOnly={disabled}
              onChange={(e) => onChange(withOptionalPositiveInt(payload, 'maxListens', e.target.value))}
              placeholder="Số lần nghe tối đa (tuỳ chọn)"
              aria-label="Số lần nghe tối đa"
            />
          ) : null}
        </div>
        <textarea
          className={FIELD}
          rows={2}
          value={String(payload.sampleAnswer ?? '')}
          readOnly={disabled}
          onChange={(e) => onChange({ ...payload, sampleAnswer: e.target.value })}
          placeholder="Đáp án mẫu"
          aria-label="Đáp án mẫu"
        />
        <textarea
          className={FIELD}
          rows={2}
          value={String(payload.rubric ?? '')}
          readOnly={disabled}
          onChange={(e) => onChange({ ...payload, rubric: e.target.value })}
          placeholder="Tiêu chí chấm (tuỳ chọn)"
          aria-label="Rubric"
        />
        <input
          type="number"
          min={1}
          max={50000}
          className={FIELD}
          value={String(payload.maxLength ?? '')}
          readOnly={disabled}
          onChange={(e) => onChange(withOptionalPositiveInt(payload, 'maxLength', e.target.value))}
          placeholder="Số ký tự tối đa"
          aria-label="Số ký tự tối đa"
        />
        {explanation}
      </div>
    );
  }

  if (type === 'LISTENING') {
    return (
      <QuestionListeningFields
        payload={payload}
        onChange={onChange}
        disabled={disabled}
        groupId={groupId}
        onUploadMedia={onUploadMedia}
        assessmentId={assessmentId}
        mediaLibrary={mediaLibrary}
        hasSectionAudio={hasSectionAudio}
        explanation={explanation}
      />
    );
  }

  return (
    <QuestionImageBasedFields
      payload={payload}
      onChange={onChange}
      hideAnswer={false}
      disabled={disabled}
      groupId={groupId}
      onUploadMedia={onUploadMedia}
      assessmentId={assessmentId}
      mediaLibrary={mediaLibrary}
    />
  );
}
