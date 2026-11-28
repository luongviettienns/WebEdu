import { BadRequestException } from '@nestjs/common';
import { AcademicLevel } from '@prisma/client';

export const DEFAULT_MINI_TEST_WEIGHT = 20;
export const DEFAULT_MIDTERM_WEIGHT = 30;
export const DEFAULT_FINAL_WEIGHT = 50;
export const DEFAULT_PASSING_SCORE = 5;

export interface GradingConfig {
  miniTestWeight: number;
  midtermWeight: number;
  finalWeight: number;
  passingScore: number;
}

export const ACADEMIC_LEVEL_LABELS: Record<AcademicLevel, string> = {
  [AcademicLevel.HSK1]: 'HSK 1',
  [AcademicLevel.HSK2]: 'HSK 2',
  [AcademicLevel.HSK3]: 'HSK 3',
  [AcademicLevel.HSK4]: 'HSK 4',
  [AcademicLevel.BASIC_COMMUNICATION]: 'Giao tiếp cơ bản',
};

export const ACADEMIC_LEVEL_SORT_ORDER: Record<AcademicLevel, number> = {
  [AcademicLevel.HSK1]: 1,
  [AcademicLevel.HSK2]: 2,
  [AcademicLevel.HSK3]: 3,
  [AcademicLevel.HSK4]: 4,
  [AcademicLevel.BASIC_COMMUNICATION]: 5,
};

export function getAcademicLevelLabel(level: AcademicLevel): string {
  return ACADEMIC_LEVEL_LABELS[level] ?? level;
}

export function validateGradingConfig(input: GradingConfig): GradingConfig {
  const { miniTestWeight, midtermWeight, finalWeight, passingScore } = input;
  const weights = [miniTestWeight, midtermWeight, finalWeight];
  if (weights.some((w) => !Number.isInteger(w) || w < 0 || w > 100)) {
    throw new BadRequestException(
      'Tỷ trọng điểm kiểm tra ngắn, giữa kỳ và cuối khóa phải là số nguyên từ 0 đến 100%',
    );
  }
  if (miniTestWeight + midtermWeight + finalWeight !== 100) {
    throw new BadRequestException(
      'Tổng tỷ trọng điểm (Kiểm tra ngắn + Giữa kỳ + Cuối khóa) phải bằng 100%',
    );
  }
  if (
    typeof passingScore !== 'number' ||
    !Number.isFinite(passingScore) ||
    passingScore < 0 ||
    passingScore > 10
  ) {
    throw new BadRequestException('Điểm đạt phải nằm trong khoảng từ 0 đến 10');
  }
  return {
    miniTestWeight,
    midtermWeight,
    finalWeight,
    passingScore: Math.round(passingScore * 100) / 100,
  };
}
