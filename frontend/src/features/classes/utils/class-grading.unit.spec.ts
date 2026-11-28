import { expect, test } from '@playwright/test';
import {
  formatPassingScore,
  summarizeClassWeights,
  validateClassGradingInputs,
} from './class-grading.util';

test.describe('class-grading.util', () => {
  test('validates grading weights summing to 100 and passingScore within [0, 10]', () => {
    expect(
      validateClassGradingInputs({
        miniTestWeight: '20',
        midtermWeight: '30',
        finalWeight: '50',
        passingScore: '5',
      }),
    ).toEqual({
      ok: true,
      data: {
        miniTestWeight: 20,
        midtermWeight: 30,
        finalWeight: 50,
        passingScore: 5,
      },
    });

    expect(
      validateClassGradingInputs({
        miniTestWeight: '10',
        midtermWeight: '30',
        finalWeight: '60',
        passingScore: '6,256',
      }),
    ).toEqual({
      ok: true,
      data: {
        miniTestWeight: 10,
        midtermWeight: 30,
        finalWeight: 60,
        passingScore: 6.26,
      },
    });
  });

  test('rejects weights that do not sum to 100 or out-of-range passingScore', () => {
    expect(
      validateClassGradingInputs({
        miniTestWeight: '20',
        midtermWeight: '30',
        finalWeight: '40',
        passingScore: '5',
      }),
    ).toMatchObject({ ok: false, field: 'class-weight-total' });

    expect(
      validateClassGradingInputs({
        miniTestWeight: '20',
        midtermWeight: '30',
        finalWeight: '50',
        passingScore: '10.5',
      }),
    ).toMatchObject({ ok: false, field: 'class-passing-score' });

    expect(
      summarizeClassWeights({
        miniTestWeight: '30',
        midtermWeight: '20',
        finalWeight: '50',
      }),
    ).toEqual({ sum: 100, isValid: true });
  });

  test('formats passingScore cleanly for tenths and hundredths', () => {
    expect(formatPassingScore(5)).toBe('5.0');
    expect(formatPassingScore(5.5)).toBe('5.5');
    expect(formatPassingScore(6.25)).toBe('6.25');
  });
});
