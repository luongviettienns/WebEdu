'use client';

import { useCallback, useEffect, useState } from 'react';
import { useWindowEventRefreshTick } from '@/features/common/hooks/useWindowEventRefreshTick';
import { NOTIFICATIONS_CHANGED_EVENT } from '@/features/notifications/utils/notification-time.util';
import { extractErrorMessage } from '@/lib/api-client';
import {
  createSupportTicket,
  getSupportTicketDetail,
  listSupportTickets,
  sendSupportMessage,
  updateSupportTicketStatus,
  type CreateSupportTicketPayload,
  type SupportStatusFilter,
  type SupportTicketDetailDto,
  type SupportTicketScope,
  type SupportTicketStatus,
  type SupportTicketSummaryDto,
} from '../api/support.api';
import {
  notifySupportTicketsUpdated,
  SUPPORT_TICKETS_UPDATED_EVENT,
} from './useOpenSupportCount';

const SUPPORT_REFRESH_EVENTS = [
  NOTIFICATIONS_CHANGED_EVENT,
  SUPPORT_TICKETS_UPDATED_EVENT,
] as const;

interface UseSupportCenterOptions {
  mode: SupportTicketScope;
  initialTicketId?: string | null;
  onAuthError: (error: unknown) => boolean;
}

export function useSupportCenter({
  mode,
  initialTicketId,
  onAuthError,
}: UseSupportCenterOptions) {
  const [items, setItems] = useState<SupportTicketSummaryDto[]>([]);
  const [total, setTotal] = useState(0);
  const [openCount, setOpenCount] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<SupportStatusFilter>('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(initialTicketId ?? null);
  const [detail, setDetail] = useState<SupportTicketDetailDto | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const windowRefreshTick = useWindowEventRefreshTick(SUPPORT_REFRESH_EVENTS);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setSearchQuery(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    const loadList = async () => {
      setListLoading(true);
      setErrorMessage('');
      try {
        const res = await listSupportTickets(
          {
            scope: mode,
            status: statusFilter,
            search: mode === 'inbox' ? searchQuery : undefined,
            page,
            limit: 15,
          },
          { signal: controller.signal, fresh: reloadTick > 0 || windowRefreshTick > 0 },
        );
        if (!active) return;
        setItems(res.items);
        setTotal(res.total);
        setOpenCount(res.openCount);
        setSelectedId((prev) => {
          if (prev && res.items.some((item) => item.id === prev)) return prev;
          if (initialTicketId && prev === initialTicketId) return prev;
          return res.items[0]?.id ?? null;
        });
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        if (!onAuthError(err)) {
          setErrorMessage(extractErrorMessage(err, 'Không thể tải danh sách thư hỗ trợ.'));
        }
      } finally {
        if (active) setListLoading(false);
      }
    };

    void loadList();
    return () => {
      active = false;
      controller.abort();
    };
  }, [initialTicketId, mode, onAuthError, page, reloadTick, searchQuery, statusFilter, windowRefreshTick]);

  useEffect(() => {
    if (!selectedId) {
      return;
    }
    const controller = new AbortController();
    let active = true;

    const loadDetail = async () => {
      setDetailLoading(true);
      setActionError('');
      try {
        const res = await getSupportTicketDetail(selectedId, { signal: controller.signal });
        if (active) setDetail(res);
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setDetail(null);
        if (!onAuthError(err)) {
          setActionError(extractErrorMessage(err, 'Không thể tải nội dung thư hỗ trợ.'));
        }
      } finally {
        if (active) setDetailLoading(false);
      }
    };

    void loadDetail();
    return () => {
      active = false;
      controller.abort();
    };
  }, [onAuthError, reloadTick, selectedId, windowRefreshTick]);

  const handleStatusFilterChange = useCallback((next: SupportStatusFilter) => {
    setPage(1);
    setStatusFilter(next);
  }, []);

  const handleCreateTicket = useCallback(
    async (payload: CreateSupportTicketPayload, files: File[] = []): Promise<boolean> => {
      setMutating(true);
      setActionError('');
      try {
        const created = await createSupportTicket(payload, files);
        setPage(1);
        setStatusFilter('ALL');
        setSelectedId(created.id);
        setDetail(created);
        notifySupportTicketsUpdated();
        setReloadTick((t) => t + 1);
        return true;
      } catch (err) {
        if (!onAuthError(err)) {
          setActionError(extractErrorMessage(err, 'Không thể gửi thư hỗ trợ.'));
        }
        return false;
      } finally {
        setMutating(false);
      }
    },
    [onAuthError],
  );

  const handleSendMessage = useCallback(
    async (ticketId: string, body: string, files: File[] = []): Promise<boolean> => {
      setMutating(true);
      setActionError('');
      try {
        await sendSupportMessage(ticketId, body, files);
        notifySupportTicketsUpdated();
        setReloadTick((t) => t + 1);
        return true;
      } catch (err) {
        if (!onAuthError(err)) {
          setActionError(extractErrorMessage(err, 'Không thể gửi phản hồi.'));
        }
        return false;
      } finally {
        setMutating(false);
      }
    },
    [onAuthError],
  );

  const handleUpdateStatus = useCallback(
    async (ticketId: string, nextStatus: SupportTicketStatus): Promise<boolean> => {
      setMutating(true);
      setActionError('');
      try {
        await updateSupportTicketStatus(ticketId, nextStatus);
        notifySupportTicketsUpdated();
        setReloadTick((t) => t + 1);
        return true;
      } catch (err) {
        if (!onAuthError(err)) {
          setActionError(extractErrorMessage(err, 'Không thể cập nhật trạng thái thư.'));
        }
        return false;
      } finally {
        setMutating(false);
      }
    },
    [onAuthError],
  );

  return {
    items,
    total,
    openCount,
    page,
    statusFilter,
    searchInput,
    selectedId,
    detail: selectedId && detail?.id === selectedId ? detail : null,
    listLoading,
    detailLoading,
    mutating,
    errorMessage,
    actionError,
    setPage,
    setSearchInput,
    setSelectedId,
    setActionError,
    handleStatusFilterChange,
    handleCreateTicket,
    handleSendMessage,
    handleUpdateStatus,
  };
}
