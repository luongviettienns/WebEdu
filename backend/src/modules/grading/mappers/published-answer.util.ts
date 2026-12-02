import { QuestionType } from '@prisma/client';

export function extractSafePublishedCorrectAnswer(
  type: QuestionType,
  payload: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  if (Array.isArray(payload.options)) {
    result.options = payload.options;
  }
  if (Array.isArray(payload.correctOptionIds) && payload.correctOptionIds.length > 0) {
    result.correctOptionIds = payload.correctOptionIds;
  }
  const cleanAcceptedAnswers = Array.isArray(payload.acceptedAnswers)
    ? payload.acceptedAnswers.filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
    : [];
  if (cleanAcceptedAnswers.length > 0) {
    result.acceptedAnswers = cleanAcceptedAnswers;
  }
  if (typeof payload.correctSentence === 'string') {
    result.correctSentence = payload.correctSentence;
  }
  if (typeof payload.mediaId === 'string') {
    result.mediaId = payload.mediaId;
  }
  if (typeof payload.caption === 'string') {
    result.caption = payload.caption;
  }
  if (type === QuestionType.MULTIPLE_CHOICE || typeof payload.multiple === 'boolean') {
    result.multiple = payload.multiple === true || type === QuestionType.MULTIPLE_CHOICE;
  }
  return result;
}
