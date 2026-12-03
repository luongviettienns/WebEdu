import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { AssessmentType, MediaKind, Prisma, QuestionType } from '@prisma/client';
import type {
  StudentAnswerPayload,
  StudentExamSectionDto,
  StudentExamSessionDto,
} from '../assignments.types.js';
import type { AutosaveAnswerItemDto } from '../dto/assignments.dto.js';
import {
  countNonEmptyAnswers,
  getDisplayStatusLabel,
  toStudentAssignmentListItemDto,
  type StudentAssignmentRowInput,
  type StudentSubmissionRowInput,
} from '../mappers/assignment.mapper.js';
import type { SubmissionAnswerPolicy } from '../policies/submission-answer.policy.js';
import { evaluateQuestionAnswer } from '../../grading/policies/auto-grading.policy.js';

export const SUBMIT_GRACE_MS = 60_000;

export function isExpired(
  now: Date,
  effectiveDueAt: Date,
  remainingSeconds: number | null,
  graceMs = SUBMIT_GRACE_MS,
): boolean {
  return (
    now.getTime() > effectiveDueAt.getTime() + graceMs ||
    (remainingSeconds !== null && remainingSeconds <= 0)
  );
}

export interface SectionRecord {
  id: string;
  position: number;
  title: string;
  instructions: string | null;
  mediaAssetId: string | null;
  maxListens: number | null;
  mediaAsset?: { kind: MediaKind } | null;
}

export interface QuestionRecord {
  id: string;
  sectionId?: string | null;
  position: number;
  type: QuestionType;
  prompt: string;
  points: number;
  payload: unknown;
}

export interface AssignmentSessionRow extends Omit<StudentAssignmentRowInput, 'assessment'> {
  assessment: {
    title: string;
    type: AssessmentType;
    sections?: SectionRecord[];
    questions: QuestionRecord[];
  };
}

export interface SectionAudioAnchorSource {
  id: string;
  mediaAssetId: string | null;
  maxListens: number | null;
  mediaAsset?: { kind: MediaKind } | null;
  questions?: ReadonlyArray<{ id: string }>;
}

export interface AssignmentAutosaveSummaryRow extends Omit<StudentAssignmentRowInput, 'assessment'> {
  assessment: {
    title: string;
    type: AssessmentType;
    sections?: SectionAudioAnchorSource[];
    questions: Array<{ id: string; points: number }>;
  };
}

export function buildSectionAudioAnchorMaxMap(
  sections: ReadonlyArray<SectionAudioAnchorSource> = [],
  questions: ReadonlyArray<{ id: string; sectionId?: string | null }> = [],
): Map<string, number | null> {
  const map = new Map<string, number | null>();
  for (const s of sections) {
    if (!s.mediaAssetId || s.mediaAsset?.kind !== MediaKind.AUDIO) continue;
    const anchorId = s.questions?.[0]?.id ?? questions.find((q) => q.sectionId === s.id)?.id;
    if (anchorId) map.set(anchorId, s.maxListens ?? null);
  }
  return map;
}

export interface SubmissionAnswerRow {
  questionId: string;
  answerPayload: unknown;
  audioPlayCount: number;
  lastAudioPlayAt?: Date | null;
  updatedAt: Date;
}

export interface SubmissionWithAnswersRow extends StudentSubmissionRowInput {
  studentId?: string;
  revision: number;
  timerAccountedAt: Date | null;
  timerLeaseUntil: Date | null;
  timerClientId: string | null;
  startedAt: Date;
  lastSyncedAt: Date;
  answers: SubmissionAnswerRow[];
}

export function isPrismaUniqueError(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    return err.code === 'P2002';
  }
  return typeof err === 'object' && err !== null && 'code' in err && err.code === 'P2002';
}

export async function validateAndUpsertAnswers(
  tx: Prisma.TransactionClient,
  answerPolicy: SubmissionAnswerPolicy,
  submissionId: string,
  questions: ReadonlyArray<QuestionRecord>,
  existingAnswers: ReadonlyArray<{ questionId: string; audioPlayCount: number }>,
  items: ReadonlyArray<AutosaveAnswerItemDto>,
  totalQuestionCount = questions.length,
  sectionAudioMaxByAnchorId?: ReadonlyMap<string, number | null>,
): Promise<Map<string, StudentAnswerPayload>> {
  const normalizedMap = new Map<string, StudentAnswerPayload>();
  if (items.length === 0) return normalizedMap;
  if (items.length > totalQuestionCount) {
    throw new BadRequestException('Số lượng câu trả lời vượt quá số câu hỏi của bài');
  }

  const questionMap = new Map(questions.map((q) => [q.id, q]));
  const audioCountMap = new Map(existingAnswers.map((a) => [a.questionId, a.audioPlayCount]));
  const seenQuestionIds = new Set<string>();
  const validated: Array<{
    questionId: string;
    normalizedPayload: Prisma.InputJsonValue;
    nextAudioPlayCount: number;
    isCorrect: boolean | null;
    earnedPoints: number | null;
  }> = [];

  for (const item of items) {
    if (seenQuestionIds.has(item.questionId)) {
      throw new BadRequestException('Danh sách câu trả lời bị trùng câu hỏi');
    }
    seenQuestionIds.add(item.questionId);
    const question = questionMap.get(item.questionId);
    if (!question) {
      throw new BadRequestException('Câu hỏi không thuộc bài kiểm tra này');
    }
    const currentAudio = audioCountMap.get(item.questionId) ?? 0;
    const normalizedRequestedAudio =
      item.audioPlayCount !== undefined &&
      Number.isInteger(item.audioPlayCount) &&
      item.audioPlayCount >= 0
        ? Math.max(currentAudio, item.audioPlayCount)
        : item.audioPlayCount;
    const sectionAudioMax = sectionAudioMaxByAnchorId?.has(item.questionId)
      ? sectionAudioMaxByAnchorId.get(item.questionId)
      : undefined;
    const { normalizedPayload, nextAudioPlayCount } = answerPolicy.validateStudentAnswer(
      question,
      item.answerPayload,
      currentAudio,
      normalizedRequestedAudio,
      sectionAudioMax,
    );
    const grade = evaluateQuestionAnswer(question, normalizedPayload);
    audioCountMap.set(item.questionId, nextAudioPlayCount);
    normalizedMap.set(item.questionId, normalizedPayload);
    validated.push({
      questionId: item.questionId,
      normalizedPayload: normalizedPayload as Prisma.InputJsonValue,
      nextAudioPlayCount,
      isCorrect: grade.isCorrect,
      earnedPoints: grade.earnedPoints,
    });
  }

  const now = new Date();
  const rows = validated.map(
    (entry) =>
      Prisma.sql`(${randomUUID()}, ${submissionId}, ${entry.questionId}, ${JSON.stringify(entry.normalizedPayload)}::jsonb, ${entry.nextAudioPlayCount}::int, ${entry.isCorrect}::boolean, ${entry.earnedPoints}::double precision, ${now})`,
  );
  await tx.$executeRaw`
    INSERT INTO "submission_answers" ("id", "submission_id", "question_id", "answer_payload", "audio_play_count", "is_correct", "earned_points", "updated_at")
    VALUES ${Prisma.join(rows)}
    ON CONFLICT ("submission_id", "question_id") DO UPDATE SET
      "answer_payload" = EXCLUDED."answer_payload",
      "audio_play_count" = GREATEST("submission_answers"."audio_play_count", EXCLUDED."audio_play_count"),
      "is_correct" = EXCLUDED."is_correct",
      "earned_points" = EXCLUDED."earned_points",
      "updated_at" = EXCLUDED."updated_at"
  `;
  return normalizedMap;
}

export function buildStudentExamSessionDto(
  answerPolicy: SubmissionAnswerPolicy,
  assignment: AssignmentSessionRow | AssignmentAutosaveSummaryRow,
  submission: SubmissionWithAnswersRow,
  now: Date,
  studentId: string,
  options?: { includeQuestions?: boolean },
): StudentExamSessionDto {
  const includeQuestions = options?.includeQuestions ?? true;
  const sessionAssignment = assignment as AssignmentSessionRow;
  const rawQuestions = includeQuestions ? sessionAssignment.assessment.questions : [];
  const rawSections = includeQuestions ? (sessionAssignment.assessment.sections ?? []) : [];
  const sections: StudentExamSectionDto[] = rawSections.map((s) => {
    const anchorQuestion = rawQuestions.find((q) => q.sectionId === s.id);
    const anchorAnswer = anchorQuestion
      ? submission.answers.find((a) => a.questionId === anchorQuestion.id)
      : undefined;
    return {
      id: s.id,
      position: s.position,
      title: s.title,
      instructions: s.instructions ?? null,
      mediaAssetId: s.mediaAssetId ?? null,
      mediaKind: s.mediaAsset?.kind ?? null,
      maxListens: s.maxListens ?? null,
      audioPlayCount: anchorAnswer?.audioPlayCount ?? 0,
    };
  });
  return {
    assignment: toStudentAssignmentListItemDto(
      assignment,
      submission,
      countNonEmptyAnswers(submission.answers),
      now,
    ),
    submission: {
      id: submission.id,
      studentId: submission.studentId ?? studentId,
      attemptNumber: submission.attemptNumber,
      status: submission.status,
      displayStatusLabel: getDisplayStatusLabel(submission.status),
      startedAt: submission.startedAt.toISOString(),
      lastSavedAt: submission.lastSavedAt.toISOString(),
      lastSyncedAt: submission.lastSyncedAt.toISOString(),
      revision: submission.revision ?? 0,
      elapsedSeconds: submission.elapsedSeconds,
      remainingSeconds: submission.remainingSeconds,
      submittedAt: submission.submittedAt ? submission.submittedAt.toISOString() : null,
      autoSubmitted: submission.autoSubmitted,
      dueAtOverride: submission.dueAtOverride ? submission.dueAtOverride.toISOString() : null,
    },
    sections,
    questions: includeQuestions
      ? rawQuestions.map((q) =>
          answerPolicy.sanitizeQuestionForStudent(q, submission.id),
        )
      : [],
    answers: submission.answers.map((a) => ({
      questionId: a.questionId,
      answerPayload: a.answerPayload as StudentAnswerPayload,
      audioPlayCount: a.audioPlayCount,
      updatedAt: a.updatedAt.toISOString(),
    })),
  };
}
