import { BadRequestException } from '@nestjs/common';

export const MAX_QUESTION_POINTS = 1000;

export function isValidQuestionPoints(value: unknown): value is number {
  return typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0.25 &&
    value <= MAX_QUESTION_POINTS &&
    Math.abs(value * 4 - Math.round(value * 4)) < 1e-6;
}

/** Splits `totalPoints` evenly across `count` questions in 0.25 increments with exact sum preservation. */
export function distributeTotalPoints(totalPoints: unknown, count: number): number[] {
  if (!Number.isInteger(count) || count < 1) {
    throw new BadRequestException('Chưa có câu hỏi để chia điểm');
  }
  if (
    typeof totalPoints !== 'number' ||
    !Number.isFinite(totalPoints) ||
    Math.abs(totalPoints * 4 - Math.round(totalPoints * 4)) >= 1e-6
  ) {
    throw new BadRequestException('Tổng điểm phải là số hợp lệ chia hết cho 0.25');
  }
  const minTotal = Number((count * 0.25).toFixed(2));
  const maxTotal = count * MAX_QUESTION_POINTS;
  if (totalPoints < minTotal - 1e-6) {
    throw new BadRequestException(`Tổng điểm tối thiểu cho ${count} câu là ${minTotal} điểm (0.25 điểm/câu)`);
  }
  if (totalPoints > maxTotal + 1e-6) {
    throw new BadRequestException(`Tổng điểm tối đa cho ${count} câu là ${maxTotal} điểm`);
  }
  const units = Math.round(totalPoints * 4);
  const baseUnits = Math.floor(units / count);
  const remainder = units % count;
  return Array.from({ length: count }, (_, idx) => {
    const qUnits = idx >= count - remainder ? baseUnits + 1 : baseUnits;
    return Number((qUnits * 0.25).toFixed(2));
  });
}
