import { BadRequestException } from '@nestjs/common';
import { AcademicLevel } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import {
  ACADEMIC_LEVEL_SORT_ORDER,
  DEFAULT_FINAL_WEIGHT,
  DEFAULT_MIDTERM_WEIGHT,
  DEFAULT_MINI_TEST_WEIGHT,
  DEFAULT_PASSING_SCORE,
  getAcademicLevelLabel,
  validateGradingConfig,
} from './academic-level.util.js';

describe('academic-level.util', () => {
  it('maps AcademicLevel labels and sort orders for all 5 levels', () => {
    expect(getAcademicLevelLabel(AcademicLevel.HSK1)).toBe('HSK 1');
    expect(getAcademicLevelLabel(AcademicLevel.HSK2)).toBe('HSK 2');
    expect(getAcademicLevelLabel(AcademicLevel.HSK3)).toBe('HSK 3');
    expect(getAcademicLevelLabel(AcademicLevel.HSK4)).toBe('HSK 4');
    expect(getAcademicLevelLabel(AcademicLevel.BASIC_COMMUNICATION)).toBe('Giao tiếp cơ bản');
    expect(ACADEMIC_LEVEL_SORT_ORDER[AcademicLevel.HSK1]).toBeLessThan(
      ACADEMIC_LEVEL_SORT_ORDER[AcademicLevel.BASIC_COMMUNICATION],
    );
  });

  it('validates grading config with default and custom totals summing to 100', () => {
    expect(
      validateGradingConfig({
        miniTestWeight: DEFAULT_MINI_TEST_WEIGHT,
        midtermWeight: DEFAULT_MIDTERM_WEIGHT,
        finalWeight: DEFAULT_FINAL_WEIGHT,
        passingScore: DEFAULT_PASSING_SCORE,
      }),
    ).toEqual({
      miniTestWeight: 20,
      midtermWeight: 30,
      finalWeight: 50,
      passingScore: 5,
    });

    expect(
      validateGradingConfig({
        miniTestWeight: 10,
        midtermWeight: 30,
        finalWeight: 60,
        passingScore: 6.256,
      }),
    ).toEqual({
      miniTestWeight: 10,
      midtermWeight: 30,
      finalWeight: 60,
      passingScore: 6.26,
    });
  });

  it('rejects weights that are negative, non-integer, or do not sum to 100', () => {
    expect(() =>
      validateGradingConfig({
        miniTestWeight: 20,
        midtermWeight: 30,
        finalWeight: 40,
        passingScore: 5,
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      validateGradingConfig({
        miniTestWeight: -10,
        midtermWeight: 50,
        finalWeight: 60,
        passingScore: 5,
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      validateGradingConfig({
        miniTestWeight: 20.5,
        midtermWeight: 29.5,
        finalWeight: 50,
        passingScore: 5,
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects passingScore outside [0, 10]', () => {
    expect(() =>
      validateGradingConfig({
        miniTestWeight: 20,
        midtermWeight: 30,
        finalWeight: 50,
        passingScore: -0.1,
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      validateGradingConfig({
        miniTestWeight: 20,
        midtermWeight: 30,
        finalWeight: 50,
        passingScore: 10.1,
      }),
    ).toThrow(BadRequestException);
  });
});
