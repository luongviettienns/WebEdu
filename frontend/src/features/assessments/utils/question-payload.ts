import type { QuestionType } from '@/features/assessments/api/assessments.types';

export const MAX_CHOICE_OPTIONS = 8;

export type QuestionOption = {
  id: string;
  text: string;
  imageMediaId?: string;
};

export type QuestionDraft = {
  type: QuestionType;
  prompt: string;
  points: string;
  payload: Record<string, unknown>;
};

export type QuestionUpdatePatch = {
  type?: QuestionType;
  sectionId?: string | null;
  prompt?: string;
  payload?: Record<string, unknown>;
  points?: number;
  needsReview?: boolean;
};

export function asOptions(payload: Record<string, unknown>): QuestionOption[] {
  return Array.isArray(payload.options) ? (payload.options as QuestionOption[]) : [];
}

export function asStrings(payload: Record<string, unknown>, key: string): string[] {
  return Array.isArray(payload[key]) ? (payload[key] as unknown[]).map((v) => String(v)) : [];
}

export function splitTeacherLines(raw: string, delim: '|' | '/'): string[] {
  return raw
    .split('\n')
    .flatMap((line) =>
      line.includes(delim)
        ? line.split(delim).map((part) => part.trim()).filter(Boolean)
        : [line.trim()],
    );
}

export function nextOptionId(options: Array<{ id: string }>): string {
  const used = new Set(options.map((o) => o.id.toLowerCase()));
  for (let code = 97; code <= 122; code += 1) {
    const candidate = String.fromCharCode(code);
    if (!used.has(candidate)) return candidate;
  }
  let idx = options.length + 1;
  while (used.has(`opt_${idx}`)) idx += 1;
  return `opt_${idx}`;
}

export function hasOptionIds(options: Array<{ id: string }>, ids: string[]): boolean {
  const valid = new Set(options.map((o) => o.id));
  return ids.every((id) => valid.has(id));
}

export function withOptionalPositiveInt(
  payload: Record<string, unknown>,
  key: 'maxLength' | 'maxListens',
  raw: string,
): Record<string, unknown> {
  if (!raw.trim()) {
    const next = { ...payload };
    delete next[key];
    return next;
  }
  const num = Number(raw);
  return { ...payload, [key]: Number.isFinite(num) ? num : raw };
}

export function updateOptionField<K extends keyof QuestionOption>(
  options: QuestionOption[],
  idx: number,
  field: K,
  value: QuestionOption[K],
): QuestionOption[] {
  return options.map((o, i) => (i === idx ? { ...o, [field]: value } : o));
}

export function addBlankOption(payload: Record<string, unknown>): Record<string, unknown> {
  const options = asOptions(payload);
  const next = [...options, { id: nextOptionId(options), text: '' }].sort((a, b) =>
    a.id.localeCompare(b.id),
  );
  return { ...payload, options: next };
}

export function removeOptionAt(payload: Record<string, unknown>, idx: number): Record<string, unknown> {
  const options = asOptions(payload);
  const correct = asStrings(payload, 'correctOptionIds');
  const next = options.filter((_, i) => i !== idx);
  return {
    ...payload,
    options: next,
    correctOptionIds: correct.filter((id) => next.some((o) => o.id === id)),
  };
}

export function toggleCorrectOption(
  payload: Record<string, unknown>,
  id: string,
  multiple: boolean,
): Record<string, unknown> {
  if (!multiple) {
    return { ...payload, correctOptionIds: [id] };
  }
  const correct = asStrings(payload, 'correctOptionIds');
  const next = correct.includes(id) ? correct.filter((c) => c !== id) : [...correct, id];
  return { ...payload, correctOptionIds: next };
}

export function setMultipleChoiceMode(
  payload: Record<string, unknown>,
  multiple: boolean,
): Record<string, unknown> {
  const options = asOptions(payload);
  const validIds = new Set(options.map((o) => o.id));
  const correct = asStrings(payload, 'correctOptionIds').filter((id) => validIds.has(id));
  return {
    ...payload,
    multiple,
    correctOptionIds: multiple ? correct : correct.slice(0, 1),
  };
}

export function draftFromQuestion(q: {
  type: QuestionType;
  prompt: string;
  points: number;
  payload: Record<string, unknown>;
}): QuestionDraft {
  return { type: q.type, prompt: q.prompt, points: String(q.points), payload: q.payload };
}

function readExplanation(payload: Record<string, unknown>): Record<string, string> {
  return typeof payload.explanation === 'string' && payload.explanation.trim()
    ? { explanation: payload.explanation }
    : {};
}

function readValidChoiceData(payload: Record<string, unknown>, multiple: boolean): {
  options: QuestionOption[];
  correctOptionIds: string[];
} {
  const existing = asOptions(payload).slice(0, MAX_CHOICE_OPTIONS);
  const options =
    existing.length >= 2
      ? existing
      : [
          { id: 'a', text: '' },
          { id: 'b', text: '' },
        ];
  const validIds = new Set(options.map((o) => o.id));
  const correct = asStrings(payload, 'correctOptionIds').filter((id) => validIds.has(id));
  return { options, correctOptionIds: multiple ? correct : correct.slice(0, 1) };
}

function readTextAnswers(payload: Record<string, unknown>): string[] {
  const list = asStrings(payload, 'acceptedAnswers').filter((s) => s.trim());
  if (list.length > 0) return list;
  const sample = typeof payload.sampleAnswer === 'string' ? payload.sampleAnswer.trim() : '';
  return sample ? [sample] : [];
}

/** Preserves compatible options, answers, audio media, and explanation when switching a question type in-place. */
export function convertPayloadForType(
  fromType: QuestionType,
  toType: QuestionType,
  currentPayload: Record<string, unknown>,
): Record<string, unknown> {
  if (fromType === toType) return currentPayload;
  const extra = readExplanation(currentPayload);
  const hasOptions = asOptions(currentPayload).length >= 2;
  const keepAudio = fromType === 'LISTENING' || fromType === 'ESSAY';
  const mediaId = keepAudio && typeof currentPayload.mediaId === 'string' ? currentPayload.mediaId : '';
  const maxListens =
    keepAudio && mediaId && typeof currentPayload.maxListens === 'number'
      ? { maxListens: currentPayload.maxListens }
      : {};

  if (toType === 'SINGLE_CHOICE' || toType === 'MULTIPLE_CHOICE') {
    return { ...readValidChoiceData(currentPayload, toType === 'MULTIPLE_CHOICE'), ...extra };
  }
  if (toType === 'LISTENING') {
    if (hasOptions) {
      const multiple = fromType === 'MULTIPLE_CHOICE' || Boolean(currentPayload.multiple);
      return {
        mediaId,
        ...maxListens,
        ...(multiple ? { multiple: true } : {}),
        ...readValidChoiceData(currentPayload, multiple),
        ...extra,
      };
    }
    const acceptedAnswers = readTextAnswers(currentPayload);
    return {
      mediaId,
      ...maxListens,
      ...(acceptedAnswers.length > 0 ? { acceptedAnswers } : {}),
      ...(typeof currentPayload.pinyinSensitive === 'boolean'
        ? { pinyinSensitive: currentPayload.pinyinSensitive }
        : {}),
      ...extra,
    };
  }
  if (toType === 'IMAGE_BASED') {
    if (hasOptions) {
      const multiple = fromType === 'MULTIPLE_CHOICE' || Boolean(currentPayload.multiple);
      return {
        mediaId: '',
        ...(multiple ? { multiple: true } : {}),
        ...readValidChoiceData(currentPayload, multiple),
        ...extra,
      };
    }
    return { ...emptyPayload('IMAGE_BASED'), ...extra };
  }
  if (toType === 'FILL_BLANK') {
    const answers = readTextAnswers(currentPayload);
    return {
      acceptedAnswers: answers.length > 0 ? answers : [''],
      ...(typeof currentPayload.pinyinSensitive === 'boolean'
        ? { pinyinSensitive: currentPayload.pinyinSensitive }
        : {}),
      ...extra,
    };
  }
  if (toType === 'ESSAY') {
    const sample =
      typeof currentPayload.sampleAnswer === 'string' && currentPayload.sampleAnswer.trim()
        ? currentPayload.sampleAnswer
        : readTextAnswers(currentPayload)[0] ?? '';
    return {
      sampleAnswer: sample,
      rubric: typeof currentPayload.rubric === 'string' ? currentPayload.rubric : '',
      ...(mediaId ? { mediaId, ...maxListens } : {}),
      ...extra,
    };
  }
  return { ...emptyPayload('ORDERING'), ...extra };
}

function validateDraftValues(draft: QuestionDraft): { prompt: string; points: number } {
  const prompt = draft.prompt.trim();
  if (!prompt) throw new Error('Nội dung câu hỏi không được để trống');
  const points = Number(draft.points);
  if (
    !Number.isFinite(points) ||
    points < 0.25 ||
    points > 1000 ||
    Math.abs(points * 4 - Math.round(points * 4)) >= 1e-6
  ) {
    throw new Error('Điểm câu hỏi phải từ 0.25 đến 1000 và chia hết cho 0.25');
  }
  return { prompt, points };
}

export function buildDirtyQuestionPatch(
  q: { type: QuestionType; prompt: string; points: number; payload: Record<string, unknown>; needsReview: boolean },
  draft: QuestionDraft,
  preserveNeedsReview: boolean,
): QuestionUpdatePatch | null {
  const { prompt, points } = validateDraftValues(draft);
  const typeChanged = draft.type !== q.type;
  const promptChanged = prompt !== q.prompt;
  const pointsChanged = points !== q.points;
  const payloadChanged = JSON.stringify(draft.payload) !== JSON.stringify(q.payload);
  if (!typeChanged && !promptChanged && !pointsChanged && !payloadChanged) return null;

  const patch: QuestionUpdatePatch = {};
  if (typeChanged) patch.type = draft.type;
  if (promptChanged) patch.prompt = prompt;
  if (pointsChanged) patch.points = points;
  if (typeChanged || payloadChanged) {
    patch.payload = draft.payload;
    if (preserveNeedsReview && q.needsReview) {
      patch.needsReview = true;
    }
  }
  return patch;
}

export function buildConfirmQuestionPatch(draft: QuestionDraft): QuestionUpdatePatch {
  const { prompt, points } = validateDraftValues(draft);
  return { type: draft.type, prompt, payload: draft.payload, points, needsReview: false };
}

export function assertValidQuestionDrafts(
  questions: ReadonlyArray<{
    id: string;
    type: QuestionType;
    prompt: string;
    points: number;
    payload: Record<string, unknown>;
    needsReview: boolean;
  }>,
  drafts: Record<string, QuestionDraft>,
): void {
  for (const q of questions) {
    const draft = drafts[q.id];
    if (draft) buildDirtyQuestionPatch(q, draft, true);
  }
}

export function parseDurationMinutes(
  raw: string,
): { ok: true; value: number | undefined } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: undefined };
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < 1 || num > 1440) {
    return { ok: false, error: 'Thời gian làm bài phải là số nguyên từ 1 đến 1440 phút' };
  }
  return { ok: true, value: num };
}

export function swapQuestionIds(
  questions: ReadonlyArray<{ id: string }>,
  index: number,
  delta: -1 | 1,
): string[] | null {
  const target = index + delta;
  if (index < 0 || index >= questions.length || target < 0 || target >= questions.length) {
    return null;
  }
  const next = questions.map((q) => q.id);
  const current = next[index]!;
  next[index] = next[target]!;
  next[target] = current;
  return next;
}

export function omitDraft(
  drafts: Record<string, QuestionDraft>,
  questionId: string,
): Record<string, QuestionDraft> {
  if (!drafts[questionId]) return drafts;
  const next = { ...drafts };
  delete next[questionId];
  return next;
}

export function withQuestionList<
  Q extends { points: number; needsReview: boolean },
  T extends { questions?: Q[]; questionCount: number; totalPoints: number; needsReviewCount?: number },
>(detail: T, questions: Q[]): T {
  return {
    ...detail,
    questions,
    questionCount: questions.length,
    totalPoints: questions.reduce((sum, item) => sum + item.points, 0),
    needsReviewCount: questions.filter((item) => item.needsReview).length,
  };
}

type MediaQuestionLike = { id: string; type: QuestionType | (string & {}); prompt: string; points: number; payload: Record<string, unknown> };
type MediaLibraryLike = { id: string; kind: string };

function getMediaFieldKey(type: string): 'mediaId' | null {
  if (type === 'LISTENING' || type === 'IMAGE_BASED') return 'mediaId';
  return null;
}

function needsAutoMatchedStemMedia(
  type: string,
  payload: Record<string, unknown>,
): boolean {
  if (!getMediaFieldKey(type)) return false;
  if (String(payload.mediaId ?? '').trim()) return false;
  if (type === 'IMAGE_BASED') {
    const optionImages = asOptions(payload).filter((o) => Boolean(o.imageMediaId?.trim())).length;
    if (optionImages >= 2) return false;
  }
  return true;
}

function toTypedQuestion(q: MediaQuestionLike) {
  return { ...q, type: q.type as QuestionType };
}

export function canAutoMatchMediaSlots(
  questions: ReadonlyArray<MediaQuestionLike>,
  drafts: Record<string, QuestionDraft>,
  library: ReadonlyArray<MediaLibraryLike>,
): boolean {
  const audioCount = library.filter((m) => m.kind === 'AUDIO').length;
  const imageCount = library.filter((m) => m.kind === 'IMAGE').length;
  return questions.some((q) => {
    const current = drafts[q.id] ?? draftFromQuestion(toTypedQuestion(q));
    if (!needsAutoMatchedStemMedia(current.type, current.payload)) return false;
    return current.type === 'LISTENING' ? audioCount > 0 : imageCount > 0;
  });
}

export function computeAutoMatchedMediaUpdates(
  questions: ReadonlyArray<MediaQuestionLike>,
  drafts: Record<string, QuestionDraft>,
  library: ReadonlyArray<MediaLibraryLike>,
): Array<{ id: string; draft: QuestionDraft }> {
  const usedIds = new Set<string>();
  for (const q of questions) {
    const current = drafts[q.id] ?? draftFromQuestion(toTypedQuestion(q));
    const key = getMediaFieldKey(current.type);
    if (!key) continue;
    const val = String(current.payload[key] ?? '').trim();
    if (val) usedIds.add(val);
  }
  const freeAudios = library.filter((m) => m.kind === 'AUDIO' && !usedIds.has(m.id));
  const freeImages = library.filter((m) => m.kind === 'IMAGE' && !usedIds.has(m.id));
  let audioIdx = 0;
  let imageIdx = 0;
  const updates: Array<{ id: string; draft: QuestionDraft }> = [];

  for (const q of questions) {
    const current = drafts[q.id] ?? draftFromQuestion(toTypedQuestion(q));
    if (!needsAutoMatchedStemMedia(current.type, current.payload)) continue;
    const nextMedia = current.type === 'LISTENING' ? freeAudios[audioIdx++] : freeImages[imageIdx++];
    if (!nextMedia) continue;
    updates.push({
      id: q.id,
      draft: { ...current, payload: { ...current.payload, mediaId: nextMedia.id } },
    });
  }
  return updates;
}

export const MAX_DOC_BYTES = 20 * 1024 * 1024;
const MAX_AUDIO_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const AUDIO_EXTS = new Set(['mp3', 'wav', 'm4a']);
const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg']);

export function getFileExtension(name: string): string {
  return name.split('.').pop()?.toLowerCase() ?? '';
}

export function validateExtraFile(
  file: { name: string; size: number },
  expectedKind?: 'AUDIO' | 'IMAGE',
): string | null {
  const ext = getFileExtension(file.name);
  const isImage = IMAGE_EXTS.has(ext);
  const isAudio = AUDIO_EXTS.has(ext);

  if (expectedKind === 'AUDIO') {
    return isAudio && file.size > 0 && file.size <= MAX_AUDIO_BYTES
      ? null
      : 'Chỉ hỗ trợ file nghe (.mp3, .wav, .m4a) tối đa 20MB';
  }
  if (expectedKind === 'IMAGE') {
    return isImage && file.size > 0 && file.size <= MAX_IMAGE_BYTES
      ? null
      : 'Chỉ hỗ trợ file ảnh (.png, .jpg, .jpeg) tối đa 5MB';
  }
  if (isImage) {
    return file.size > 0 && file.size <= MAX_IMAGE_BYTES
      ? null
      : `Ảnh "${file.name}" phải khác rỗng và không vượt quá 5MB`;
  }
  if (isAudio) {
    return file.size > 0 && file.size <= MAX_AUDIO_BYTES
      ? null
      : `Audio "${file.name}" phải khác rỗng và không vượt quá 20MB`;
  }
  return `File đính kèm "${file.name}" chỉ hỗ trợ ảnh (.png, .jpg, .jpeg) hoặc audio (.mp3, .wav, .m4a)`;
}

export function emptyPayload(type: QuestionType): Record<string, unknown> {
  if (type === 'SINGLE_CHOICE' || type === 'MULTIPLE_CHOICE') {
    return {
      options: [
        { id: 'a', text: '' },
        { id: 'b', text: '' },
      ],
      correctOptionIds: [],
    };
  }
  if (type === 'FILL_BLANK') return { acceptedAnswers: [''] };
  if (type === 'ORDERING') return { tokens: ['', ''], correctSentence: '' };
  if (type === 'ESSAY') return { sampleAnswer: '', rubric: '' };
  if (type === 'IMAGE_BASED') {
    return {
      mediaId: '',
      options: [
        { id: 'a', text: '' },
        { id: 'b', text: '' },
      ],
      correctOptionIds: [],
    };
  }
  return { mediaId: '' };
}
