import { expect, test } from '@playwright/test';
import { getFarSessionDateWarning } from './session-date-guard.util';

test.describe('Session far-date guard helper', () => {
  test('allows dates within 30 days before start and 60 days after expectedEndDate', () => {
    const refs = { startDate: '2026-11-26', expectedEndDate: '2027-01-24' };
    expect(getFarSessionDateWarning('2026-10-27', refs)).toBeNull();
    expect(getFarSessionDateWarning('2026-12-15', refs)).toBeNull();
    expect(getFarSessionDateWarning('2027-03-25', refs)).toBeNull();
  });

  test('warns when date is > 30 days before startDate', () => {
    const warning = getFarSessionDateWarning('2026-10-20', {
      startDate: '2026-11-26',
      expectedEndDate: '2027-01-24',
    });
    expect(warning).toMatch(/20\/10\/2026/);
    expect(warning).toMatch(/26\/11\/2026/);
  });

  test('warns when date is > 60 days after expectedEndDate (e.g. typo year 2027-11-26)', () => {
    const warning = getFarSessionDateWarning('2027-11-26', {
      startDate: '2026-11-26',
      expectedEndDate: '2027-01-24',
    });
    expect(warning).toMatch(/26\/11\/2027/);
    expect(warning).toMatch(/24\/01\/2027/);
  });

  test('falls back to originalSessionDate when expectedEndDate is missing', () => {
    const warning = getFarSessionDateWarning('2027-11-26', {
      originalSessionDate: '2026-11-26',
    });
    expect(warning).toMatch(/26\/11\/2026/);
  });
});
