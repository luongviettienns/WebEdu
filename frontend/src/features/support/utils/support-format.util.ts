import type { Role } from '@/types/user';
import type { SupportTicketStatus } from '../api/support.api';

export const MAX_SUPPORT_IMAGES_PER_MESSAGE = 4;
export const MAX_SUPPORT_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_EXT_RE = /\.(png|jpe?g)$/i;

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

export function validateSupportImageSelection(
  existingCount: number,
  incoming: ReadonlyArray<{ name: string; type: string; size: number }>,
): { validCount: number; error: string | null } {
  if (incoming.length === 0) return { validCount: 0, error: null };
  if (existingCount + incoming.length > MAX_SUPPORT_IMAGES_PER_MESSAGE) {
    return {
      validCount: 0,
      error: `Mỗi lần gửi chỉ được đính kèm tối đa ${MAX_SUPPORT_IMAGES_PER_MESSAGE} ảnh.`,
    };
  }
  for (const file of incoming) {
    const validMime = file.type === 'image/png' || file.type === 'image/jpeg';
    const validExt = ALLOWED_IMAGE_EXT_RE.test(file.name);
    if (!validMime && !validExt) {
      return { validCount: 0, error: `Ảnh "${file.name}" chỉ hỗ trợ định dạng PNG hoặc JPG/JPEG.` };
    }
    if (file.size <= 0 || file.size > MAX_SUPPORT_IMAGE_BYTES) {
      return { validCount: 0, error: `Ảnh "${file.name}" phải khác rỗng và không vượt quá 5MB.` };
    }
  }
  return { validCount: incoming.length, error: null };
}
