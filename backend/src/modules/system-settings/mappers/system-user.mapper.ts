import type { Role, UserStatus } from '@prisma/client';
import { getHighestRole } from '../../../common/auth/role-hierarchy.util.js';

export interface SystemUserItemDto {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  roles: Role[];
  effectiveRole: Role;
  status: UserStatus;
  createdAt: string;
  revision: number;
  hasStudentProfile: boolean;
  hasEnrollmentHistory: boolean;
}

export function toSystemUserDto(
  user: {
    id: string;
    fullName: string;
    email: string;
    phone: string;
    roles: Role[];
    status: UserStatus;
    createdAt: Date;
    tokenVersion: number;
    studentProfile?: { userId: string; currentClassId?: string | null } | null;
    enrollments?: Array<{ id: string }>;
  },
  hasStudentProfile = Boolean(user.studentProfile),
  hasEnrollmentHistory = Boolean(
    user.studentProfile?.currentClassId || (user.enrollments?.length ?? 0) > 0,
  ),
): SystemUserItemDto {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    roles: user.roles,
    effectiveRole: getHighestRole(user.roles),
    status: user.status,
    createdAt: user.createdAt.toISOString(),
    revision: user.tokenVersion,
    hasStudentProfile,
    hasEnrollmentHistory,
  };
}
