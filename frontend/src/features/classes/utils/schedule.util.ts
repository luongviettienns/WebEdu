import type { ClassStatus } from '@/features/classes/api/classes.api';
import { getTodayVnIsoDate } from '@/lib/utils/date';

export { getTodayVnIsoDate };

export const WEEKDAY_OPTIONS: ReadonlyArray<{
  value: number;
  label: string;
}> = [
  { value: 1, label: 'Thứ 2' },
  { value: 2, label: 'Thứ 3' },
  { value: 3, label: 'Thứ 4' },
  { value: 4, label: 'Thứ 5' },
  { value: 5, label: 'Thứ 6' },
  { value: 6, label: 'Thứ 7' },
  { value: 0, label: 'Chủ nhật' },
];

export const QUICK_SCHEDULE_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  days: readonly number[];
}> = [
  { id: '2-4-6', label: 'T2 - T4 - T6', days: [1, 3, 5] },
  { id: '3-5-7', label: 'T3 - T5 - T7', days: [2, 4, 6] },
  { id: '3-5-0', label: 'T3 - T5 - CN', days: [2, 4, 0] },
  { id: '7-0', label: 'T7 - CN', days: [6, 0] },
];

export const CLASS_STATUS_LABELS: Record<ClassStatus, string> = {
  UPCOMING: 'Sắp mở',
  ACTIVE: 'Đang học',
  COMPLETED: 'Đã kết thúc',
  ARCHIVED: 'Lưu trữ',
};

export const MAX_CLASS_TOTAL_SESSIONS = 200;

export function formatClassStatusLabel(status: ClassStatus): string {
  return CLASS_STATUS_LABELS[status] ?? status;
}

export function resolveOpenClassStatusByStartDate(
  startDate: string,
  todayIso: string = getTodayVnIsoDate(),
): 'UPCOMING' | 'ACTIVE' {
  const trimmed = startDate.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed) && trimmed > todayIso) {
    return 'UPCOMING';
  }
  return 'ACTIVE';
}

export function hasClassScheduleRuleChanged(
  initial: {
    startDate: string;
    totalSessions: number;
    scheduleDays: readonly number[];
    scheduleStartTime: string;
    scheduleEndTime: string;
  },
  current: {
    startDate: string;
    parsedSessions: number;
    scheduleDays: readonly number[];
    scheduleStartTime: string;
    scheduleEndTime: string;
  },
): boolean {
  if (
    initial.startDate !== current.startDate ||
    initial.totalSessions !== current.parsedSessions ||
    initial.scheduleStartTime !== current.scheduleStartTime ||
    initial.scheduleEndTime !== current.scheduleEndTime ||
    initial.scheduleDays.length !== current.scheduleDays.length
  ) {
    return true;
  }
  const initDays = [...initial.scheduleDays].sort((a, b) => a - b);
  const currDays = [...current.scheduleDays].sort((a, b) => a - b);
  return initDays.some((day, idx) => day !== currDays[idx]);
}

export function validateClassFormInput(input: {
  code: string;
  level: string;
  teacherId: string;
  scheduleDays: readonly number[];
  scheduleStartTime: string;
  scheduleEndTime: string;
  startDate: string;
  parsedSessions: number;
  /** Khi đổi giáo viên: ngày GV mới nhận lớp (không được ở tương lai - chưa hỗ trợ lên lịch). */
  teacherAssignedFrom?: string;
  todayIso?: string;
}): { field: string; message: string } | null {
  if (!/^[A-Z0-9_.-]{2,20}$/.test(input.code)) {
    return { field: 'class-code', message: 'Mã lớp học phải từ 2 đến 20 ký tự (chữ in hoa, số, dấu chấm, gạch ngang hoặc gạch dưới)' };
  }
  if (!input.level) {
    return { field: 'class-level', message: 'Vui lòng chọn cấp độ lớp học' };
  }
  if (input.scheduleDays.length === 0) {
    return { field: 'class-schedule-days', message: 'Vui lòng chọn ít nhất 1 ngày học trong tuần' };
  }
  if (
    !input.scheduleStartTime ||
    !input.scheduleEndTime ||
    input.scheduleStartTime >= input.scheduleEndTime
  ) {
    return {
      field: input.scheduleStartTime ? 'class-end-time' : 'class-start-time',
      message: 'Khung giờ học không hợp lệ (giờ kết thúc phải sau giờ bắt đầu)',
    };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)) {
    return { field: 'class-start-date', message: 'Ngày khai giảng không hợp lệ' };
  }
  if (
    !Number.isInteger(input.parsedSessions) ||
    input.parsedSessions < 1 ||
    input.parsedSessions > MAX_CLASS_TOTAL_SESSIONS
  ) {
    return { field: 'class-total-sessions', message: 'Tổng số buổi phải là số nguyên từ 1 đến 200 buổi' };
  }
  if (!input.teacherId) {
    return { field: 'class-teacher', message: 'Vui lòng chọn giáo viên phụ trách lớp' };
  }
  if (input.teacherAssignedFrom !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.teacherAssignedFrom)) {
      return { field: 'teacher-assigned-from', message: 'Ngày nhận lớp của giáo viên mới không hợp lệ' };
    }
    if (input.teacherAssignedFrom > (input.todayIso ?? getTodayVnIsoDate())) {
      return { field: 'teacher-assigned-from', message: 'Chưa hỗ trợ lên lịch bàn giao giáo viên vào ngày tương lai: vui lòng chọn hôm nay hoặc ngày đã qua' };
    }
  }
  return null;
}
