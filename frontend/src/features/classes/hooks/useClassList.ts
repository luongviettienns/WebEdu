'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  listClasses,
  type ClassItem,
  type ClassStatus,
} from '@/features/classes/api/classes.api';
import { useDebounce } from '@/features/common/hooks/useDebounce';
import type { AcademicLevel } from '@/lib/academic-level';
import { buildQueryString, extractErrorMessage, peekPortalCache } from '@/lib/api-client';

export interface UseClassListOptions {
  /** Khóa cứng theo giáo viên (vd: tài khoản kiêm Admin xem "lớp của tôi"). */
  fixedTeacherId?: string;
  pageSize?: number;
  onAuthError: (error: unknown) => boolean;
  errorFallback?: string;
}

/**
 * Logic dùng chung cho danh sách lớp (Admin + Giáo viên): bộ lọc, tìm kiếm có debounce,
 * phân trang server-side, loading/error và giữ dữ liệu cũ khi làm mới thất bại.
 */
export function useClassList({
  fixedTeacherId,
  pageSize = 20,
  onAuthError,
  errorFallback = 'Không thể tải danh sách lớp học',
}: UseClassListOptions) {
  const defaultEndpoint = `/classes${buildQueryString({
    teacherId: fixedTeacherId || undefined,
    page: 1,
    limit: pageSize,
  })}`;
  const [items, setItems] = useState<ClassItem[]>(
    () => peekPortalCache<{ items: ClassItem[] }>(defaultEndpoint)?.items ?? [],
  );
  const [total, setTotal] = useState(
    () => peekPortalCache<{ total: number }>(defaultEndpoint)?.total ?? 0,
  );
  const [page, setPage] = useState(1);
  const [search, setSearchRaw] = useState('');
  const [level, setLevelRaw] = useState<AcademicLevel | ''>('');
  const [status, setStatusRaw] = useState<ClassStatus | ''>('');
  const [includeEnded, setIncludeEndedRaw] = useState(false);
  const [loading, setLoading] = useState(() => !peekPortalCache(defaultEndpoint));
  const [loaded, setLoaded] = useState(() => Boolean(peekPortalCache(defaultEndpoint)));
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);

  const debouncedSearch = useDebounce(search, 300);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      const endpoint = `/classes${buildQueryString({
        teacherId: fixedTeacherId || undefined,
        page: 1,
        limit: pageSize,
      })}`;
      if (
        debouncedSearch.trim() ||
        level ||
        status ||
        includeEnded ||
        page > 1 ||
        tick > 0 ||
        !peekPortalCache(endpoint)
      ) {
        setLoading(true);
      }
      try {
        const res = await listClasses(
          {
            search: debouncedSearch.trim() || undefined,
            level: level || undefined,
            status: status || undefined,
            teacherId: fixedTeacherId,
            includeEnded: includeEnded || status === 'COMPLETED' || status === 'ARCHIVED',
            page,
            limit: pageSize,
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, Math.ceil(res.total / pageSize));
        if (res.items.length === 0 && res.total > 0 && page > lastPage) {
          setPage(lastPage);
          return;
        }
        setItems(res.items ?? []);
        setTotal(res.total ?? 0);
        setLoaded(true);
        setError('');
      } catch (err) {
        if (controller.signal.aborted || onAuthError(err)) return;
        setError(extractErrorMessage(err, errorFallback));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [
    debouncedSearch,
    level,
    status,
    includeEnded,
    page,
    pageSize,
    fixedTeacherId,
    tick,
    onAuthError,
    errorFallback,
  ]);

  const setSearch = useCallback((value: string) => {
    setSearchRaw(value);
    setPage(1);
  }, []);
  const setLevel = useCallback((value: AcademicLevel | '') => {
    setLevelRaw(value);
    setPage(1);
  }, []);
  const setStatus = useCallback((value: ClassStatus | '') => {
    setStatusRaw(value);
    setPage(1);
  }, []);
  const setIncludeEnded = useCallback((value: boolean) => {
    setIncludeEndedRaw(value);
    setPage(1);
  }, []);
  const clearFilters = useCallback(() => {
    setSearchRaw('');
    setLevelRaw('');
    setStatusRaw('');
    setIncludeEndedRaw(false);
    setPage(1);
  }, []);
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  const hasActiveFilters = Boolean(search.trim() || level || status || includeEnded);

  return {
    items,
    total,
    page,
    pageSize,
    setPage,
    filters: { search, level, status, includeEnded },
    setSearch,
    setLevel,
    setStatus,
    setIncludeEnded,
    clearFilters,
    hasActiveFilters,
    loading,
    /** Đã tải thành công ít nhất một lần. */
    loaded,
    error,
    /** Lỗi khi làm mới nhưng vẫn còn dữ liệu cũ đang hiển thị. */
    isStale: Boolean(error) && loaded,
    refresh,
  };
}
