'use client';

import React, { useState } from 'react';
import type {
  TeacherAssessmentSectionDto,
  TeacherQuestionDto,
} from '@/features/assessments/api/assessments.api';
import { AssessmentQuestionCard } from '@/features/assessments/components/AssessmentQuestionCard';
import { AssessmentSectionMetaForm } from '@/features/assessments/components/AssessmentSectionMetaForm';
import { MediaAudioPlayer, MediaThumb, type MediaItem } from '@/features/assessments/components/MediaAttach';
import { NewQuestionComposer } from '@/features/assessments/components/NewQuestionComposer';
import { PointsDistributeBar } from '@/features/assessments/components/PointsDistributeBar';
import { sumQuestionPoints } from '@/features/assessments/utils/points-distribution';
import {
  draftFromQuestion,
  type QuestionDraft,
  type QuestionUpdatePatch,
} from '@/features/assessments/utils/question-payload';

export function AssessmentSectionBlock({
  section,
  sectionIndex,
  totalSections,
  allSections,
  questions,
  allQuestions,
  drafts,
  preview,
  disabled,
  saving,
  assessmentId,
  mediaLibrary,
  onUploadMedia,
  onUpdateSection,
  onDeleteSection,
  onMoveSection,
  onAssignQuestionSection,
  onDraftChange,
  onSaveQuestion,
  onConfirmQuestion,
  onMoveQuestion,
  onDeleteQuestion,
  onAddQuestion,
  onComposerDirtyChange,
  onDistributePoints,
}: {
  section: TeacherAssessmentSectionDto;
  sectionIndex: number;
  totalSections: number;
  allSections: TeacherAssessmentSectionDto[];
  questions: TeacherQuestionDto[];
  allQuestions: TeacherQuestionDto[];
  drafts: Record<string, QuestionDraft>;
  preview: boolean;
  disabled: boolean;
  saving: boolean;
  assessmentId: string;
  mediaLibrary: MediaItem[];
  onUploadMedia?: (file: File) => Promise<string>;
  onUpdateSection: (
    sectionId: string,
    patch: { title?: string; instructions?: string | null; mediaAssetId?: string | null; maxListens?: number | null },
  ) => Promise<string | null>;
  onDeleteSection: (sectionId: string) => void;
  onMoveSection: (index: number, delta: -1 | 1) => void;
  onAssignQuestionSection: (questionId: string, sectionId: string | null) => void;
  onDraftChange: (questionId: string, next: QuestionDraft) => void;
  onSaveQuestion: (q: TeacherQuestionDto, patch: QuestionUpdatePatch) => void;
  onConfirmQuestion: (q: TeacherQuestionDto, patch: QuestionUpdatePatch) => void;
  onMoveQuestion: (index: number, delta: -1 | 1) => void;
  onDeleteQuestion: (q: TeacherQuestionDto) => void;
  onAddQuestion: (input: {
    type: TeacherQuestionDto['type'];
    prompt: string;
    payload: Record<string, unknown>;
    points: number;
    sectionId?: string | null;
  }) => Promise<string | null>;
  onComposerDirtyChange: (dirty: boolean) => void;
  onDistributePoints?: (totalPoints: number, sectionId?: string | null) => Promise<string | null>;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [composerOpen, setComposerOpen] = useState(() => questions.length === 0);
  const sectionAllQuestions = allQuestions.filter((q) => q.sectionId === section.id);
  const isFilteredSubset = questions.length !== sectionAllQuestions.length;
  const hasSectionAudio = section.mediaKind === 'AUDIO' && Boolean(section.mediaAssetId);
  const sectionTotalPoints = sumQuestionPoints(sectionAllQuestions);

  return (
    <section
      data-section-block={section.id}
      className="min-w-0 space-y-3 rounded-xl border border-[var(--line-2)] bg-white p-4 shadow-2xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="num rounded bg-[var(--surface-2)] px-2 py-0.5 text-xs font-bold text-[var(--ink)]">
            Bài {sectionIndex + 1}
          </span>
          {preview ? (
            <h3 className="text-sm font-bold text-[var(--ink)]">{section.title}</h3>
          ) : (
            <span className="num text-xs text-[var(--ink-2)]">
              {sectionAllQuestions.length} câu hỏi · {sectionTotalPoints}đ
            </span>
          )}
        </div>
        {!preview && !disabled ? (
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <button
              type="button"
              disabled={saving || sectionIndex === 0}
              onClick={() => onMoveSection(sectionIndex, -1)}
              className="text-[var(--blue)] disabled:opacity-40"
            >
              Bài lên
            </button>
            <button
              type="button"
              disabled={saving || sectionIndex >= totalSections - 1}
              onClick={() => onMoveSection(sectionIndex, 1)}
              className="text-[var(--blue)] disabled:opacity-40"
            >
              Bài xuống
            </button>
            {confirmDelete ? (
              <span className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => onDeleteSection(section.id)}
                  className="text-[var(--red)] underline"
                >
                  Xác nhận xóa
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="text-[var(--ink-2)]"
                >
                  Hủy
                </button>
              </span>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmDelete(true)}
                className="text-[var(--red)]"
              >
                Xóa bài
              </button>
            )}
          </div>
        ) : null}
      </div>

      {preview ? (
        <div className="space-y-2">
          {section.instructions ? (
            <p className="whitespace-pre-line text-sm text-[var(--ink-2)]">{section.instructions}</p>
          ) : null}
          {section.mediaAssetId && section.mediaKind === 'AUDIO' ? (
            <MediaAudioPlayer assessmentId={assessmentId} mediaId={section.mediaAssetId} />
          ) : null}
          {section.mediaAssetId && section.mediaKind === 'IMAGE' ? (
            <MediaThumb assessmentId={assessmentId} mediaId={section.mediaAssetId} />
          ) : null}
        </div>
      ) : (
        <AssessmentSectionMetaForm
          section={section}
          sectionIndex={sectionIndex}
          disabled={disabled}
          saving={saving}
          assessmentId={assessmentId}
          mediaLibrary={mediaLibrary}
          onUploadMedia={onUploadMedia}
          onUpdateSection={onUpdateSection}
        />
      )}

      {!preview && !disabled && !isFilteredSubset && sectionAllQuestions.length > 0 && onDistributePoints ? (
        <PointsDistributeBar
          compact
          label={`Điểm Bài ${sectionIndex + 1}`}
          scopeLabel={`Tổng điểm bài ${sectionIndex + 1}`}
          currentTotal={sectionTotalPoints}
          questionCount={sectionAllQuestions.length}
          disabled={saving}
          onDistribute={(total) => onDistributePoints(total, section.id)}
        />
      ) : null}

      <div className="space-y-3">
        {questions.map((q) => {
          const globalIndex = allQuestions.findIndex((item) => item.id === q.id);
          return (
            <div key={q.id} className="space-y-1">
              <AssessmentQuestionCard
                question={q}
                draft={drafts[q.id] ?? draftFromQuestion(q)}
                index={globalIndex}
                total={allQuestions.length}
                preview={preview}
                disabled={disabled}
                saving={saving}
                assessmentId={assessmentId}
                mediaLibrary={mediaLibrary}
                hasSectionAudio={hasSectionAudio}
                onUploadMedia={onUploadMedia}
                onDraftChange={onDraftChange}
                onSave={onSaveQuestion}
                onConfirm={onConfirmQuestion}
                onMove={onMoveQuestion}
                onDelete={onDeleteQuestion}
              />
              {!preview && !disabled && allSections.length > 0 ? (
                <div className="flex justify-end">
                  <select
                    aria-label={`Chuyển bài cho câu ${globalIndex + 1}`}
                    value={q.sectionId ?? ''}
                    disabled={saving}
                    onChange={(e) => onAssignQuestionSection(q.id, e.target.value || null)}
                    className="rounded border border-[var(--line)] bg-white px-2 py-0.5 text-[11px] text-[var(--ink-2)]"
                  >
                    <option value="">Ngoài bài</option>
                    {allSections.map((s, idx) => (
                      <option key={s.id} value={s.id}>
                        Bài {idx + 1}: {s.title}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {!preview && !disabled ? (
        <div>
          <button
            type="button"
            onClick={() => setComposerOpen((v) => !v)}
            className="text-xs font-semibold text-[var(--blue)] hover:underline"
          >
            {composerOpen ? '− Ẩn khung thêm câu' : '+ Thêm câu vào bài này'}
          </button>
          {composerOpen ? (
            <div className="mt-2">
              <NewQuestionComposer
                assessmentId={assessmentId}
                sectionId={section.id}
                mediaLibrary={mediaLibrary}
                hasSectionAudio={hasSectionAudio}
                onUploadMedia={onUploadMedia}
                onAdd={onAddQuestion}
                onDirtyChange={onComposerDirtyChange}
                disabled={disabled}
                saving={saving}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
