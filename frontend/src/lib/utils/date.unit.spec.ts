import { expect, test } from '@playwright/test';
import { formatDateDdMmYyyy, formatDateTimeVn } from './date';

test.describe('VN date formatting helpers', () => {
  test('formatDateDdMmYyyy formats YYYY-MM-DD and ISO timestamps to dd/mm/yyyy', () => {
    expect(formatDateDdMmYyyy('2027-01-24')).toBe('24/01/2027');
    expect(formatDateDdMmYyyy('2026-12-03T10:15:00.000Z')).toBe('03/12/2026');
    expect(formatDateDdMmYyyy(null)).toBe('—');
    expect(formatDateDdMmYyyy('')).toBe('—');
  });

  test('formatDateDdMmYyyy preserves pre-formatted dd/mm/yyyy strings without mm/dd rollover', () => {
    expect(formatDateDdMmYyyy('03/12/2026')).toBe('03/12/2026');
    expect(formatDateDdMmYyyy('03/12/2026 14:30')).toBe('03/12/2026');
    expect(formatDateDdMmYyyy('24/01/2027 20:00:00')).toBe('24/01/2027');
  });

  test('formatDateTimeVn formats ISO timestamps and preserves pre-formatted dd/mm/yyyy HH:mm strings', () => {
    expect(formatDateTimeVn('2026-12-03T07:15:30.000Z')).toBe('03/12/2026 14:15');
    expect(formatDateTimeVn('2026-12-03T07:15:30.000Z', true)).toBe('03/12/2026 14:15:30');
    expect(formatDateTimeVn('03/12/2026 14:15')).toBe('03/12/2026 14:15');
    expect(formatDateTimeVn('03/12/2026 14:15:30')).toBe('03/12/2026 14:15');
    expect(formatDateTimeVn('03/12/2026 14:15:30', true)).toBe('03/12/2026 14:15:30');
    expect(formatDateTimeVn(undefined)).toBe('—');
  });
});
