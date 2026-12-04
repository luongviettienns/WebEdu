import type { TeacherQuestionDto } from '@/features/assessments/api/assessments.types';
import { MAX_CHOICE_OPTIONS, asOptions, asStrings, type QuestionDraft } from './question-payload';

export function getNeedsReviewHint(
  _question: TeacherQuestionDto,
  draft: QuestionDraft,
  hasSectionAudio = false,
): string {
  const type = draft.type;
  if (!draft.prompt.trim()) {
    return 'Chưa có nội dung câu hỏi — hãy nhập đề bài vào ô bên dưới.';
  }
  const opts = asOptions(draft.payload);
  if (
    (type === 'SINGLE_CHOICE' ||
      type === 'MULTIPLE_CHOICE' ||
      type === 'LISTENING' ||
      type === 'IMAGE_BASED') &&
    opts.length > MAX_CHOICE_OPTIONS
  ) {
    return `Số phương án đang vượt quá ${MAX_CHOICE_OPTIONS} — hãy xóa bớt phương án thừa còn 2–${MAX_CHOICE_OPTIONS} phương án rồi chọn đáp án đúng.`;
  }
  if (type === 'SINGLE_CHOICE' && asStrings(draft.payload, 'correctOptionIds').length === 0) {
    return 'Chưa chọn đáp án đúng — hãy tích chọn phương án đúng (A, B, C...) bên dưới rồi bấm "Lưu & xác nhận".';
  }
  if (type === 'MULTIPLE_CHOICE' && asStrings(draft.payload, 'correctOptionIds').length < 2) {
    return 'Câu nhiều đáp án cần chọn ít nhất 2 phương án đúng — hãy tích chọn các đáp án đúng (A, B, C...) bên dưới rồi bấm "Lưu & xác nhận".';
  }
  if (type === 'FILL_BLANK' && asStrings(draft.payload, 'acceptedAnswers').length === 0) {
    return 'Chưa có đáp án điền khuyết — hãy gõ ít nhất 1 đáp án đúng bên dưới rồi bấm "Lưu & xác nhận".';
  }
  if (type === 'ORDERING' && !String(draft.payload.correctSentence ?? '').trim()) {
    return 'Chưa có câu hoàn chỉnh — hãy kiểm tra các mảnh từ và nhập câu đúng sau khi sắp xếp.';
  }
  if (type === 'LISTENING') {
    if (!hasSectionAudio && !String(draft.payload.mediaId ?? '').trim()) {
      return 'Câu nghe chưa có file âm thanh — hãy chọn hoặc tải lên file MP3/WAV bên dưới.';
    }
    if (opts.length > 0 && asStrings(draft.payload, 'correctOptionIds').length === 0) {
      return 'Câu nghe đã có phương án trắc nghiệm nhưng chưa chọn đáp án đúng — hãy tích chọn đáp án đúng bên dưới rồi bấm "Lưu & xác nhận".';
    }
  }
  if (type === 'IMAGE_BASED') {
    const hasStemImage = Boolean(String(draft.payload.mediaId ?? '').trim());
    const optionImageCount = opts.filter((o) => Boolean(o.imageMediaId?.trim())).length;
    if (!hasStemImage && optionImageCount < 2) {
      return 'Câu nhìn hình cần ảnh đề hoặc ít nhất 2 phương án ảnh — hãy chọn hoặc tải ảnh minh họa bên dưới.';
    }
    if (opts.length > 0 && asStrings(draft.payload, 'correctOptionIds').length === 0) {
      return 'Câu nhìn hình đã có phương án nhưng chưa chọn đáp án đúng — hãy tích chọn đáp án đúng bên dưới rồi bấm "Lưu & xác nhận".';
    }
  }
  return 'Hãy kiểm tra lại nội dung và đáp án máy vừa tách tự động, nếu đã chuẩn hãy bấm "Lưu & xác nhận".';
}
