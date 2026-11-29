import { QuestionType } from '@prisma/client';

export function extractSafePublishedCorrectAnswer(
  type: QuestionType,
  payload: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  if (Array.isArray(payload.options)) {
    result.options = payload.options;
  }
  if (Array.isArray(payload.correctOptionIds)) {
    result.correctOptionIds = payload.correctOptionIds;
  }
  if (Array.isArray(payload.acceptedAnswers)) {
    result.acceptedAnswers = payload.acceptedAnswers;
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
