import type React from 'react';
import {
  createSection,
  deleteSection,
  reorderSections,
  updateSection,
} from '@/features/assessments/api/assessment-sections.api';
import {
  updateQuestion,
  type TeacherAssessmentDto,
  type TeacherAssessmentSectionDto,
  type TeacherQuestionDto,
} from '@/features/assessments/api/assessments.api';
import { extractErrorMessage } from '@/lib/api-client';

export function useAssessmentSections(params: {
  detail: TeacherAssessmentDto | null;
  setDetail: React.Dispatch<React.SetStateAction<TeacherAssessmentDto | null>>;
  setError: (msg: string) => void;
  setSaved: (msg: string) => void;
  setSaving: (busy: boolean) => void;
  replaceQuestion: (q: TeacherQuestionDto) => void;
}) {
  const { detail, setDetail, setError, setSaved, setSaving, replaceQuestion } = params;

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
      setDetail((curr) =>
        curr
          ? {
              ...curr,
              sections: (curr.sections ?? []).map((s) => (s.id === updated.id ? updated : s)),
            }
          : curr,
      );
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
      setDetail((curr) => {
        if (!curr) return curr;
        const nextSections = (curr.sections ?? [])
          .filter((s) => s.id !== sectionId)
          .map((s, idx) => ({ ...s, position: idx + 1 }));
        const nextQuestions = (curr.questions ?? []).map((q) =>
          q.sectionId === sectionId ? { ...q, sectionId: null } : q,
        );
        return { ...curr, sections: nextSections, questions: nextQuestions };
      });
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

  const sections: TeacherAssessmentSectionDto[] = detail?.sections ?? [];

  return {
    sections,
    handleAddSection,
    handleUpdateSection,
    handleDeleteSection,
    handleMoveSection,
    handleAssignQuestionSection,
  };
}
