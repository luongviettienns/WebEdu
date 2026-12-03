import { expect, test } from '@playwright/test';
import {
  hasClassScheduleRuleChanged,
  resolveOpenClassStatusByStartDate,
} from './schedule.util';

test.describe('Class schedule auto-status helper', () => {
  test('returns UPCOMING only when startDate is strictly after today VN, and ACTIVE otherwise', () => {
    expect(resolveOpenClassStatusByStartDate('2026-12-01', '2026-11-30')).toBe('UPCOMING');
    expect(resolveOpenClassStatusByStartDate('2026-11-30', '2026-11-30')).toBe('ACTIVE');
    expect(resolveOpenClassStatusByStartDate('2026-11-26', '2026-11-30')).toBe('ACTIVE');
  });

  test('hasClassScheduleRuleChanged ignores weekday order and detects real rule edits', () => {
    const initial = {
      startDate: '2026-11-26',
      totalSessions: 26,
      scheduleDays: [2, 4, 0],
      scheduleStartTime: '20:00',
      scheduleEndTime: '21:30',
    };
    expect(
      hasClassScheduleRuleChanged(initial, {
        startDate: '2026-11-26',
        parsedSessions: 26,
        scheduleDays: [0, 4, 2],
        scheduleStartTime: '20:00',
        scheduleEndTime: '21:30',
      }),
    ).toBe(false);
    expect(
      hasClassScheduleRuleChanged(initial, {
        startDate: '2026-11-26',
        parsedSessions: 27,
        scheduleDays: [2, 4, 0],
        scheduleStartTime: '20:00',
        scheduleEndTime: '21:30',
      }),
    ).toBe(true);
  });
});
