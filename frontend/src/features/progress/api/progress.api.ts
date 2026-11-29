import type { ClassStatus } from '@/features/classes/api/classes.types';
import type {
  AdminOverviewResponseDto,
  ClassProgressReportDto,
  StudentProgressResponseDto,
  TeacherOverviewResponseDto,
} from '@/features/progress/types/progress.types';
import {
  buildQueryString,
  fetchPortalCached,
  requestJson,
  type RequestOptions,
} from '@/lib/api-client';

export async function getMyProgress(
  classId?: string,
  options?: RequestOptions,
): Promise<StudentProgressResponseDto> {
  if (!classId) {
    return fetchPortalCached<StudentProgressResponseDto>('/progress/me', options);
  }
  const qs = buildQueryString({ classId });
  return requestJson<StudentProgressResponseDto>(`/progress/me${qs}`, {
    method: 'GET',
    signal: options?.signal,
  });
}

export async function getClassProgress(
  classId: string,
  options?: RequestOptions,
): Promise<ClassProgressReportDto> {
  return requestJson<ClassProgressReportDto>(
    `/classes/${encodeURIComponent(classId)}/progress`,
    {
      method: 'GET',
      signal: options?.signal,
    },
  );
}

export async function getAdminOverview(
  params?: {
    level?: string;
    teacherId?: string;
    status?: ClassStatus | '';
    includeEnded?: boolean;
  },
  options?: RequestOptions,
): Promise<AdminOverviewResponseDto> {
  const qs = buildQueryString({
    level: params?.level || undefined,
    teacherId: params?.teacherId || undefined,
    status: params?.status || undefined,
    includeEnded: params?.includeEnded ? 'true' : undefined,
  });
  if (!qs) {
    return fetchPortalCached<AdminOverviewResponseDto>('/progress/admin-overview', options);
  }
  return requestJson<AdminOverviewResponseDto>(`/progress/admin-overview${qs}`, {
    method: 'GET',
    signal: options?.signal,
  });
}

export async function getTeacherOverview(
  options?: RequestOptions,
): Promise<TeacherOverviewResponseDto> {
  return fetchPortalCached<TeacherOverviewResponseDto>('/progress/teacher-overview', options);
}
