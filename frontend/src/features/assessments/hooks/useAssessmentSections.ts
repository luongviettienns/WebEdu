import type React from 'react';
import {
  createSection,
  deleteSection,
  distributeQuestionPoints,
  reorderSections,
  updateSection,
} from '@/features/assessments/api/assessment-sections.api';
import {
  getAssessment,
  updateQuestion,
  type TeacherAssessmentDto,
  type TeacherAssessmentSectionDto,
  type TeacherQuestionDto,
} from '@/features/assessments/api/assessments.api';
import { withQuestionList, type QuestionDraft } from '@/features/assessments/utils/question-payload';
import { extractErrorMessage } from '@/lib/api-client';

export function useAssessmentSections(params: {
  detail: TeacherAssessmentDto | null;
  setDetail: React.Dispatch<React.SetStateAction<TeacherAssessmentDto | null>>;
  setDrafts?: React.Dispatch<React.SetStateAction<Record<string, QuestionDraft>>>;
  setError: (msg: string) => void;
  setSaved: (msg: string) => void;
  setSaving: (busy: boolean) => void;
  replaceQuestion: (q: TeacherQuestionDto) => void;
}) {
  const { detail, setDetail, setDrafts, setError, setSaved, setSaving, replaceQuestion } = params;

  const runSectionAction = async <T,>(fallback: string, fn: () => Promise<T>): Promise<T | null> => {
    setError('');
    setSaved('');
    setSaving(true);
    try {
      return await fn();
    } catch (err) {
      setError(extractErrorMessage(err, fallback));
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleAddSection = async (title?: string) => {
    if (!detail) return;
    const nextPos = (detail.sections?.length ?? 0) + 1;
    const finalTitle = title?.trim() || `Bài ${nextPos}`;
    await runSectionAction('Không thể thêm bài mới', async () => {
      const created = await createSection(detail.id, { title: finalTitle });
      setDetail((curr) =>
        curr ? { ...curr, sections: [...(curr.sections ?? []), created] } : curr,
      );
      setSaved(`Đã thêm ${created.title}`);
    });
  };

  const handleUpdateSection = async (
    sectionId: string,
    patch: {
      title?: string;
      instructions?: string | null;
      mediaAssetId?: string | null;
      maxListens?: number | null;
    },
  ): Promise<string | null> => {
    if (!detail) return 'Vui lòng lưu nháp đề trước';
    setError('');
    setSaved('');
    setSaving(true);
    try {
      const updated = await updateSection(detail.id, sectionId, patch);
      if (patch.mediaAssetId !== undefined) {
        setDetail(await getAssessment(detail.id));
      } else {
        setDetail((curr) =>
          curr
            ? {
                ...curr,
                sections: (curr.sections ?? []).map((s) => (s.id === updated.id ? updated : s)),
              }
            : curr,
        );
      }
      setSaved('Đã lưu thông tin bài');
      return null;
    } catch (err) {
      return extractErrorMessage(err, 'Không thể cập nhật bài');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSection = async (sectionId: string) => {
    if (!detail) return;
    await runSectionAction('Không thể xóa bài', async () => {
      await deleteSection(detail.id, sectionId);
      setDetail(await getAssessment(detail.id));
      setSaved('Đã xóa bài');
    });
  };

  const handleMoveSection = async (index: number, delta: -1 | 1) => {
    if (!detail) return;
    const sections = detail.sections ?? [];
    const target = index + delta;
    if (target < 0 || target >= sections.length) return;
    const reordered = [...sections];
    const [picked] = reordered.splice(index, 1);
    reordered.splice(target, 0, picked!);
    await runSectionAction('Không thể đổi thứ tự bài', async () => {
      const updated = await reorderSections(
        detail.id,
        reordered.map((s) => s.id),
      );
      setDetail((curr) => (curr ? { ...curr, sections: updated } : curr));
    });
  };

  const handleAssignQuestionSection = async (
    questionId: string,
    sectionId: string | null,
  ) => {
    if (!detail) return;
    await runSectionAction('Không thể chuyển bài cho câu hỏi', async () => {
      const updated = await updateQuestion(detail.id, questionId, { sectionId });
      replaceQuestion(updated);
    });
  };

  const handleDistributePoints = async (
    totalPoints: number,
    sectionId?: string | null,
  ): Promise<string | null> => {
    if (!detail) return 'Vui lòng lưu nháp đề trước';
    setError('');
    setSaved('');
    setSaving(true);
    try {
      const updatedQuestions = await distributeQuestionPoints(detail.id, {
        totalPoints,
        ...(sectionId ? { sectionId } : {}),
      });
      setDetail((curr) => (curr ? withQuestionList(curr, updatedQuestions) : curr));
      if (setDrafts) {
        const byId = new Map(updatedQuestions.map((q) => [q.id, q]));
        setDrafts((curr) => {
          const next = { ...curr };
          for (const [id, draft] of Object.entries(next)) {
            const updated = byId.get(id);
            if (updated) next[id] = { ...draft, points: String(updated.points) };
          }
          return next;
        });
      }
      setSaved(sectionId ? 'Đã chia đều điểm cho bài' : 'Đã chia đều điểm toàn đề');
      return null;
    } catch (err) {
      return extractErrorMessage(err, 'Không thể chia điểm');
    } finally {
      setSaving(false);
    }
  };

  const sections: TeacherAssessmentSectionDto[] = detail?.sections ?? [];

  return {
    sections,
    handleAddSection,
    handleUpdateSection,
    handleDeleteSection,
    handleMoveSection,
    handleAssignQuestionSection,
    handleDistributePoints,
  };
}
