'use client';

import { DEFAULT_SITE_NAME } from '@/lib/seo';

import { useEffect, useState } from 'react';
import {
  listAuditLogs,
  listSystemUsers,
  normalizeSystemUsersResponse,
  type AuditLogItemDto,
  type PaginatedResponse,
  type SystemUserDto,
} from '@/features/system-settings/api/system-settings.api';
import { refreshSharedBrandConfig } from '@/features/system-settings/hooks/useBrandConfig';
import { normalizeAndVerifyLogoDataUrl } from '@/features/system-settings/utils/logo';
import { extractErrorMessage, peekPortalCache } from '@/lib/api-client';
import type { Role, UserStatus } from '@/types/user';

const USER_PAGE_LIMIT = 20;
const AUDIT_PAGE_LIMIT = 20;

export function useSuperadminSettings(onAuthError: (error: unknown) => boolean) {
  const [initialUsers] = useState(() => {
    const cached = peekPortalCache<PaginatedResponse<SystemUserDto> | SystemUserDto[]>(
      '/system-settings/users?page=1&limit=20',
    );
    return cached ? normalizeSystemUsersResponse(cached, 1, USER_PAGE_LIMIT) : null;
  });
  const [users, setUsers] = useState<SystemUserDto[]>(initialUsers?.items ?? []);
  const [userTotal, setUserTotal] = useState<number>(initialUsers?.total ?? 0);
  const [userPage, setUserPage] = useState<number>(1);
  const [userSearch, setUserSearch] = useState<string>('');
  const [debouncedUserSearch, setDebouncedUserSearch] = useState<string>('');
  const [userRoleFilter, setUserRoleFilter] = useState<Role | ''>('');
  const [userStatusFilter, setUserStatusFilter] = useState<UserStatus | ''>('');
  const [usersLoading, setUsersLoading] = useState<boolean>(!initialUsers);
  const [userErrorBanner, setUserErrorBanner] = useState<string>('');

  const [centerName, setCenterName] = useState<string>(DEFAULT_SITE_NAME);
  const [centerLogoBase64, setCenterLogoBase64] = useState<string | null>(null);

  const [initialAudit] = useState(
    () =>
      peekPortalCache<{ items: AuditLogItemDto[]; total?: number }>(
        '/system-settings/audit-logs?page=1&limit=20',
      ) ?? null,
  );
  const [auditLogs, setAuditLogs] = useState<AuditLogItemDto[]>(initialAudit?.items ?? []);
  const [auditTotal, setAuditTotal] = useState<number>(
    initialAudit?.total ?? initialAudit?.items?.length ?? 0,
  );
  const [auditPage, setAuditPage] = useState<number>(1);
  const [auditActionFilter, setAuditActionFilter] = useState<string>('');
  const [auditLoading, setAuditLoading] = useState<boolean>(!initialAudit);
  const [auditErrorBanner, setAuditErrorBanner] = useState<string>('');

  const [refreshUsersTick, setRefreshUsersTick] = useState<number>(0);
  const [refreshAuditTick, setRefreshAuditTick] = useState<number>(0);

  useEffect(() => {
    if (userSearch === debouncedUserSearch) return;
    const timer = window.setTimeout(() => {
      setDebouncedUserSearch(userSearch);
      setUserPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [userSearch, debouncedUserSearch]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const cfg = await refreshSharedBrandConfig(false);
      if (!active) return;
      setCenterName(cfg.centerName || DEFAULT_SITE_NAME);
      setCenterLogoBase64(normalizeAndVerifyLogoDataUrl(cfg.centerLogo));
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      if (
        debouncedUserSearch.trim() ||
        userRoleFilter ||
        userStatusFilter ||
        userPage > 1 ||
        refreshUsersTick > 0 ||
        !peekPortalCache('/system-settings/users?page=1&limit=20')
      ) {
        setUsersLoading(true);
      }
      try {
        const res = await listSystemUsers(
          {
            search: debouncedUserSearch.trim() || undefined,
            role: userRoleFilter || undefined,
            status: userStatusFilter || undefined,
            page: userPage,
            limit: USER_PAGE_LIMIT,
          },
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        const lastUserPage = Math.max(1, Math.ceil(res.total / USER_PAGE_LIMIT));
        if (userPage > lastUserPage) {
          setUserPage(lastUserPage);
          return;
        }
        setUsers(res.items);
        setUserTotal(res.total);
        setUserErrorBanner('');
      } catch (error) {
        if (controller.signal.aborted) return;
        if (onAuthError(error)) return;
        setUserErrorBanner(
          extractErrorMessage(
            error,
            'Không thể tải danh sách tài khoản hệ thống',
          ),
        );
      } finally {
        if (!controller.signal.aborted) {
          setUsersLoading(false);
        }
      }
    })();
    return () => controller.abort();
  }, [
    debouncedUserSearch,
    userRoleFilter,
    userStatusFilter,
    userPage,
    refreshUsersTick,
    onAuthError,
  ]);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      if (
        auditActionFilter ||
        auditPage > 1 ||
        refreshAuditTick > 0 ||
        !peekPortalCache('/system-settings/audit-logs?page=1&limit=20')
      ) {
        setAuditLoading(true);
      }
      try {
        const response = await listAuditLogs(
          {
            page: auditPage,
            limit: AUDIT_PAGE_LIMIT,
            action: auditActionFilter || undefined,
          },
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        const nextAuditTotal =
          response.total ?? (response.items ? response.items.length : 0);
        const lastAuditPage = Math.max(1, Math.ceil(nextAuditTotal / AUDIT_PAGE_LIMIT));
        if (auditPage > lastAuditPage) {
          setAuditPage(lastAuditPage);
          return;
        }
        setAuditLogs(response.items ?? []);
        setAuditTotal(nextAuditTotal);
        setAuditErrorBanner('');
      } catch (error) {
        if (controller.signal.aborted) return;
        if (onAuthError(error)) return;
        setAuditErrorBanner(
          extractErrorMessage(error, 'Không thể tải nhật ký hệ thống'),
        );
      } finally {
        if (!controller.signal.aborted) {
          setAuditLoading(false);
        }
      }
    })();
    return () => controller.abort();
  }, [auditPage, auditActionFilter, refreshAuditTick, onAuthError]);

  const totalUserPages = Math.max(1, Math.ceil(userTotal / USER_PAGE_LIMIT));
  const totalAuditPages = Math.max(1, Math.ceil(auditTotal / AUDIT_PAGE_LIMIT));

  return {
    users,
    userTotal,
    userPage,
    totalUserPages,
    usersLoading,
    userErrorBanner,
    userSearch,
    userRoleFilter,
    userStatusFilter,
    handleUserSearchChange: (value: string) => {
      setUserSearch(value);
    },
    handleUserRoleChange: (value: Role | '') => {
      setUserRoleFilter(value);
      setUserPage(1);
    },
    handleUserStatusChange: (value: UserStatus | '') => {
      setUserStatusFilter(value);
      setUserPage(1);
    },
    onPrevUserPage: () => setUserPage((p) => Math.max(1, p - 1)),
    onNextUserPage: () => setUserPage((p) => Math.min(totalUserPages, p + 1)),
    centerName,
    setCenterName,
    centerLogoBase64,
    setCenterLogoBase64,
    auditLogs,
    auditTotal,
    auditPage,
    totalAuditPages,
    auditActionFilter,
    auditLoading,
    auditErrorBanner,
    handleAuditActionChange: (value: string) => {
      setAuditActionFilter(value);
      setAuditPage(1);
    },
    refreshAuditLogs: () => setRefreshAuditTick((t) => t + 1),
    onPrevAuditPage: () => setAuditPage((p) => Math.max(1, p - 1)),
    onNextAuditPage: () => setAuditPage((p) => Math.min(totalAuditPages, p + 1)),
    handleUsersMutated: () => {
      setRefreshUsersTick((t) => t + 1);
      setRefreshAuditTick((t) => t + 1);
    },
  };
}
