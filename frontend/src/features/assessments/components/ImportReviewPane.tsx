'use client';

import React, { useEffect, useState } from 'react';
import { downloadOriginal } from '@/features/assessments/api/assessments.api';
import { OriginalPaperPreview } from '@/features/assessments/components/OriginalPaperPreview';
import { SectionedQuestionsEditor } from '@/features/assessments/components/SectionedQuestionsEditor';
import { ConfirmDialog } from '@/features/common/components/ConfirmDialog';
import { useConfirmAssessmentLeave } from '@/features/assessments/hooks/useConfirmAssessmentLeave';
import { useAssessmentWorkspace } from '@/features/assessments/hooks/useAssessments';
import { useAssessmentSections } from '@/features/assessments/hooks/useAssessmentSections';
import {
  canAutoMatchMediaSlots,
  computeAutoMatchedMediaUpdates,
} from '@/features/assessments/utils/question-payload';

const FIELD =
  'w-full min-w-0 max-w-full rounded-lg border border-[var(--line-2)] bg-white px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--blue)] focus:outline-none disabled:bg-[var(--surface-2)]';

export function ImportReviewPane({
  assessmentId,
  onBack,
  onPublished,
}: {
  assessmentId: string;
  onBack: () => void;
  onPublished: () => void;
}) {
  const ws = useAssessmentWorkspace(assessmentId, 'review');
  const sec = useAssessmentSections({
    detail: ws.detail,
    setDetail: ws.setDetail,
    setDrafts: ws.setDrafts,
    setError: ws.setError,
    setSaved: ws.setSaved,
    setSaving: ws.setSaving,
    replaceQuestion: ws.replaceQuestion,
  });
  const [onlyReview, setOnlyReview] = useState(false);
  const [reviewCursor, setReviewCursor] = useState(0);
  const [autoMatchNotice, setAutoMatchNotice] = useState('');
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [composerDirty, setComposerDirty] = useState(false);
  const [original, setOriginal] = useState<{ url: string; name: string } | null>(null);
  const originalFileName = ws.detail?.originalFileName;

  const needsReviewQuestions = ws.questions.filter((q) => q.needsReview);
  const needsReviewCount = needsReviewQuestions.length;
  const hasUnsavedChanges = composerDirty || Boolean(
    ws.detail &&
      (ws.title !== ws.detail.title ||
        ws.description !== (ws.detail.description ?? '') ||
        ws.durationMinutes !== (ws.detail.durationMinutes ? String(ws.detail.durationMinutes) : '') ||
        Object.keys(ws.drafts).length > 0),
  );

  useConfirmAssessmentLeave(hasUnsavedChanges);

  useEffect(() => {
    if (!originalFileName) return;
    let objectUrl = '';
    const controller = new AbortController();
    void downloadOriginal(assessmentId, controller.signal)
      .then((res) => {
        objectUrl = URL.createObjectURL(res.blob);
        setOriginal({
          url: objectUrl,
          name: res.filename,
        });
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [assessmentId, originalFileName]);

  const canAutoMatchMedia =
    !ws.isLocked &&
    !ws.preview &&
    canAutoMatchMediaSlots(ws.questions, ws.drafts, ws.library);

  const scrollToQuestionCard = (questionId: string) => {
    const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    const jump = () => document.getElementById(`question-card-${questionId}`)?.scrollIntoView({ behavior, block: 'start' });
    if (document.getElementById(`question-card-${questionId}`)) {
      jump();
      return;
    }
    if (onlyReview) {
      setOnlyReview(false);
      window.requestAnimationFrame(jump);
    }
  };

  const scrollToNextNeedsReview = () => {
    if (needsReviewQuestions.length === 0) return;
    const target = needsReviewQuestions[reviewCursor % needsReviewQuestions.length]!;
    setReviewCursor((prev) => prev + 1);
    scrollToQuestionCard(target.id);
  };

  const autoMatchExtraMedia = () => {
    const updates = computeAutoMatchedMediaUpdates(ws.questions, ws.drafts, ws.library);
    for (const item of updates) {
      ws.setQuestionDraft(item.id, item.draft);
    }
    setAutoMatchNotice(
      updates.length > 0
        ? `Đã gợi ý ghép ${updates.length} file vào câu hỏi. Vui lòng nghe/xem lại rồi bấm "Lưu nháp" hoặc "Lưu & xác nhận".`
        : 'Các câu Nghe/Hình đều đã được gắn media hoặc hết file mới chưa dùng.',
    );
  };

  const visibleQuestions = ws.questions.filter((q) => !onlyReview || q.needsReview);
  const saveStateLabel = ws.saving
    ? 'Đang lưu...'
    : hasUnsavedChanges
      ? '● Có thay đổi chưa lưu nháp'
      : ws.saved
        ? '✓ Đã lưu'
        : '';

  return (
    <div className="min-w-0 space-y-4">
      <button type="button" className="text-sm font-semibold text-[var(--blue)]"
        onClick={() => (hasUnsavedChanges ? setConfirmLeave(true) : onBack())}>
        ← Danh sách đề
      </button>
      {ws.detail?.summary ? <p className="text-sm text-[var(--ink-2)]">{ws.detail.summary}</p> : null}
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
      {autoMatchNotice ? (
        <div className="rounded-xl border border-[var(--blue)]/30 bg-[var(--blue-soft)] px-4 py-2.5 text-xs font-medium text-[var(--blue)]">
          {autoMatchNotice}
        </div>
      ) : null}
      <div className="z-20 -mx-1 bg-[var(--paper)] px-1 pb-2 pt-1 lg:sticky lg:top-0">
        <div className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5 shadow-xs">
          {ws.detail && ws.questions.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-2 text-xs font-semibold">
              <div className="flex flex-wrap items-center gap-2">
                {needsReviewCount > 0 ? (
                  <>
                    <span className="text-[var(--amber)]">
                      Còn {needsReviewCount}/{ws.questions.length} câu màu vàng cần kiểm tra trước khi Phát hành
                    </span>
                    <button
                      type="button"
                      onClick={scrollToNextNeedsReview}
                      className="rounded-lg border border-[var(--amber)]/50 bg-[var(--amber-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--amber)] hover:bg-white"
                    >
                      Tới câu cần kiểm tra tiếp theo ↓
                    </button>
                  </>
                ) : (
                  <span className="text-[var(--jade)]">
                    ✓ Tất cả {ws.questions.length} câu hỏi đã khớp — bạn có thể bấm Phát hành đề.
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canAutoMatchMedia ? (
                  <button
                    type="button"
                    onClick={autoMatchExtraMedia}
                    className="rounded-lg border border-[var(--blue)]/40 bg-[var(--blue-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--blue)] hover:bg-white"
                  >
                    Tự gợi ý ghép file Nghe/Ảnh theo thứ tự
                  </button>
                ) : null}
                {saveStateLabel ? (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      hasUnsavedChanges
                        ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                        : 'bg-[var(--jade-soft)] text-[var(--jade)]'
                    }`}
                  >
                    {saveStateLabel}
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <label className="flex items-center gap-2 text-sm text-[var(--ink-2)]">
              <input type="checkbox" checked={onlyReview} onChange={(e) => setOnlyReview(e.target.checked)} />
              Chỉ hiện câu cần kiểm tra
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!ws.detail || ws.isLocked || ws.saving}
                className="rounded-lg border border-[var(--line-2)] bg-white px-3 py-1.5 text-sm font-semibold hover:bg-[var(--hover)] disabled:cursor-not-allowed disabled:opacity-50"
                onClick={() => void ws.saveDraft()}
              >
                Lưu nháp
              </button>
              <button
                type="button"
                className="rounded-lg border border-[var(--line-2)] bg-white px-3 py-1.5 text-sm font-semibold hover:bg-[var(--hover)]"
                onClick={() => ws.setPreview((v) => !v)}
              >
                {ws.preview ? 'Đóng xem trước' : 'Xem trước như HV'}
              </button>
              <button
                type="button"
                disabled={!ws.detail || ws.isLocked || ws.questions.length === 0 || ws.hasNeedsReview || ws.saving}
                onClick={() => void ws.publish(onPublished)}
                className="rounded-lg bg-[var(--red)] px-4 py-1.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                Phát hành
              </button>
            </div>
          </div>
        </div>
      </div>
      {ws.detail ? (
        <div className="grid min-w-0 gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 md:grid-cols-2">
          <input className={FIELD} value={ws.title} disabled={ws.isLocked || ws.saving} onChange={(e) => ws.setTitle(e.target.value)} placeholder="Tên đề" aria-label="Tên đề" />
          <input className={FIELD} value={ws.durationMinutes} disabled={ws.isLocked || ws.saving} onChange={(e) => ws.setDurationMinutes(e.target.value)} placeholder="Thời gian (phút)" aria-label="Thời gian làm bài" />
          <textarea className={`${FIELD} md:col-span-2`} rows={2} value={ws.description} disabled={ws.isLocked || ws.saving} onChange={(e) => ws.setDescription(e.target.value)} placeholder="Mô tả đề (tuỳ chọn)" aria-label="Mô tả đề" />
        </div>
      ) : null}
      <div className="grid min-w-0 gap-5 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-5">
          <OriginalPaperPreview
            title={ws.title || ws.detail?.title || ''}
            originalFileName={ws.detail?.originalFileName}
            original={original}
            questions={ws.questions}
            onSelectQuestion={scrollToQuestionCard}
          />
        </div>
        <div className="min-w-0 space-y-3 lg:col-span-7">
          {ws.detail ? (
            <SectionedQuestionsEditor
              assessmentId={assessmentId}
              sections={sec.sections}
              allQuestions={ws.questions}
              visibleQuestions={visibleQuestions}
              drafts={ws.drafts}
              preview={ws.preview}
              disabled={ws.isLocked || ws.preview}
              saving={ws.saving}
              mediaLibrary={ws.library}
              onUploadMedia={ws.handleUpload}
              onAddSection={() => void sec.handleAddSection()}
              onUpdateSection={sec.handleUpdateSection}
              onDeleteSection={(sid) => void sec.handleDeleteSection(sid)}
              onMoveSection={(idx, delta) => void sec.handleMoveSection(idx, delta)}
              onAssignQuestionSection={(qid, sid) => void sec.handleAssignQuestionSection(qid, sid)}
              onDraftChange={ws.setQuestionDraft}
              onSaveQuestion={(row, patch) => void ws.handlePatchQuestion(row, patch, 'Đã lưu câu hỏi')}
              onConfirmQuestion={(row, patch) => void ws.handlePatchQuestion(row, patch)}
              onMoveQuestion={(idx, delta) => void ws.handleMove(idx, delta)}
              onDeleteQuestion={(row) => void ws.handleDelete(row)}
              onAddQuestion={ws.handleAddQuestion}
              onComposerDirtyChange={setComposerDirty}
              onDistributePoints={sec.handleDistributePoints}
            />
          ) : null}
        </div>
      </div>

      {confirmLeave ? (
        <ConfirmDialog
          title="Rời trang khi chưa lưu?"
          confirmLabel="Rời trang"
          onCancel={() => setConfirmLeave(false)}
          onConfirm={() => { setConfirmLeave(false); onBack(); }}
        >
          Bạn có thay đổi chưa lưu nháp. Nếu quay lại danh sách đề lúc này, các chỉnh sửa chưa lưu sẽ bị mất.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
