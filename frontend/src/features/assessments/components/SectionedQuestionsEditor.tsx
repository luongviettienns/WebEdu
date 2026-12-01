'use client';

import React from 'react';
import type {
  TeacherAssessmentSectionDto,
  TeacherQuestionDto,
} from '@/features/assessments/api/assessments.api';
import { AssessmentQuestionCard } from '@/features/assessments/components/AssessmentQuestionCard';
import { AssessmentSectionBlock } from '@/features/assessments/components/AssessmentSectionBlock';
import type { MediaItem } from '@/features/assessments/components/MediaAttach';
import { NewQuestionComposer } from '@/features/assessments/components/NewQuestionComposer';
import { PointsDistributeBar } from '@/features/assessments/components/PointsDistributeBar';
import { sumQuestionPoints } from '@/features/assessments/utils/points-distribution';
import {
  draftFromQuestion,
  type QuestionDraft,
  type QuestionUpdatePatch,
} from '@/features/assessments/utils/question-payload';

export function SectionedQuestionsEditor({
  assessmentId,
  sections,
  allQuestions,
  visibleQuestions,
  drafts,
  preview,
  disabled,
  saving,
  mediaLibrary,
  hideBottomComposer = false,
  onUploadMedia,
  onAddSection,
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
  assessmentId: string;
  sections: TeacherAssessmentSectionDto[];
  allQuestions: TeacherQuestionDto[];
  visibleQuestions: TeacherQuestionDto[];
  drafts: Record<string, QuestionDraft>;
  preview: boolean;
  disabled: boolean;
  saving: boolean;
  mediaLibrary: MediaItem[];
  hideBottomComposer?: boolean;
  onUploadMedia?: (file: File) => Promise<string>;
  onAddSection: () => void;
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
  const ungrouped =
    sections.length > 0
      ? visibleQuestions.filter((q) => !q.sectionId || !sections.some((s) => s.id === q.sectionId))
      : visibleQuestions;

  return (
    <div className="min-w-0 space-y-4">
      {!preview && !disabled && allQuestions.length > 0 && onDistributePoints ? (
        <PointsDistributeBar
          label="Chia điểm toàn đề"
          scopeLabel="Tổng điểm toàn đề"
          currentTotal={sumQuestionPoints(allQuestions)}
          questionCount={allQuestions.length}
          disabled={saving}
          onDistribute={(total) => onDistributePoints(total)}
        />
      ) : null}
      {sections.map((section, sectionIdx) => {
        const childQuestions = visibleQuestions.filter((q) => q.sectionId === section.id);
        return (
          <AssessmentSectionBlock
            key={section.id}
            section={section}
            sectionIndex={sectionIdx}
            totalSections={sections.length}
            allSections={sections}
            questions={childQuestions}
            allQuestions={allQuestions}
            drafts={drafts}
            preview={preview}
            disabled={disabled}
            saving={saving}
            assessmentId={assessmentId}
            mediaLibrary={mediaLibrary}
            onUploadMedia={onUploadMedia}
            onUpdateSection={onUpdateSection}
            onDeleteSection={onDeleteSection}
            onMoveSection={onMoveSection}
            onAssignQuestionSection={onAssignQuestionSection}
            onDraftChange={onDraftChange}
            onSaveQuestion={onSaveQuestion}
            onConfirmQuestion={onConfirmQuestion}
            onMoveQuestion={onMoveQuestion}
            onDeleteQuestion={onDeleteQuestion}
            onAddQuestion={onAddQuestion}
            onComposerDirtyChange={onComposerDirtyChange}
            onDistributePoints={onDistributePoints}
          />
        );
      })}

      {ungrouped.map((q) => {
        const index = allQuestions.findIndex((item) => item.id === q.id);
        return (
          <div key={q.id} className="space-y-1">
            <AssessmentQuestionCard
              question={q}
              draft={drafts[q.id] ?? draftFromQuestion(q)}
              index={index}
              total={allQuestions.length}
              preview={preview}
              disabled={disabled}
              saving={saving}
              assessmentId={assessmentId}
              mediaLibrary={mediaLibrary}
              onUploadMedia={onUploadMedia}
              onDraftChange={onDraftChange}
              onSave={onSaveQuestion}
              onConfirm={onConfirmQuestion}
              onMove={onMoveQuestion}
              onDelete={onDeleteQuestion}
            />
            {!preview && !disabled && sections.length > 0 ? (
              <div className="flex justify-end">
                <select
                  aria-label={`Chuyển bài cho câu ${index + 1}`}
                  value={q.sectionId ?? ''}
                  disabled={saving}
                  onChange={(e) => onAssignQuestionSection(q.id, e.target.value || null)}
                  className="rounded border border-[var(--line)] bg-white px-2 py-0.5 text-[11px] text-[var(--ink-2)]"
                >
                  <option value="">Ngoài bài</option>
                  {sections.map((s, idx) => (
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

      {!preview && !disabled ? (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            disabled={saving}
            onClick={onAddSection}
            className="rounded-lg border border-[var(--blue)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--blue)] hover:bg-[var(--blue-soft)] disabled:opacity-50"
          >
            + Thêm bài / phần mới
          </button>
        </div>
      ) : null}

      {!preview && !hideBottomComposer && sections.length === 0 ? (
        <NewQuestionComposer
          assessmentId={assessmentId}
          mediaLibrary={mediaLibrary}
          onUploadMedia={onUploadMedia}
          onAdd={onAddQuestion}
          onDirtyChange={onComposerDirtyChange}
          disabled={disabled}
          saving={saving}
        />
      ) : null}
    </div>
  );
}
