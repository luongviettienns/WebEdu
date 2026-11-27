import { expect, test } from '@playwright/test';
import {
  resolveStatusOptionsForRoles,
  syncStatusForRoleSelection,
  validateAdultStudentDob,
} from './role-status-form.util';

test('validateAdultStudentDob rejects empty, invalid, and under-16 birth dates and accepts >= 16', () => {
  expect(validateAdultStudentDob('')).toContain('ngày sinh');
  expect(validateAdultStudentDob('not-a-date')).toContain('không hợp lệ');
  expect(validateAdultStudentDob('2015-05-10', new Date('2026-11-27T00:00:00Z'))).toContain('16 tuổi');
  expect(validateAdultStudentDob('2010-11-27', new Date('2026-11-27T00:00:00Z'))).toBeNull();
});

test('resolveStatusOptionsForRoles exposes PENDING_CLASS when student has no enrollment history and omits ACTIVE for pure un-enrolled student', () => {
  const pureUnenrolled = resolveStatusOptionsForRoles(['STUDENT'], false);
  expect(pureUnenrolled.map((o) => o.value)).toEqual(['PENDING_CLASS', 'INACTIVE']);

  const pureEnrolled = resolveStatusOptionsForRoles(['STUDENT'], true);
  expect(pureEnrolled.map((o) => o.value)).toEqual(['ACTIVE', 'INACTIVE']);

  const dualUnenrolled = resolveStatusOptionsForRoles(['ADMIN', 'STUDENT'], false);
  expect(dualUnenrolled.map((o) => o.value)).toEqual(['ACTIVE', 'PENDING_CLASS', 'INACTIVE']);

  const staffOnly = resolveStatusOptionsForRoles(['TEACHER'], false);
  expect(staffOnly.map((o) => o.value)).toEqual(['ACTIVE', 'INACTIVE']);
});

test('syncStatusForRoleSelection keeps status valid across role transitions', () => {
  // Demoting [ADMIN, STUDENT] (no enrollment, ACTIVE) -> [STUDENT] switches to PENDING_CLASS
  expect(syncStatusForRoleSelection(['STUDENT'], 'ACTIVE', false)).toBe('PENDING_CLASS');
  // Removing STUDENT from PENDING_CLASS user switches to ACTIVE
  expect(syncStatusForRoleSelection(['TEACHER'], 'PENDING_CLASS', false)).toBe('ACTIVE');
  // Enrolled pure student cannot be PENDING_CLASS
  expect(syncStatusForRoleSelection(['STUDENT'], 'PENDING_CLASS', true)).toBe('ACTIVE');
  // Preserves INACTIVE across transitions
  expect(syncStatusForRoleSelection(['STUDENT'], 'INACTIVE', false)).toBe('INACTIVE');
});
