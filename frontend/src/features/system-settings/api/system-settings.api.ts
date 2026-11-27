import {
  API_BASE_URL,
  buildQueryString,
  clearPortalReadCache,
  fetchApi,
  fetchPortalCached,
  type RequestOptions,
} from '@/lib/api-client';
import type { Role, UserStatus } from '@/types/user';

export const SYSTEM_CONFIG_UPDATED_EVENT = 'webedu:system-config-updated';

export interface SystemUserDto {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  roles: Role[];
  effectiveRole?: Role;
  status: UserStatus;
  createdAt?: string;
  revision: number;
  hasStudentProfile: boolean;
  hasEnrollmentHistory?: boolean;
}

export interface CreateSystemUserPayload {
  fullName: string;
  email: string;
  phone: string;
  initialPassword: string;
  dateOfBirth?: string;
  roles: Role[];
  status?: UserStatus;
}

export interface UpdateSystemUserRolesPayload {
  expectedRevision: number;
  dateOfBirth?: string;
  roles?: Role[];
  status?: UserStatus;
}

export interface SystemConfigDto {
  centerName: string;
  centerLogoUrl?: string | null;
  centerLogoBase64?: string | null;
  updatedAt?: string;
}

export interface AuditLogItemDto {
  id: string;
  actorId?: string | null;
  actorName?: string | null;
  actorEmail?: string | null;
  actor?: {
    id: string;
    fullName: string;
    email: string;
  } | null;
  actingRole?: Role | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  targetLabel?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface ListSystemUsersParams {
  search?: string;
  role?: Role;
  status?: UserStatus;
  page?: number;
  limit?: number;
}

export interface AuditLogListResponse {
  items: AuditLogItemDto[];
  total: number;
  page: number;
  limit: number;
}

export interface ListAuditLogsParams {
  page?: number;
  limit?: number;
  action?: string;
}

export type AiGradingProvider = 'OPENAI' | 'GEMINI' | 'CUSTOM';

export interface AiGradingConfigResponse {
  enabled: boolean;
  provider: AiGradingProvider;
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  maskedApiKey: string | null;
  timeoutMs: number;
  updatedAt: string | null;
}

export interface UpdateAiGradingConfigPayload {
  enabled: boolean;
  provider: AiGradingProvider;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  clearApiKey?: boolean;
  timeoutMs?: number;
}

export interface TestAiGradingConnectionPayload {
  provider: AiGradingProvider;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  timeoutMs?: number;
}

export interface TestAiGradingConnectionResult {
  ok: boolean;
  provider: AiGradingProvider;
  model: string;
  latencyMs: number;
  message: string;
}

// ============================================================================
// Superadmin System Settings APIs (/system-settings/*)
// ============================================================================

export function normalizeSystemUsersResponse(
  res: PaginatedResponse<SystemUserDto> | SystemUserDto[],
  page = 1,
  limit = 20,
): PaginatedResponse<SystemUserDto> {
  if (Array.isArray(res)) return { items: res, total: res.length, page, limit };
  const items = res.items ?? [];
  return { items, total: res.total ?? items.length, page: res.page ?? page, limit: res.limit ?? limit };
}

export async function listSystemUsers(
  query?: ListSystemUsersParams,
  options?: RequestOptions,
): Promise<PaginatedResponse<SystemUserDto>> {
  const qs = buildQueryString({
    search: query?.search?.trim() || undefined,
    role: query?.role || undefined,
    status: query?.status || undefined,
    page: query?.page,
    limit: query?.limit,
  });
  const canCache = !query?.search?.trim() && !query?.role && !query?.status && (!query?.page || query.page === 1);
  const endpoint = `/system-settings/users${qs}`;
  const res = canCache
    ? await fetchPortalCached<PaginatedResponse<SystemUserDto> | SystemUserDto[]>(endpoint, options)
    : await fetchApi<PaginatedResponse<SystemUserDto> | SystemUserDto[]>(endpoint, { method: 'GET', signal: options?.signal });
  return normalizeSystemUsersResponse(res, query?.page ?? 1, query?.limit ?? 20);
}

export async function createSystemUser(
  payload: CreateSystemUserPayload,
): Promise<SystemUserDto> {
  return fetchApi<SystemUserDto>('/system-settings/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateSystemUserRoles(
  id: string,
  payload: UpdateSystemUserRolesPayload,
): Promise<SystemUserDto> {
  return fetchApi<SystemUserDto>(
    `/system-settings/users/${encodeURIComponent(id)}/roles`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );
}

export async function getSystemConfig(
  options?: RequestOptions,
): Promise<SystemConfigDto> {
  return fetchApi<SystemConfigDto>('/system-settings/config', {
    method: 'GET',
    signal: options?.signal,
    cache: 'no-cache',
  });
}

export async function getSystemConfigConditional(
  etag?: string | null,
  options?: RequestOptions,
): Promise<
  | { notModified: true; etag: string | null }
  | { notModified: false; config: SystemConfigDto; etag: string | null }
> {
  const res = await fetch(`${API_BASE_URL}/system-settings/config`, {
    method: 'GET',
    cache: 'no-cache',
    credentials: 'include',
    signal: options?.signal,
    headers: etag ? { 'If-None-Match': etag } : undefined,
  });
  const nextEtag = res.headers.get('etag');
  if (res.status === 304) return { notModified: true, etag: nextEtag ?? etag ?? null };
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return { notModified: false, config: (await res.json()) as SystemConfigDto, etag: nextEtag };
}

export async function updateSystemConfig(
  payload: SystemConfigDto,
): Promise<SystemConfigDto> {
  const updated = await fetchApi<SystemConfigDto>('/system-settings/config', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<SystemConfigDto>(SYSTEM_CONFIG_UPDATED_EVENT, {
        detail: updated,
      }),
    );
  }
  return updated;
}

export async function listAuditLogs(
  params?: ListAuditLogsParams,
  options?: RequestOptions,
): Promise<AuditLogListResponse> {
  const qs = buildQueryString({
    page: params?.page,
    limit: params?.limit,
    action: params?.action?.trim() || undefined,
  });
  const canCache = !params?.action?.trim() && (!params?.page || params.page === 1);
  if (canCache) {
    return fetchPortalCached<AuditLogListResponse>(
      `/system-settings/audit-logs${qs}`,
      options,
    );
  }
  return fetchApi<AuditLogListResponse>(`/system-settings/audit-logs${qs}`, {
    method: 'GET',
    signal: options?.signal,
  });
}

export function invalidateAiGradingConfigCache(): void {
  clearPortalReadCache();
}

export async function getAiGradingConfig(
  options?: RequestOptions,
): Promise<AiGradingConfigResponse> {
  return fetchPortalCached<AiGradingConfigResponse>(
    '/system-settings/ai-grading',
    {
      ...options,
      cache: 'no-store',
    },
  );
}

export async function updateAiGradingConfig(
  payload: UpdateAiGradingConfigPayload,
): Promise<AiGradingConfigResponse> {
  const updated = await fetchApi<AiGradingConfigResponse>('/system-settings/ai-grading', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  invalidateAiGradingConfigCache();
  return updated;
}

export async function testAiGradingConnection(
  payload: TestAiGradingConnectionPayload,
): Promise<TestAiGradingConnectionResult> {
  return fetchApi<TestAiGradingConnectionResult>(
    '/system-settings/ai-grading/test',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}
