import { QuestionType } from '@prisma/client';
import type { ParsedDraftQuestion } from './document-import.parser.js';
import { isValidQuestionPoints } from './question-points.policy.js';

export type ImportDraft = {
  sourceNumber: number;
  promptLines: string[];
  options: Array<{ id: string; text: string }>;
  answerRaw: string | null;
  typeHint: QuestionType | 'SKIP' | null;
  sectionHint: QuestionType | 'SKIP' | null;
  points: number;
  tokens: string[];
  rubric: string | null;
  maxListens: number | null;
  pinyinSensitive: boolean | null;
};

export function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitTokens(raw: string): string[] {
  return raw
    .split(/\s*\/\s*/)
    .map((t) => t.trim())
    .filter(Boolean);
}

export function tokensFrom(text: string): string[] {
  if (!text.includes('/')) return [];
  const parts = splitTokens(text);
  if (parts.length < 2) return [];
  const first = parts[0] ?? '';
  const cut = Math.max(first.lastIndexOf(':'), first.lastIndexOf('：'));
  if (cut >= 0) parts[0] = first.slice(cut + 1).trim();
  return parts.filter(Boolean);
}

export function fallbackTokens(answer: string): string[] {
  if (answer.includes('/')) return splitTokens(answer);
  if (/\s/.test(answer)) return answer.split(/\s+/).filter(Boolean);
  return Array.from(answer).filter((c) => c.trim());
}

export function resolveCorrectIds(
  options: Array<{ id: string; text: string }>,
  answerRaw: string | null,
): string[] {
  if (!answerRaw) return [];
  const letterOnly = answerRaw
    .trim()
    .replace(/\s*(và|and)\s*/gi, '')
    .replace(/[\s,;+/]+/g, '');
  if (/^[a-h]+$/i.test(letterOnly)) {
    const ids = letterOnly
      .toLowerCase()
      .split('')
      .filter((ch, i, arr) => arr.indexOf(ch) === i);
    return ids.every((id) => options.some((o) => o.id === id)) ? ids : [];
  }
  const exact = options.filter((o) => o.text.trim() === answerRaw.trim()).map((o) => o.id);
  if (exact.length > 0) return exact;
  const lowered = answerRaw.trim().toLowerCase();
  return options.filter((o) => o.text.trim().toLowerCase() === lowered).map((o) => o.id);
}

export function deduplicateImportedOptions(
  raw: Array<{ id: string; text: string }>,
): { options: Array<{ id: string; text: string }>; hadDuplicateIds: boolean } {
  const seen = new Set<string>();
  const used = new Set<string>();
  const letters = 'abcdefghijklmnopqrstuvwxyz'.split('');
  let hadDuplicateIds = false;

  const options = raw.map((opt, idx) => {
    const baseId = opt.id.toLowerCase();
    let id = baseId;
    if (seen.has(baseId)) {
      hadDuplicateIds = true;
      id = letters.find((ch) => !used.has(ch)) ?? `opt_${idx + 1}`;
    }
    seen.add(baseId);
    used.add(id);
    return { ...opt, id };
  });

  return { options, hadDuplicateIds };
}

function hasExplicitOrderingPrompt(prompt: string, folded: string): boolean {
  if (/sap xep|连词成句/.test(folded)) return true;
  return /\s\/\s/.test(prompt) && tokensFrom(prompt).length >= 2;
}

export function inferType(draft: ImportDraft): QuestionType | 'SKIP' {
  if (draft.typeHint) return draft.typeHint;
  const prompt = draft.promptLines.join('\n');
  const folded = fold(prompt);
  const hasOptions = draft.options.length >= 2;
  if (draft.tokens.length >= 2) return QuestionType.ORDERING;
  if (!hasOptions && (hasExplicitOrderingPrompt(prompt, folded) || draft.sectionHint === QuestionType.ORDERING)) {
    return QuestionType.ORDERING;
  }
  if (!hasOptions && (/_{3,}/.test(prompt) || draft.sectionHint === QuestionType.FILL_BLANK)) {
    return QuestionType.FILL_BLANK;
  }
  if (hasOptions) {
    if (draft.sectionHint === QuestionType.LISTENING || /(^nghe\b|\bnghe va chon\b|\blisten\b)/.test(folded)) {
      return QuestionType.LISTENING;
    }
    if (draft.sectionHint === QuestionType.IMAGE_BASED || /nhin tranh|xem hinh|chon tranh|看图/.test(folded)) {
      return QuestionType.IMAGE_BASED;
    }
    if (draft.sectionHint === QuestionType.MULTIPLE_CHOICE) {
      return QuestionType.MULTIPLE_CHOICE;
    }
    return resolveCorrectIds(draft.options, draft.answerRaw).length >= 2
      ? QuestionType.MULTIPLE_CHOICE
      : QuestionType.SINGLE_CHOICE;
  }
  if (draft.sectionHint === 'SKIP') return 'SKIP';
  if (
    draft.sectionHint === QuestionType.LISTENING ||
    /(^nghe\b|\bnghe va (?:viet|chep|dien)\b|\blisten\b)/.test(folded)
  ) {
    return QuestionType.LISTENING;
  }
  if (draft.sectionHint === QuestionType.IMAGE_BASED) return QuestionType.IMAGE_BASED;
  return QuestionType.ESSAY;
}

export function flushDraft(draft: ImportDraft | null): ParsedDraftQuestion | null {
  if (!draft) return null;
  const prompt = draft.promptLines.join('\n').trim();
  if (!prompt && draft.options.length === 0 && draft.tokens.length === 0 && !draft.answerRaw) return null;
  const type = inferType(draft);
  if (type === 'SKIP') return null;
  const validPoints = isValidQuestionPoints(draft.points);
  const points = validPoints ? draft.points : 1;
  const promptText = prompt || '(chưa có nội dung)';
  const missingPrompt = !prompt;

  if (type === QuestionType.FILL_BLANK) {
    const acceptedAnswers = draft.answerRaw
      ? draft.answerRaw.split(/\s*[|;]\s*/).map((s) => s.trim()).filter(Boolean)
      : [];
    return {
      type,
      prompt: promptText,
      payload: { acceptedAnswers, pinyinSensitive: draft.pinyinSensitive === true },
      points,
      needsReview: !validPoints || missingPrompt || acceptedAnswers.length === 0,
    };
  }
  if (type === QuestionType.ORDERING) {
    let tokens = draft.tokens.length >= 2 ? draft.tokens : tokensFrom(prompt);
    const correctSentence = (draft.answerRaw ?? '').trim();
    if (tokens.length < 2 && correctSentence) tokens = fallbackTokens(correctSentence);
    return {
      type,
      prompt: promptText,
      payload: { tokens, correctSentence },
      points,
      needsReview: !validPoints || tokens.length < 2 || !correctSentence,
    };
  }
  if (type === QuestionType.ESSAY) {
    const sampleAnswer = (draft.answerRaw ?? '').trim();
    const payload: Record<string, unknown> = {};
    if (sampleAnswer) payload.sampleAnswer = sampleAnswer;
    if (draft.rubric) payload.rubric = draft.rubric;
    return {
      type,
      prompt: promptText,
      payload,
      points,
      needsReview: !validPoints || missingPrompt || !sampleAnswer,
    };
  }

  if (type === QuestionType.LISTENING && draft.options.length === 0) {
    const acceptedAnswers = draft.answerRaw
      ? draft.answerRaw.split(/\s*[|;]\s*/).map((s) => s.trim()).filter(Boolean)
      : [];
    const payload: Record<string, unknown> = {};
    if (acceptedAnswers.length > 0) payload.acceptedAnswers = acceptedAnswers;
    if (draft.maxListens) payload.maxListens = draft.maxListens;
    if (draft.pinyinSensitive !== null) payload.pinyinSensitive = draft.pinyinSensitive;
    return {
      type,
      prompt: promptText,
      payload,
      points,
      needsReview: true,
    };
  }

  const { options, hadDuplicateIds } = deduplicateImportedOptions(draft.options);
  const optionCountOk = options.length >= 2 && options.length <= 8;
  const correctOptionIds = resolveCorrectIds(options, draft.answerRaw);
  const minCorrect = type === QuestionType.MULTIPLE_CHOICE ? 2 : 1;
  const hasAnswer =
    correctOptionIds.length >= minCorrect &&
    correctOptionIds.every((id) => options.some((o) => o.id === id));
  const payload: Record<string, unknown> = {
    options,
    correctOptionIds: hasAnswer ? correctOptionIds : [],
  };
  if (type === QuestionType.LISTENING && draft.maxListens) {
    payload.maxListens = draft.maxListens;
  }
  if (type === QuestionType.LISTENING && hasAnswer && correctOptionIds.length >= 2) {
    payload.multiple = true;
  }
  const mediaMissing = type === QuestionType.LISTENING || type === QuestionType.IMAGE_BASED;
  return {
    type,
    prompt: promptText,
    payload,
    points,
    needsReview: !validPoints || missingPrompt || !optionCountOk || !hasAnswer || mediaMissing || hadDuplicateIds,
  };
}
