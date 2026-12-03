import { expect, test } from '@playwright/test';
import { getNotificationCategoryMeta } from '@/features/notifications/utils/notification-time.util';
import {
  getSupportReplyStateLabel,
  getSupportRoleLabel,
  getSupportStatusMeta,
  isStaffRole,
  MAX_SUPPORT_IMAGE_BYTES,
  validateSupportImageSelection,
} from './support-format.util';

test('support-format helpers render Vietnamese status, role, and reply labels accurately', () => {
  expect(getSupportStatusMeta('OPEN')).toEqual({ label: 'Chờ xử lý', tone: 'amber' });
  expect(getSupportStatusMeta('RESOLVED')).toEqual({ label: 'Đã xử lý', tone: 'jade' });

  expect(getSupportRoleLabel('STUDENT')).toBe('Học viên');
  expect(getSupportRoleLabel('TEACHER')).toBe('Giáo viên');
  expect(getSupportRoleLabel('ADMIN')).toBe('Quản trị viên');
  expect(getSupportRoleLabel('SUPERADMIN')).toBe('Superadmin');

  expect(isStaffRole('ADMIN')).toBe(true);
  expect(isStaffRole('SUPERADMIN')).toBe(true);
  expect(isStaffRole('STUDENT')).toBe(false);

  expect(getSupportReplyStateLabel('OPEN', 'STUDENT')).toBe('Chờ quản trị phản hồi');
  expect(getSupportReplyStateLabel('OPEN', 'ADMIN')).toBe('Đã phản hồi');
  expect(getSupportReplyStateLabel('RESOLVED', 'STUDENT')).toBe('Đã đóng xử lý');
});

test('notification category maps support notification types cleanly', () => {
  expect(getNotificationCategoryMeta('SUPPORT_TICKET_RECEIVED').label).toBe('Hỗ trợ');
  expect(getNotificationCategoryMeta('SUPPORT_REPLY_RECEIVED').label).toBe('Hỗ trợ');
});

test('validateSupportImageSelection enforces PNG/JPG, 5MB cap, and max 4 images', () => {
  expect(
    validateSupportImageSelection(0, [
      { name: 'a.png', type: 'image/png', size: 1024 },
      { name: 'b.jpg', type: 'image/jpeg', size: 2048 },
    ]),
  ).toEqual({ validCount: 2, error: null });

  expect(
    validateSupportImageSelection(3, [
      { name: 'c.png', type: 'image/png', size: 100 },
      { name: 'd.png', type: 'image/png', size: 100 },
    ]).error,
  ).toContain('tối đa 4 ảnh');

  expect(
    validateSupportImageSelection(0, [{ name: 'bad.svg', type: 'image/svg+xml', size: 100 }]).error,
  ).toContain('PNG hoặc JPG');

  expect(
    validateSupportImageSelection(0, [
      { name: 'big.jpg', type: 'image/jpeg', size: MAX_SUPPORT_IMAGE_BYTES + 1 },
    ]).error,
  ).toContain('5MB');
});
