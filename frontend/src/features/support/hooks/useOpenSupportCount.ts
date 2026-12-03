'use client';

import { useEffect, useState } from 'react';
import { NOTIFICATIONS_CHANGED_EVENT } from '@/features/notifications/utils/notification-time.util';
import { listSupportTickets } from '@/features/support/api/support.api';
import { clearPortalReadCache } from '@/lib/api-client';

export const SUPPORT_TICKETS_UPDATED_EVENT = 'webedu:support-tickets-updated';

export function notifySupportTicketsUpdated(): void {
  clearPortalReadCache();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SUPPORT_TICKETS_UPDATED_EVENT));
  }
}

/** Số lượng thư hỗ trợ đang mở (OPEN) hiển thị trên menu quản trị cho Admin/Superadmin. */
export function useOpenSupportCount(enabled: boolean): number {
  const [count, setCount] = useState<number>(0);

  useEffect(() => {
    if (!enabled) return;
    let active = true;

    const fetchCount = async () => {
      try {
        const res = await listSupportTickets({
          scope: 'inbox',
          status: 'OPEN',
          page: 1,
          limit: 1,
        });
        if (active) {
          setCount(res.openCount ?? 0);
        }
      } catch {
        // Bỏ qua lỗi nền khi lấy số badge
      }
    };

    void fetchCount();

    const handleUpdate = () => {
      void fetchCount();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void fetchCount();
      }
    };

    window.addEventListener(SUPPORT_TICKETS_UPDATED_EVENT, handleUpdate);
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, handleUpdate);
    window.addEventListener('focus', handleUpdate);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      active = false;
      window.removeEventListener(SUPPORT_TICKETS_UPDATED_EVENT, handleUpdate);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, handleUpdate);
      window.removeEventListener('focus', handleUpdate);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [enabled]);

  return enabled ? count : 0;
}
