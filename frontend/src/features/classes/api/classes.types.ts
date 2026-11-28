import type { AcademicLevel } from '@/lib/academic-level';

export type ClassStatus = 'UPCOMING' | 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';
export type EnrollmentStatus = 'ACTIVE' | 'TRANSFERRED' | 'DROPPED' | 'COMPLETED';
export type ClassAccessMode = 'FULL' | 'READ_ONLY';

export interface TeacherOptionItem {
  id: string;
  fullName: string;
  email: string;
  activeClassesCount?: number;
}

export interface ClassTeacherSummary {
  id: string;
  fullName: string;
  email: string;
  phone: string;
}
export type ClassTeacherSummaryDto = ClassTeacherSummary;

export interface ClassTeacherHistoryItem {
  id: string;
  teacherId: string;
  teacherName: string;
  teacherEmail: string;
  assignedFrom: string;
  assignedTo: string | null;
  changedById: string | null;
  changedByName: string | null;
  reason: string | null;
  createdAt: string;
}
export type ClassTeacherHistoryItemDto = ClassTeacherHistoryItem;

export interface ClassEnrollmentItem {
  id: string;
  studentId: string;
  studentFullName: string;
  studentEmail: string | null;
  studentPhone: string | null;
  status: EnrollmentStatus;
  enrolledDate: string;
  leftDate: string | null;
  reason: string | null;
  absencesCount?: number | null;
}
export type ClassEnrollmentItemDto = ClassEnrollmentItem;

export interface ClassNextSessionDto {
  id: string;
  sessionNumber: number | null;
  sessionDate: string;
  weekdayLabel: string;
  startTime: string;
  endTime: string;
  isMakeup: boolean;
}

export interface ClassItem {
  id: string;
  code: string;
  status: ClassStatus;
  level: AcademicLevel;
  levelLabel: string;
  miniTestWeight: number;
  midtermWeight: number;
  finalWeight: number;
  passingScore: number;
  teacherId: string;
  teacher: ClassTeacherSummary;
  scheduleDays: number[];
  scheduleStartTime: string;
  scheduleEndTime: string;
  scheduleText: string;
  startDate: string;
  totalSessions: number;
  completedSessionsCount?: number;
  remainingSessionsCount: number;
  progressPercent: number;
  nextSession: ClassNextSessionDto | null;
  isStartDateLocked?: boolean;
  expectedEndDate: string | null;
  actualEndDate: string | null;
  closedReason: string | null;
  closedAt: string | null;
  notes: string | null;
  activeStudentsCount: number;
  totalEnrollmentsCount: number;
  scheduleConflictWarning?: string | null;
  createdAt: string;
  updatedAt: string;
}
export type ClassItemDto = ClassItem;

export type ClassEffectiveRole = 'ADMIN' | 'TEACHER';

/** Quyền thao tác thực tế do Backend tính cho người xem; Frontend chỉ hiển thị theo đây. */
export interface ClassCapabilities {
  canEditClass: boolean;
  canManageEnrollments: boolean;
  canComplete: boolean;
  canReopen: boolean;
}

export interface ClassReopenSummary {
  restoredStudentsCount: number;
  skippedStudentsCount: number;
  restoredSessionsCount?: number;
}

export interface ClassDetail extends ClassItem {
  accessMode: ClassAccessMode;
  effectiveRole: ClassEffectiveRole;
  capabilities: ClassCapabilities;
  scheduledSessionsCount?: number;
  reopenSummary?: ClassReopenSummary;
  enrollments: ClassEnrollmentItem[];
  teacherHistory: ClassTeacherHistoryItem[];
}
export type ClassDetailDto = ClassDetail;

export interface PaginatedClassesResponse {
  items: ClassItem[];
  total: number;
  page: number;
  limit: number;
  totalPages?: number;
}

export interface ListClassesParams {
  search?: string;
  level?: AcademicLevel;
  teacherId?: string;
  excludeClassId?: string;
  status?: ClassStatus;
  includeEnded?: boolean;
  page?: number;
  limit?: number;
}

export interface CreateClassPayload {
  code: string;
  level: AcademicLevel;
  teacherId: string;
  miniTestWeight?: number;
  midtermWeight?: number;
  finalWeight?: number;
  passingScore?: number;
  scheduleDays: number[];
  scheduleStartTime: string;
  scheduleEndTime: string;
  startDate: string;
  totalSessions?: number;
  status?: ClassStatus;
  notes?: string;
}

export interface UpdateClassPayload {
  code?: string;
  level?: AcademicLevel;
  teacherId?: string;
  miniTestWeight?: number;
  midtermWeight?: number;
  finalWeight?: number;
  passingScore?: number;
  teacherChangeReason?: string;
  teacherAssignedFrom?: string;
  scheduleDays?: number[];
  scheduleStartTime?: string;
  scheduleEndTime?: string;
  startDate?: string;
  totalSessions?: number;
  status?: ClassStatus;
  notes?: string | null;
}

export interface EnrollStudentsPayload {
  studentIds: string[];
  enrolledDate?: string;
}

export interface TransferStudentClassPayload {
  targetClassId: string;
  transferDate?: string;
  reason?: string;
}

export interface DropStudentClassPayload {
  leftDate?: string;
  reason?: string;
}

export interface CompleteClassPayload {
  actualEndDate?: string;
  reason?: string;
}

export interface ReopenClassPayload {
  reason?: string;
}

export interface PreviewClassSchedulePayload {
  scheduleDays: number[];
  scheduleStartTime: string;
  scheduleEndTime: string;
  startDate: string;
  totalSessions: number;
  teacherId?: string;
  excludeClassId?: string;
}

export interface PreviewClassScheduleResponse {
  normalizedScheduleDays: number[];
  scheduleText: string;
  expectedEndDate: string;
  totalSessions: number;
  scheduleConflictWarning: string | null;
}
