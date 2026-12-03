'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { PortalGuardView } from '@/features/auth/components/AccessDeniedState';
import { usePortalSession } from '@/features/auth/hooks/usePortalSession';
import { SupportWorkspace } from '@/features/support/components/SupportWorkspace';
import type { Role } from '@/types/user';

const ALLOWED_ROLES: readonly Role[] = ['ADMIN', 'SUPERADMIN'];

function AdminSupportPageContent() {
  const searchParams = useSearchParams();
  const ticketId = searchParams.get('ticket');
  const { status, user, errorMessage, handleApiAuthError } = usePortalSession(ALLOWED_ROLES);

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
    <SupportWorkspace
      key={ticketId ?? 'inbox'}
      mode="inbox"
      initialTicketId={ticketId}
      onAuthError={handleApiAuthError}
    />
  );
}

export default function AdminSupportPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-[var(--ink-3)]">Đang tải...</div>}>
      <AdminSupportPageContent />
    </Suspense>
  );
}
