import { expect, test } from '@playwright/test';
import { resolveOpenClassStatusByStartDate } from './schedule.util';

test.describe('Class schedule auto-status helper', () => {
  test('returns UPCOMING only when startDate is strictly after today VN, and ACTIVE otherwise', () => {
    expect(resolveOpenClassStatusByStartDate('2026-12-01', '2026-11-30')).toBe('UPCOMING');
    expect(resolveOpenClassStatusByStartDate('2026-11-30', '2026-11-30')).toBe('ACTIVE');
    expect(resolveOpenClassStatusByStartDate('2026-11-26', '2026-11-30')).toBe('ACTIVE');
  });
});
