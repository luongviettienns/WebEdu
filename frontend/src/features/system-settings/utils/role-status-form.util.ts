import { calculateAgeInVnTimezone } from '@/lib/utils/date';
import { STATUS_LABELS, type Role, type UserStatus } from '@/types/user';

export interface StatusOptionItem {
  value: UserStatus;
  label: string;
}

export function validateAdultStudentDob(
  dateOfBirth: string,
  referenceInstant: Date = new Date(),
): string | null {
  const trimmed = dateOfBirth.trim();
  if (!trimmed) {
    return 'Vui lòng nhập ngày sinh của học viên';
  }
  const age = calculateAgeInVnTimezone(trimmed, referenceInstant);
  if (age === null) {
    return 'Ngày sinh học viên không hợp lệ';
  }
  if (age < 16) {
    return 'Chỉ gán trực tiếp vai trò Học viên cho người từ 16 tuổi trở lên; dưới 16 tuổi cần đăng ký qua xác nhận phụ huynh';
  }
  return null;
}

export function resolveStatusOptionsForRoles(
  roles: readonly Role[],
  hasEnrollmentHistory: boolean,
): StatusOptionItem[] {
  const hasStudent = roles.includes('STUDENT');
  const isPureStudent = roles.length === 1 && roles[0] === 'STUDENT';
  const allowed: UserStatus[] = [];

  if (!isPureStudent || hasEnrollmentHistory) {
    allowed.push('ACTIVE');
  }
  if (hasStudent && !hasEnrollmentHistory) {
    allowed.push('PENDING_CLASS');
  }
  allowed.push('INACTIVE');

  return allowed.map((value) => ({ value, label: STATUS_LABELS[value] }));
}

export function syncStatusForRoleSelection(
  nextRoles: readonly Role[],
  currentStatus: UserStatus,
  hasEnrollmentHistory: boolean,
): UserStatus {
  const options = resolveStatusOptionsForRoles(nextRoles, hasEnrollmentHistory);
  if (options.some((opt) => opt.value === currentStatus)) {
    return currentStatus;
  }
  return options[0]?.value ?? 'ACTIVE';
}
