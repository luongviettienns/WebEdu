'use client';

import React from 'react';
import { PortalGuardView } from '@/features/auth/components/AccessDeniedState';
import { usePortalSession } from '@/features/auth/hooks/usePortalSession';
import { ScheduleChangeLogsView } from '@/features/schedules/components/ScheduleChangeLogsView';
import type { Role } from '@/types/user';

const ALLOWED_ROLES: readonly Role[] = ['ADMIN', 'SUPERADMIN'];

export default function AdminScheduleLogsPage() {
  const { status, user, errorMessage } = usePortalSession(ALLOWED_ROLES);

  if (status !== 'authorized' || !user) {
    return (
      <PortalGuardView
        status={status === 'authorized' ? 'checking' : status}
        currentUser={user}
        errorMessage={errorMessage}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--line)] pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--ink)]">Lịch Sử Thay Đổi Lịch Học</h1>
      </div>

      <ScheduleChangeLogsView canFilterByClass={user.roles.includes('ADMIN')} />
    </div>
  );
}
