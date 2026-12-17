import { expect, test } from '@playwright/test';
import { deterministicShuffleTokens } from '../components/QuestionPreviewFields';
import {
  addBlankOption,
  buildConfirmQuestionPatch,
  buildDirtyQuestionPatch,
  canAutoMatchMediaSlots,
  computeAutoMatchedMediaUpdates,
  convertPayloadForType,
  removeOptionAt,
  splitTeacherLines,
  validateExtraFile,
} from './question-payload';
import { distributePointsQuarter, sumQuestionPoints } from './points-distribution';

test('splitTeacherLines accepts Word-template delimiters and line breaks', () => {
  expect(splitTeacherLines('您好 | 你好', '|')).toEqual(['您好', '你好']);
  expect(splitTeacherLines('我 / 姓 / 王 / 。', '/')).toEqual(['我', '姓', '王', '。']);
  expect(splitTeacherLines(' 您好 \n 你好 ', '|')).toEqual(['您好', '你好']);
  expect(splitTeacherLines('một dòng', '|')).toEqual(['một dòng']);
  expect(splitTeacherLines('是 / 你的 / 人 / 女朋友 / 哪国\n', '/')).toEqual([
    '是',
    '你的',
    '人',
    '女朋友',
    '哪国',
    '',
  ]);
  expect(splitTeacherLines('是 / 你的\n人 / 女朋友', '/')).toEqual(['是', '你的', '人', '女朋友']);
});

test('addBlankOption keeps option IDs sorted alphabetically after removing first or middle option (BUG-M6-05)', () => {
  const start = {
    options: [
      { id: 'a', text: 'A' },
      { id: 'b', text: 'B' },
      { id: 'c', text: 'C' },
    ],
    correctOptionIds: ['a'],
  };
  const removedMiddle = removeOptionAt(start, 1);
  expect((addBlankOption(removedMiddle).options as Array<{ id: string }>).map((o) => o.id)).toEqual([
    'a',
    'b',
    'c',
  ]);
  const removedFirst = removeOptionAt(start, 0);
  expect((addBlankOption(removedFirst).options as Array<{ id: string }>).map((o) => o.id)).toEqual([
    'a',
    'b',
    'c',
  ]);
});

test('deterministicShuffleTokens never leaks identical answer order when >= 2 tokens (BUG-M6-02)', () => {
  const ordered = ['我', '喜欢', '汉语'];
  const shuffled = deterministicShuffleTokens(ordered, 'q-ordering-1');
  expect(shuffled.slice().sort()).toEqual(ordered.slice().sort());
  expect(shuffled).not.toEqual(ordered);
});

test('auto-match media attaches mediaId for both LISTENING and IMAGE_BASED questions', () => {
  const questions = [
    { id: 'q1', type: 'LISTENING', prompt: 'Nghe 1', points: 1, payload: {} },
    { id: 'q2', type: 'IMAGE_BASED', prompt: 'Ảnh 1', points: 1, payload: { options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }] } },
  ];
  const library = [
    { id: 'aud-1', kind: 'AUDIO' },
    { id: 'img-1', kind: 'IMAGE' },
  ];
  expect(canAutoMatchMediaSlots(questions, {}, library)).toBe(true);
  const updates = computeAutoMatchedMediaUpdates(questions, {}, library);
  expect(updates).toEqual([
    { id: 'q1', draft: { type: 'LISTENING', prompt: 'Nghe 1', points: '1', payload: { mediaId: 'aud-1' } } },
    {
      id: 'q2',
      draft: {
        type: 'IMAGE_BASED',
        prompt: 'Ảnh 1',
        points: '1',
        payload: { options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], mediaId: 'img-1' },
      },
    },
  ]);
});

test('validateExtraFile enforces audio/image kinds and size limits consistently', () => {
  expect(validateExtraFile({ name: 'nghe.mp3', size: 1024 }, 'AUDIO')).toBeNull();
  expect(validateExtraFile({ name: 'anh.png', size: 1024 }, 'AUDIO')).toBe(
    'Chỉ hỗ trợ file nghe (.mp3, .wav, .m4a) tối đa 20MB',
  );
  expect(validateExtraFile({ name: 'anh.jpg', size: 1024 }, 'IMAGE')).toBeNull();
  expect(validateExtraFile({ name: 'nghe.mp3', size: 1024 }, 'IMAGE')).toBe(
    'Chỉ hỗ trợ file ảnh (.png, .jpg, .jpeg) tối đa 5MB',
  );
  expect(validateExtraFile({ name: 'empty.png', size: 0 }, 'IMAGE')).toBe(
    'Chỉ hỗ trợ file ảnh (.png, .jpg, .jpeg) tối đa 5MB',
  );
  expect(validateExtraFile({ name: 'huge.png', size: 5 * 1024 * 1024 + 1 })).toBe(
    'Ảnh "huge.png" phải khác rỗng và không vượt quá 5MB',
  );
});

test('distributePointsQuarter splits evenly in 0.25 steps and sums accurately', () => {
  expect(distributePointsQuarter(10, 4)).toEqual([2.5, 2.5, 2.5, 2.5]);
  expect(distributePointsQuarter(10, 3)).toEqual([3.25, 3.25, 3.5]);
  expect(sumQuestionPoints([{ points: 3.25 }, { points: 3.25 }, { points: 3.5 }])).toBe(10);
  expect(() => distributePointsQuarter(0.5, 3)).toThrow();
  expect(() => distributePointsQuarter(10.1, 2)).toThrow();
});

test('convertPayloadForType preserves compatible data and builds dirty/confirm patches with type', () => {
  const singlePayload = {
    options: [
      { id: 'a', text: 'A' },
      { id: 'b', text: 'B' },
      { id: 'e', text: 'E' },
    ],
    correctOptionIds: ['b', 'e'],
    explanation: 'Giải thích',
  };
  expect(convertPayloadForType('SINGLE_CHOICE', 'MULTIPLE_CHOICE', singlePayload)).toEqual(singlePayload);
  expect(convertPayloadForType('MULTIPLE_CHOICE', 'SINGLE_CHOICE', singlePayload)).toEqual({
    ...singlePayload,
    correctOptionIds: ['b'],
  });
  expect(convertPayloadForType('MULTIPLE_CHOICE', 'LISTENING', singlePayload)).toEqual({
    mediaId: '',
    multiple: true,
    ...singlePayload,
  });
  expect(
    convertPayloadForType('ESSAY', 'LISTENING', { sampleAnswer: 'kuài jì', mediaId: 'aud-1', maxListens: 2 }),
  ).toEqual({
    mediaId: 'aud-1',
    maxListens: 2,
    acceptedAnswers: ['kuài jì'],
  });
  expect(convertPayloadForType('SINGLE_CHOICE', 'ORDERING', singlePayload)).toEqual({
    tokens: ['', ''],
    correctSentence: '',
    explanation: 'Giải thích',
  });

  const baseQuestion = {
    type: 'SINGLE_CHOICE' as const,
    prompt: 'Câu 2',
    points: 1,
    needsReview: true,
    payload: singlePayload,
  };
  const switchedDraft = {
    type: 'MULTIPLE_CHOICE' as const,
    prompt: 'Câu 2',
    points: '1',
    payload: singlePayload,
  };
  expect(buildDirtyQuestionPatch(baseQuestion, switchedDraft, true)).toEqual({
    type: 'MULTIPLE_CHOICE',
    payload: singlePayload,
    needsReview: true,
  });
  expect(buildConfirmQuestionPatch(switchedDraft)).toEqual({
    type: 'MULTIPLE_CHOICE',
    prompt: 'Câu 2',
    points: 1,
    payload: singlePayload,
    needsReview: false,
  });
});
