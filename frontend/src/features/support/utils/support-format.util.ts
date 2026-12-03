import type { Role } from '@/types/user';
import type { SupportTicketStatus } from '../api/support.api';

export function getSupportStatusMeta(status: SupportTicketStatus): {
  label: string;
  tone: 'amber' | 'jade';
} {
  return status === 'RESOLVED'
    ? { label: 'Đã xử lý', tone: 'jade' }
    : { label: 'Chờ xử lý', tone: 'amber' };
}

export function getSupportRoleLabel(role: Role): string {
  switch (role) {
    case 'SUPERADMIN':
      return 'Superadmin';
    case 'ADMIN':
      return 'Quản trị viên';
    case 'TEACHER':
      return 'Giáo viên';
    case 'STUDENT':
      return 'Học viên';
  }
}

export function isStaffRole(role: Role | null | undefined): boolean {
  return role === 'ADMIN' || role === 'SUPERADMIN';
}

export function getSupportReplyStateLabel(
  status: SupportTicketStatus,
  lastRepliedByRole: Role | null,
): string {
  if (status === 'RESOLVED') return 'Đã đóng xử lý';
  if (isStaffRole(lastRepliedByRole)) return 'Đã phản hồi';
  return 'Chờ quản trị phản hồi';
}
