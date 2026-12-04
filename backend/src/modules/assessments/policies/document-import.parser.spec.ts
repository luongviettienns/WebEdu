import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { QuestionType } from '@prisma/client';
import { parseImportedDocument, parseImportedQuestions } from './document-import.parser.js';

const FIXTURE = `Câu 1. 你好吗？
A. 我很好
B. 我是学生
C. 谢谢
D. 再见
Đáp án: A

Câu 2. nǐ hǎo, 你叫什么名字？
A. 我叫小明
B. 我很好
C. 对不起
Đáp án: A

Câu 3. 今天星期几？
A. 星期一
B. 现在
C. 明天
`;

describe('document-import.parser (Task 5.3 TDD)', () => {
  it.each([
    ['1,25', 1.25, false],
    ['1000', 1000, false],
    ['1001', 1, true],
    ['0.33', 1, true],
    ['9'.repeat(309), 1, true],
  ])('imports a points line of %s with the same bounds as question editing', (raw, points, needsReview) => {
    const parsed = parseImportedQuestions(`Câu 1. 你好吗？\nA. 我很好\nB. 再见\nĐáp án: A\nĐiểm: ${raw}`);
    expect(parsed).toEqual([expect.objectContaining({ prompt: '你好吗？', points, needsReview })]);
  });

  it('parses three single-choice questions and flags missing answers', () => {
    const parsed = parseImportedQuestions(FIXTURE);
    expect(parsed).toHaveLength(3);
    expect(parsed[0]).toMatchObject({
      type: QuestionType.SINGLE_CHOICE,
      prompt: '你好吗？',
      points: 1,
      needsReview: false,
      payload: { correctOptionIds: ['a'] },
    });
    expect(parsed[1]?.prompt).toBe('nǐ hǎo, 你叫什么名字？');
    expect(parsed[1]?.needsReview).toBe(false);
    expect(parsed[2]?.needsReview).toBe(true);
    expect((parsed[2]?.payload.correctOptionIds as string[])).toEqual([]);
  });

  it('requires review when any labeled correct option does not exist', () => {
    const [question] = parseImportedQuestions('1. Chọn đáp án đúng\nA. 你好\nB. 谢谢\nĐáp án: A, D');
    expect(question?.needsReview).toBe(true);
    expect(question?.payload).toMatchObject({ correctOptionIds: [] });
  });

  it('accepts 1. numbering, inline A/B/C, skips headers, and maps answer text', () => {
    const parsed = parseImportedQuestions(`
CHÚC CÁC BẠN LÀM BÀI TỐT!
I. Nghe và chọn đáp án
1. A. 美国人 B. 法国人 C. 中国人
Đáp án: C

II. Đọc
2. Phiên âm của: “晚上”
A. guǎnshang
B. wǎnshang
C. wǎnshàng
Đáp án: wǎnshàng
Điểm: 3
`);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      type: QuestionType.LISTENING,
      needsReview: true,
      payload: { correctOptionIds: ['c'] },
    });
    expect(((parsed[0]?.payload.options ?? []) as Array<{ id: string }>).map((o) => o.id)).toEqual(['a', 'b', 'c']);
    expect(parsed[1]).toMatchObject({
      type: QuestionType.SINGLE_CHOICE,
      prompt: 'Phiên âm của: “晚上”',
      points: 3,
      needsReview: false,
      payload: { correctOptionIds: ['c'] },
    });
  });

  it('parses fill-blank, ordering, essay and multiple-choice from Loại markers', () => {
    const parsed = parseImportedQuestions(`
Câu 1. 老师，____！
Loại: Điền từ
Đáp án: 您好 | 你好
Pinyin sensitive: có

Câu 2. Sắp xếp thành câu.
Loại: Sắp xếp
Tokens: 我 / 姓 / 王 / 。
Đáp án: 我姓王。

Câu 3. Dịch: Tôi rất thích quyển sách này.
Loại: Tự luận
Đáp án mẫu: 我很喜欢这本书。

Câu 4. Chọn tất cả đáp án đúng
Loại: Nhiều đáp án
A. 北京
B. 美国
C. 越南
Đáp án: A, C
`);
    expect(parsed).toHaveLength(4);
    expect(parsed[0]).toMatchObject({
      type: QuestionType.FILL_BLANK,
      needsReview: false,
      payload: { acceptedAnswers: ['您好', '你好'], pinyinSensitive: true },
    });
    expect(parsed[1]).toMatchObject({
      type: QuestionType.ORDERING,
      needsReview: false,
      payload: { tokens: ['我', '姓', '王', '。'], correctSentence: '我姓王。' },
    });
    expect(parsed[2]).toMatchObject({
      type: QuestionType.ESSAY,
      needsReview: false,
      payload: { sampleAnswer: '我很喜欢这本书。' },
    });
    expect(parsed[3]).toMatchObject({
      type: QuestionType.MULTIPLE_CHOICE,
      needsReview: false,
      payload: { correctOptionIds: ['a', 'c'] },
    });
  });

  it('flags listening/image types for review because media is attached later', () => {
    const parsed = parseImportedQuestions(`
Câu 1. Nghe và chọn
Loại: Nghe
Audio: nghe1.mp3
A. 李月
B. 刘月
C. 王月
Đáp án: A

Câu 2. Chọn tranh
Loại: Hình
Ảnh: hinh1.png
A. A
B. B
C. C
Đáp án: B
`);
    expect(parsed[0]?.type).toBe(QuestionType.LISTENING);
    expect(parsed[0]?.needsReview).toBe(true);
    expect(parsed[0]?.payload).not.toHaveProperty('audioFileName');
    expect(parsed[1]?.type).toBe(QuestionType.IMAGE_BASED);
    expect(parsed[1]?.needsReview).toBe(true);
    expect(parsed[1]?.payload).not.toHaveProperty('imageFileName');
  });

  it('parses the official import template into 5 non-media question types', () => {
    const text = readFileSync(resolve(process.cwd(), '../docs/templates/mau-de-import.txt'), 'utf8');
    const parsed = parseImportedQuestions(text);
    expect(parsed.map((q) => q.type)).toEqual([
      QuestionType.SINGLE_CHOICE,
      QuestionType.MULTIPLE_CHOICE,
      QuestionType.FILL_BLANK,
      QuestionType.ORDERING,
      QuestionType.ESSAY,
    ]);
    expect(parsed.every((q) => q.needsReview === false)).toBe(true);
    expect(parsed[1]?.payload).toMatchObject({ correctOptionIds: ['a', 'b'] });
    expect(parsed[2]?.payload).toMatchObject({ acceptedAnswers: ['您好', '你好'], pinyinSensitive: false });
    expect(parsed[3]?.payload).toMatchObject({
      tokens: ['我', '姓', '王', '，', '叫', '李天', '。'],
      correctSentence: '我姓王，叫李天。',
    });
    expect(parsed[4]?.payload).toMatchObject({ rubric: 'Đúng ngữ pháp 比, đủ ý tuổi tác.' });
  });

  it('parses a natural paper: (A) options, slash ordering, and a trailing answer key', () => {
    const parsed = parseImportedQuestions(`
I. Nghe
1. (A) 美国人 (B) 法国人 (C) 中国人

II. Đọc
2. 你好吗？
A. 我很好
B. 谢谢

Câu 3. Sắp xếp thành câu: 我 / 是 / 学生
Đáp án: 我是学生。

ĐÁP ÁN
1. C
2. A
`);
    expect(parsed).toHaveLength(3);
    expect(parsed[0]).toMatchObject({
      type: QuestionType.LISTENING,
      needsReview: true,
      payload: { correctOptionIds: ['c'] },
    });
    expect(parsed[1]).toMatchObject({
      type: QuestionType.SINGLE_CHOICE,
      prompt: '你好吗？',
      needsReview: false,
      payload: { correctOptionIds: ['a'] },
    });
    expect(parsed[2]).toMatchObject({
      type: QuestionType.ORDERING,
      needsReview: false,
      payload: { tokens: ['我', '是', '学生'], correctSentence: '我是学生。' },
    });
  });

  it('drops a speaking block marked Loại: Nói', () => {
    const parsed = parseImportedQuestions(`
Câu 1. 你好吗？
A. 我很好
B. 谢谢
Đáp án: A

Câu 2.
Loại: Nói
Giới thiệu một người bạn.
`);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.type).toBe(QuestionType.SINGLE_CHOICE);
  });

  it('deduplicates interleaved option IDs (e.g. two-column PDF extraction) and marks needsReview', () => {
    const parsed = parseImportedQuestions(`
1. Câu hỏi tách cột PDF bị trùng nhãn phương án?
A. Đúng
B. Sai
A. Lựa chọn 3
B. Lựa chọn 4
`);
    expect(parsed).toHaveLength(1);
    const options = (parsed[0]?.payload.options ?? []) as Array<{ id: string; text: string }>;
    const ids = options.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(['a', 'b', 'c', 'd']);
    expect(parsed[0]?.needsReview).toBe(true);
  });

  it('parses multi-section Bài 1 / Phần 2 headings and instructions while keeping flat docs section-free', () => {
    const flat = parseImportedDocument(FIXTURE);
    expect(flat.sections).toEqual([]);
    expect(flat.questions).toHaveLength(3);
    expect(flat.questions.every((q) => q.sectionIndex === undefined)).toBe(true);

    const sectioned = parseImportedDocument(`
Bài 1: Nghe hiểu
Nghe đoạn hội thoại và chọn đáp án đúng.
Câu 1. Anh ấy đi đâu?
A. Trường học
B. Thư viện
Đáp án: A

Bài 2: Đọc hiểu
Câu 2. Phiên âm của 你好 là gì?
A. nǐ hǎo
B. zàijiàn
Đáp án: A
`);
    expect(sectioned.sections).toHaveLength(2);
    expect(sectioned.sections[0]).toMatchObject({
      title: 'Bài 1: Nghe hiểu',
      instructions: 'Nghe đoạn hội thoại và chọn đáp án đúng.',
      typeHint: QuestionType.LISTENING,
    });
    expect(sectioned.sections[1]).toMatchObject({
      title: 'Bài 2: Đọc hiểu',
      instructions: null,
    });
    expect(sectioned.questions[0]?.sectionIndex).toBe(0);
    expect(sectioned.questions[0]?.type).toBe(QuestionType.LISTENING);
    expect(sectioned.questions[1]?.sectionIndex).toBe(1);
    expect(sectioned.questions[1]?.type).toBe(QuestionType.SINGLE_CHOICE);
  });

  it('infers CJK section headings (听力 / 书写 / 口语) without ASCII word boundary mismatch', () => {
    const imported = parseImportedDocument(`
第一部分 听力
1. 你好吗？
A. 很好
B. 谢谢
Đáp án: A

第三部分 书写
2. Viết đoạn văn ngắn
Gợi ý: Tự luận

第四部分 口语
3. Nói tự do
`);
    expect(imported.sections).toHaveLength(3);
    expect(imported.sections[0]?.typeHint).toBe(QuestionType.LISTENING);
    expect(imported.sections[1]?.typeHint).toBe(QuestionType.ESSAY);
    expect(imported.sections[2]?.typeHint).toBeNull();
    expect(imported.questions).toHaveLength(2);
    expect(imported.questions[0]?.type).toBe(QuestionType.LISTENING);
    expect(imported.questions[1]?.type).toBe(QuestionType.ESSAY);
  });

  it('honors --- <Type> --- headings, 5-8 options (A-H), /pinyin/ inside choices, and listening dictation', () => {
    const parsed = parseImportedQuestions(`
--- Trắc nghiệm nhiều đáp án ---
Câu 1. Từ nào dưới đây chứa âm tiết có kết hợp không đúng?
A. xiang jiao
B. ja ting
C. kun nan
D. zhu rou
E. xan zai
Đáp án: B, E

Câu 2. Những phát biểu nào dưới đây là đúng?
A. Phát biểu A
B. Phát biểu B
C. Phát biểu C
D. Phát biểu D
E. Phát biểu E
F. Phát biểu F
G. Phát biểu G
Đáp án: A, C, D, F, G

Câu 3. Câu nhiều đáp án chưa ghi đáp án?
A. Một
B. Hai

--- Trắc nghiệm 1 đáp án ---
Câu 4. Chữ“入”/rù/ được tạo thành bởi những nét nào?
A. Nét chấm
B. Nét mác
C. Nét phẩy, nét mác
D. Nét móc
Đáp án: C

--- Nghe ---
Câu 5. Nghe và chọn thanh mẫu
A. c - g
B. sh - q
Đáp án: A

Câu 6: Nghe và viết âm tiết nghe được
Đáp án: kuài jì
`);
    expect(parsed).toHaveLength(6);
    expect(parsed[0]).toMatchObject({
      type: QuestionType.MULTIPLE_CHOICE,
      needsReview: false,
      payload: { correctOptionIds: ['b', 'e'] },
    });
    expect(((parsed[0]?.payload.options ?? []) as Array<{ id: string }>).map((o) => o.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(parsed[1]).toMatchObject({
      type: QuestionType.MULTIPLE_CHOICE,
      needsReview: false,
      payload: { correctOptionIds: ['a', 'c', 'd', 'f', 'g'] },
    });
    expect(((parsed[1]?.payload.options ?? []) as Array<{ id: string }>).length).toBe(7);
    expect(parsed[2]).toMatchObject({
      type: QuestionType.MULTIPLE_CHOICE,
      needsReview: true,
      payload: { correctOptionIds: [] },
    });
    expect(parsed[3]).toMatchObject({
      type: QuestionType.SINGLE_CHOICE,
      needsReview: false,
      payload: { correctOptionIds: ['c'] },
    });
    expect(parsed[4]).toMatchObject({
      type: QuestionType.LISTENING,
      needsReview: true,
      payload: { correctOptionIds: ['a'] },
    });
    expect(parsed[5]).toMatchObject({
      type: QuestionType.LISTENING,
      needsReview: true,
      payload: { acceptedAnswers: ['kuài jì'] },
    });
  });

  it('flags choices with more than 8 options for review', () => {
    const lines = [
      ...Array.from({ length: 8 }, (_, i) => `${String.fromCharCode(65 + i)}. Phương án ${i + 1}`),
      'A. Phương án 9',
    ].join('\n');
    const [q] = parseImportedQuestions(`Câu 1. Nhiều hơn 8 phương án\n${lines}\nĐáp án: A`);
    expect(q?.needsReview).toBe(true);
    expect(((q?.payload.options ?? []) as Array<{ id: string }>).length).toBe(9);
  });
});
