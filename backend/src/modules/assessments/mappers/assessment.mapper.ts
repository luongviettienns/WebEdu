import type { MediaKind } from '@prisma/client';
import { getAcademicLevelLabel } from '../../../common/academic/academic-level.util.js';
import type {
  TeacherAssessmentDto,
  TeacherAssessmentSectionDto,
  TeacherQuestionDto,
} from '../assessments.types.js';

type SectionRow = {
  id: string;
  position: number;
  title: string;
  instructions: string | null;
  mediaAssetId: string | null;
  maxListens: number | null;
  mediaAsset?: { kind: MediaKind } | null;
};

type QuestionRow = {
  id: string;
  sectionId?: string | null;
  type: TeacherQuestionDto['type'];
  position: number;
  prompt: string;
  payload: unknown;
  points: number;
  needsReview: boolean;
};

type AssessmentRow = {
  id: string;
  title: string;
  description?: string | null;
  type: TeacherAssessmentDto['type'];
  level: TeacherAssessmentDto['level'];
  durationMinutes: number | null;
  status: TeacherAssessmentDto['status'];
  isLocked: boolean;
  originalFileName?: string | null;
  createdById: string;
  updatedAt: Date;
  createdBy?: { fullName: string } | null;
  _count?: { classAssignments: number };
  sections?: SectionRow[];
  questions?: QuestionRow[];
};

export function toTeacherSectionDto(s: SectionRow): TeacherAssessmentSectionDto {
  return {
    id: s.id,
    position: s.position,
    title: s.title,
    instructions: s.instructions ?? null,
    mediaAssetId: s.mediaAssetId ?? null,
    mediaKind: s.mediaAsset?.kind ?? null,
    maxListens: s.maxListens ?? null,
  };
}

export function toTeacherQuestionDto(q: QuestionRow): TeacherQuestionDto {
  return {
    id: q.id,
    sectionId: q.sectionId ?? null,
    type: q.type,
    position: q.position,
    prompt: q.prompt,
    payload: (q.payload ?? {}) as Record<string, unknown>,
    points: q.points,
    needsReview: q.needsReview,
  };
}

export function toTeacherAssessmentDto(a: AssessmentRow): TeacherAssessmentDto {
  const sections = a.sections?.map(toTeacherSectionDto);
  const questions = a.questions?.map(toTeacherQuestionDto) ?? [];
  return {
    id: a.id,
    title: a.title,
    description: a.description ?? '',
    type: a.type,
    level: a.level,
    levelLabel: getAcademicLevelLabel(a.level),
    durationMinutes: a.durationMinutes,
    status: a.status,
    isLocked: a.isLocked,
    originalFileName: a.originalFileName ?? null,
    assignedClassCount: a._count?.classAssignments ?? 0,
    totalPoints: questions.reduce((sum, q) => sum + q.points, 0),
    questionCount: questions.length,
    createdById: a.createdById,
    createdByName: a.createdBy?.fullName ?? '',
    updatedAt: a.updatedAt.toISOString(),
    ...(sections ? { sections } : {}),
    questions,
  };
}
