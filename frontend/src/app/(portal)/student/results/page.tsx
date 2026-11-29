'use client';

import React from 'react';
import { PortalGuardView } from '@/features/auth/components/AccessDeniedState';
import { usePortalSession } from '@/features/auth/hooks/usePortalSession';
import { StudentResultsView } from '@/features/progress/components/StudentResultsView';
import type { Role } from '@/types/user';

const ALLOWED_ROLES: readonly Role[] = ['STUDENT'];

export default function StudentResultsPage() {
  const { status, user, errorMessage, handleApiAuthError } =
    usePortalSession(ALLOWED_ROLES);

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
        <h1 className="text-2xl font-bold tracking-tight text-[var(--ink)]">
          Kết quả học tập &amp; Tiến độ
        </h1>
      </div>

      <StudentResultsView onAuthError={handleApiAuthError} />
    </div>
  );
}
