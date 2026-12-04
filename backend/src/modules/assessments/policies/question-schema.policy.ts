import { BadRequestException, Injectable } from '@nestjs/common';
import { QuestionType } from '@prisma/client';
import { isMultipleChoiceOptionPayload } from '../../assignments/policies/submission-payload.util.js';
import { canBuildNormalizedOrdering } from '../../grading/policies/answer-normalizer.policy.js';
import { isValidQuestionPoints } from './question-points.policy.js';

type Option = { id: string; text: string; imageMediaId?: string };

const trimmed = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

function optionsOf(payload: Record<string, unknown>): Option[] {
  return Array.isArray(payload.options)
    ? (payload.options as Option[]).filter((o) => typeof o?.id === 'string')
    : [];
}

@Injectable()
export class QuestionSchemaPolicy {
  hasOwnMediaId(payload: unknown): boolean {
    return (
      typeof payload === 'object' &&
      payload !== null &&
      !Array.isArray(payload) &&
      trimmed((payload as Record<string, unknown>).mediaId).length > 0
    );
  }

  canClearListeningReviewWithSectionAudio(q: {
    type: QuestionType;
    prompt: string;
    points: number;
    payload: unknown;
  }): boolean {
    if (q.type !== QuestionType.LISTENING || !q.prompt.trim() || !isValidQuestionPoints(q.points)) {
      return false;
    }
    try {
      this.validatePayload(q.type, q.payload, { hasSectionAudio: true });
      return true;
    } catch {
      return false;
    }
  }

  validatePayload(
    type: QuestionType,
    payload: unknown,
    ctx?: { hasSectionAudio?: boolean },
  ): void {
    if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
      throw new BadRequestException('payload phải là object hợp lệ');
    }
    const p = payload as Record<string, unknown>;
    if (JSON.stringify(p).length > 32_768) {
      throw new BadRequestException('payload vượt quá 32KB');
    }
    switch (type) {
      case QuestionType.SINGLE_CHOICE:
        this.validateChoice(optionsOf(p), p, 1, true);
        return;
      case QuestionType.MULTIPLE_CHOICE:
        this.validateChoice(optionsOf(p), p, 2, true);
        return;
      case QuestionType.FILL_BLANK: {
        const answers = Array.isArray(p.acceptedAnswers)
          ? (p.acceptedAnswers as unknown[]).filter((a) => typeof a === 'string' && a.trim())
          : [];
        if (answers.length === 0) throw new BadRequestException('Câu điền từ cần ít nhất 1 đáp án chấp nhận');
        this.assertOptionalBoolean(p.caseSensitive, 'caseSensitive phải là boolean');
        this.assertOptionalBoolean(p.pinyinSensitive, 'pinyinSensitive phải là boolean');
        return;
      }
      case QuestionType.ORDERING: {
        const tokens = Array.isArray(p.tokens)
          ? (p.tokens as unknown[]).filter((t): t is string => typeof t === 'string' && !!t.trim())
          : [];
        if (tokens.length < 2) throw new BadRequestException('Câu sắp xếp cần ít nhất 2 mảnh từ');
        if (typeof p.correctSentence !== 'string' || !p.correctSentence.trim()) {
          throw new BadRequestException('Câu sắp xếp cần nhập câu đáp án đúng');
        }
        const preserveCase = p.caseSensitive === true || p.pinyinSensitive === true;
        if (!canBuildNormalizedOrdering(tokens, p.correctSentence, { preserveCase })) {
          throw new BadRequestException('Câu đúng phải ghép được từ tất cả mảnh từ. Hãy nhập các mảnh theo thứ tự đáp án nếu cần');
        }
        return;
      }
      case QuestionType.ESSAY: {
        this.assertOptionalIntRange(p.maxLength, 1, 50_000, 'Giới hạn ký tự phải là số nguyên từ 1 đến 50000');
        this.assertOptionalString(p.sampleAnswer, 'Đáp án mẫu phải là chuỗi');
        this.assertOptionalString(p.rubric, 'Rubric phải là chuỗi');
        if (p.mediaId !== undefined && p.mediaId !== null && typeof p.mediaId !== 'string') {
          throw new BadRequestException('mediaId không hợp lệ');
        }
        this.assertOptionalIntRange(p.maxListens, 1, 20, 'Số lần nghe tối đa phải là số nguyên từ 1 đến 20');
        if (p.maxListens !== undefined && p.maxListens !== null && !trimmed(p.mediaId)) {
          throw new BadRequestException('Chỉ đặt số lần nghe tối đa khi đã gắn file nghe');
        }
        return;
      }
      case QuestionType.LISTENING: {
        if (p.mediaId !== undefined && p.mediaId !== null && typeof p.mediaId !== 'string') {
          throw new BadRequestException('Dạng câu này yêu cầu mediaId');
        }
        if (!trimmed(p.mediaId) && !ctx?.hasSectionAudio) {
          throw new BadRequestException('Dạng câu này yêu cầu mediaId');
        }
        this.assertOptionalIntRange(p.maxListens, 1, 20, 'Số lần nghe tối đa phải là số nguyên từ 1 đến 20');
        this.assertOptionalBoolean(p.multiple, 'multiple phải là boolean');
        const options = optionsOf(p);
        const hasOptionContent = options.some((o) => trimmed(o.text) || trimmed(o.imageMediaId));
        if (options.length > 0 && !hasOptionContent) {
          throw new BadRequestException(
            'Vui lòng nhập nội dung phương án hoặc xóa hết phương án để dùng dạng nghe - chép',
          );
        }
        if (hasOptionContent) {
          const allowMultiple =
            p.multiple === true || (p.multiple === undefined && isMultipleChoiceOptionPayload(p));
          this.validateChoice(options, p, allowMultiple ? 2 : 1, true);
        } else {
          this.assertOptionalBoolean(p.caseSensitive, 'caseSensitive phải là boolean');
          this.assertOptionalBoolean(p.pinyinSensitive, 'pinyinSensitive phải là boolean');
          if (
            p.acceptedAnswers !== undefined &&
            p.acceptedAnswers !== null &&
            (!Array.isArray(p.acceptedAnswers) ||
              p.acceptedAnswers.some((item) => typeof item !== 'string'))
          ) {
            throw new BadRequestException('acceptedAnswers phải là mảng chuỗi');
          }
        }
        return;
      }
      case QuestionType.IMAGE_BASED: {
        this.assertOptionalString(p.caption, 'Chú thích ảnh phải là chuỗi');
        this.assertOptionalBoolean(p.multiple, 'multiple phải là boolean');
        const options = optionsOf(p);
        const stem = trimmed(p.mediaId);
        const optionImages = options.filter((o) => trimmed(o.imageMediaId));
        if (!stem && optionImages.length < 2) {
          throw new BadRequestException('Câu kèm hình cần ảnh đề hoặc ít nhất 2 phương án ảnh');
        }
        const hasOptionContent = options.some((o) => trimmed(o.text) || trimmed(o.imageMediaId));
        if (hasOptionContent) {
          const allowMultiple =
            p.multiple === true || (p.multiple === undefined && isMultipleChoiceOptionPayload(p));
          this.validateChoice(options, p, allowMultiple ? 2 : 1, true);
        }
        return;
      }
    }
  }

  private assertOptionalBoolean(value: unknown, message: string): void {
    if (value === undefined || value === null) return;
    if (typeof value !== 'boolean') {
      throw new BadRequestException(message);
    }
  }

  private assertOptionalIntRange(value: unknown, min: number, max: number, message: string): void {
    if (value === undefined || value === null) return;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
      throw new BadRequestException(message);
    }
  }

  private assertOptionalString(value: unknown, message: string): void {
    if (value === undefined || value === null) return;
    if (typeof value !== 'string') {
      throw new BadRequestException(message);
    }
  }

  private validateChoice(
    options: Option[],
    p: Record<string, unknown>,
    minCorrect: number,
    requireContent: boolean,
  ): void {
    if (options.length < 2 || options.length > 8) {
      throw new BadRequestException('Trắc nghiệm cần 2–8 phương án');
    }
    if (requireContent && options.some((o) => !trimmed(o.text) && !trimmed(o.imageMediaId))) {
      throw new BadRequestException('Mỗi phương án cần có nội dung hoặc ảnh');
    }
    const optionIds = options.map((o) => o.id);
    if (new Set(optionIds).size !== optionIds.length) {
      throw new BadRequestException('Phương án không được trùng id');
    }
    const correct = Array.isArray(p.correctOptionIds) ? (p.correctOptionIds as unknown[]) : [];
    const ids = new Set(optionIds);
    const valid = correct.filter((c) => typeof c === 'string' && ids.has(c));
    if (new Set(valid).size !== valid.length) {
      throw new BadRequestException('correctOptionIds không được trùng');
    }
    if (valid.length !== correct.length || valid.length < minCorrect || valid.length > options.length) {
      throw new BadRequestException('correctOptionIds phải trỏ tới phương án hợp lệ');
    }
    if (minCorrect === 1 && valid.length !== 1) {
      throw new BadRequestException('Trắc nghiệm 1 đáp án chỉ chọn đúng 1 phương án');
    }
    if (minCorrect > 1 && valid.length < 2) {
      throw new BadRequestException('Trắc nghiệm nhiều đáp án cần chọn ít nhất 2 đáp án đúng');
    }
  }
}
