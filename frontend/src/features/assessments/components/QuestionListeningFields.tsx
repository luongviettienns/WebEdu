'use client';

import React from 'react';
import { ChoiceOptionsBlock } from '@/features/assessments/components/ChoiceOptionsBlock';
import { LinesTextarea } from '@/features/assessments/components/LinesTextarea';
import { MediaAttach, type MediaItem } from '@/features/assessments/components/MediaAttach';
import {
  asOptions,
  asStrings,
  setMultipleChoiceMode,
  withOptionalPositiveInt,
} from '@/features/assessments/utils/question-payload';

const FIELD =
  'w-full min-w-0 rounded-lg border border-[var(--line-2)] bg-white px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--blue)] focus:outline-none';

export function QuestionListeningFields({
  payload,
  onChange,
  disabled = false,
  groupId = 'new',
  onUploadMedia,
  assessmentId,
  mediaLibrary = [],
  hasSectionAudio = false,
  explanation,
}: {
  payload: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  disabled?: boolean;
  groupId?: string;
  onUploadMedia?: (file: File) => Promise<string>;
  assessmentId?: string;
  mediaLibrary?: MediaItem[];
  hasSectionAudio?: boolean;
  explanation: React.ReactNode;
}) {
  const options = asOptions(payload);
  const multiple = Boolean(payload.multiple);
  const ownMediaId = String(payload.mediaId ?? '').trim();
  const acceptedAnswers = asStrings(payload, 'acceptedAnswers');

  const switchToChoiceMode = () => {
    const next: Record<string, unknown> = {
      ...payload,
      options: [
        { id: 'a', text: '' },
        { id: 'b', text: '' },
      ],
      correctOptionIds: [],
    };
    delete next.acceptedAnswers;
    delete next.pinyinSensitive;
    delete next.caseSensitive;
    onChange(next);
  };

  const switchToDictationMode = () => {
    const next: Record<string, unknown> = { ...payload };
    delete next.options;
    delete next.correctOptionIds;
    delete next.multiple;
    onChange(next);
  };

  return (
    <div className="min-w-0 space-y-2.5">
      {hasSectionAudio && !ownMediaId ? (
        <p className="rounded-lg border border-[var(--blue)]/25 bg-[var(--blue-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--blue)]">
          Câu này đang dùng file nghe chung của bài (có thể gắn file riêng nếu muốn ghi đè).
        </p>
      ) : (
        <p className="text-xs text-[var(--ink-2)]">Gắn file nghe tại đây. Không ghi tên file trong Word.</p>
      )}
      <MediaAttach
        kind="AUDIO"
        value={String(payload.mediaId ?? '')}
        library={mediaLibrary}
        assessmentId={assessmentId}
        onChange={(id) => {
          if (!disabled) onChange({ ...payload, mediaId: id });
        }}
        onUpload={disabled ? undefined : onUploadMedia}
      />
      <input
        type="number"
        min={1}
        max={20}
        className={FIELD}
        value={String(payload.maxListens ?? '')}
        readOnly={disabled}
        onChange={(e) => onChange(withOptionalPositiveInt(payload, 'maxListens', e.target.value))}
        placeholder="Số lần nghe tối đa"
        aria-label="Số lần nghe tối đa"
      />
      {options.length > 0 ? (
        <div className="space-y-2 rounded-lg border border-[var(--line)] bg-white/80 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs font-medium text-[var(--ink-2)]">
              <input
                type="checkbox"
                checked={multiple}
                disabled={disabled}
                onChange={(e) => onChange(setMultipleChoiceMode(payload, e.target.checked))}
              />
              Cho phép chọn nhiều đáp án
            </label>
            {!disabled ? (
              <button
                type="button"
                onClick={switchToDictationMode}
                className="text-xs font-semibold text-[var(--ink-3)] hover:text-[var(--red)]"
              >
                Bỏ phương án trắc nghiệm
              </button>
            ) : null}
          </div>
          <ChoiceOptionsBlock
            payload={payload}
            onChange={onChange}
            disabled={disabled}
            groupId={groupId}
            multiple={multiple}
          />
        </div>
      ) : (
        <div className="space-y-2 rounded-lg border border-[var(--line)] bg-white/80 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--ink)]">
              Đáp án chấp nhận (nghe &amp; nhập từ / câu)
            </span>
            {!disabled ? (
              <button
                type="button"
                className="text-xs font-semibold text-[var(--blue)]"
                onClick={switchToChoiceMode}
              >
                + Thêm phương án trắc nghiệm (chuyển sang trắc nghiệm)
              </button>
            ) : null}
          </div>
          <p className="text-xs text-[var(--ink-2)]">
            Nhập đáp án đúng (mỗi dòng 1 đáp án hoặc cách nhau bằng dấu |) để chấm tự động; để trống nếu giáo viên chấm thủ công.
          </p>
          <LinesTextarea
            key="listeningAcceptedAnswers"
            className={FIELD}
            rows={2}
            values={acceptedAnswers}
            delim="|"
            readOnly={disabled}
            onValuesChange={(nextAnswers) => onChange({ ...payload, acceptedAnswers: nextAnswers })}
            placeholder="Ví dụ: 你好 | 您好 (hoặc để trống để chấm tay)"
            aria-label="Đáp án chấp nhận phần nghe"
          />
          <label className="flex items-center gap-2 text-sm text-[var(--ink-2)]">
            <input
              type="checkbox"
              checked={Boolean(payload.pinyinSensitive)}
              disabled={disabled}
              onChange={(e) => onChange({ ...payload, pinyinSensitive: e.target.checked })}
            />
            Phân biệt pinyin
          </label>
        </div>
      )}
      {explanation}
    </div>
  );
}
