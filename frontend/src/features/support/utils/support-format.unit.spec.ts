import { expect, test } from '@playwright/test';
import { getNotificationCategoryMeta } from '@/features/notifications/utils/notification-time.util';
import {
  getSupportReplyStateLabel,
  getSupportRoleLabel,
  getSupportStatusMeta,
  isStaffRole,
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
