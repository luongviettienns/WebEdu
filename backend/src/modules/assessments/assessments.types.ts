import type { AcademicLevel, AssessmentStatus, AssessmentType, MediaKind, QuestionType } from '@prisma/client';

export const MAX_ASSESSMENT_QUESTIONS = 200;

export interface TeacherAssessmentSectionDto {
  id: string;
  position: number;
  title: string;
  instructions: string | null;
  mediaAssetId: string | null;
  mediaKind: MediaKind | null;
  maxListens: number | null;
}

export interface TeacherQuestionDto {
  id: string;
  sectionId: string | null;
  type: QuestionType;
  position: number;
  prompt: string;
  payload: Record<string, unknown>;
  points: number;
  needsReview: boolean;
}

export interface TeacherAssessmentDto {
  id: string;
  title: string;
  description: string;
  type: AssessmentType;
  level: AcademicLevel;
  levelLabel: string;
  durationMinutes: number | null;
  status: AssessmentStatus;
  isLocked: boolean;
  originalFileName: string | null;
  assignedClassCount: number;
  totalPoints: number;
  questionCount: number;
  createdById: string;
  createdByName: string;
  updatedAt: string;
  sections?: TeacherAssessmentSectionDto[];
  questions?: TeacherQuestionDto[];
}

export interface AssessmentListResult {
  items: TeacherAssessmentDto[];
  total: number;
  page: number;
  limit: number;
}
